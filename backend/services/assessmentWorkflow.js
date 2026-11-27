const Business = require('../../models/Business');
const SustainabilityRecord = require('../../models/SustainabilityRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const McdmAssessment = require('../models/McdmAssessment');
const RecommendationResult = require('../models/RecommendationResult');
const { calculateAssessment } = require('../engines/sustainabilityEngine');
const { calculateMCDMDecision } = require('../engines/mcdmEngine');
const { generateRecommendations } = require('../engines/recommendationEngine');
const { CRITERIA, MCDM_CONFIG } = require('../config/mcdmConfig');

function workflowError(status, code, message, details = {}) {
  return Object.assign(new Error(message), { status, code, details });
}

function metricValue(assessment, path) {
  return path.split('.').reduce((value, key) => value?.[key], assessment);
}

function assessmentObservation(assessment) {
  return CRITERIA.reduce((row, criterion) => {
    const value = metricValue(assessment, criterion.sourceMetric);
    // For new businesses, intensity metrics may be null (production qty = 0).
    // Substitute 0 so the MCDM can still run — null would block the whole pipeline.
    // 0 means "no activity recorded yet" which is a valid baseline.
    row[criterion.id] = (value === null || value === undefined) ? 0 : value;
    return row;
  }, {});
}

function periodLabel(assessment) {
  return `${assessment.reportingYear}-${String(assessment.reportingMonth).padStart(2, '0')}`;
}

async function upsertAssessment({ businessId, record, assessmentData }) {
  const { CALCULATION_VERSION } = require('../config/emissionFactors');
  // Filter matches the unique index: businessId + sustainabilityRecordId + calculationVersion.
  // This ensures a re-calculation of the same period updates the existing document rather
  // than inserting a duplicate, while different calculation versions are stored separately.
  const filter = { businessId, sustainabilityRecordId: record._id, calculationVersion: CALCULATION_VERSION };
  const payload = {
    businessId,
    sustainabilityRecordId: record._id,
    reportingMonth: record.reportingMonth,
    reportingYear: record.reportingYear,
    ...assessmentData
  };

  try {
    return await SustainabilityAssessment.findOneAndUpdate(filter, { $set: payload }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return SustainabilityAssessment.findOneAndUpdate(filter, { $set: payload }, { new: true, runValidators: true });
  }
}

async function saveAssessment(businessId, record) {
  const assessmentData = calculateAssessment(record.toObject());

  // Hard block only on validation errors (negative values etc.)
  // Partial/incomplete data is allowed — a new business may not have all fields yet.
  if (assessmentData.status === 'validation_error') {
    throw workflowError(422, 'ASSESSMENT_VALIDATION_FAILED', 'Sustainability data contains validation errors.', { warnings: assessmentData.warnings });
  }

  // Block on truly incomplete data — missing required fields that make calculation unreliable.
  if (assessmentData.status === 'partial' && Array.isArray(assessmentData.missingData) && assessmentData.missingData.length) {
    throw workflowError(422, 'SUSTAINABILITY_DATA_INCOMPLETE', 'Sustainability data is missing required fields for a complete assessment.', { missingData: assessmentData.missingData });
  }

  // Allow partial assessments through — intensity metrics may be null if
  // productionQuantity is 0, which is valid for a new business first entry.
  return upsertAssessment({ businessId, record, assessmentData });
}

async function saveMcdm(businessId, assessment, historicalAssessments, options = {}) {
  if (historicalAssessments.length < 1) {
    throw workflowError(422, 'INSUFFICIENT_HISTORICAL_DATA', 'At least one assessment is required for decision support.');
  }

  const decisionMatrix = historicalAssessments.map(assessmentObservation);
  const configuredJudgments = MCDM_CONFIG.bwmJudgments;
  const result = calculateMCDMDecision({
    decisionMatrix,
    bestCriterion: options.bestCriterion || configuredJudgments.bestCriterion,
    worstCriterion: options.worstCriterion || configuredJudgments.worstCriterion,
    bestToOthers: options.bestToOthers || configuredJudgments.bestToOthers,
    othersToWorst: options.othersToWorst || configuredJudgments.othersToWorst,
    alpha: options.alpha === undefined ? MCDM_CONFIG.hybridAlpha : options.alpha,
    dNumbers: options.dNumbers || []
  });
  if (result.status !== 'ready') throw workflowError(422, result.code || result.status, result.message || 'MCDM assessment could not be completed.');

  const selectedIndex = historicalAssessments.findIndex((item) => String(item._id) === String(assessment._id));
  const selectedInsights = result.insights[selectedIndex];
  if (!selectedInsights) throw workflowError(422, 'ASSESSMENT_NOT_IN_HISTORY', 'The selected assessment is not present in the historical Model 2 data.');
  const rankings = result.rankings.map((ranking) => ({ ...ranking, reportingPeriod: periodLabel(historicalAssessments[ranking.originalIndex]) }));
  const payload = {
    businessId,
    sustainabilityRecordId: assessment.sustainabilityRecordId,
    sustainabilityAssessmentId: assessment._id,
    reportingMonth: assessment.reportingMonth,
    reportingYear: assessment.reportingYear,
    criteria: result.criteria,
    decisionMatrix: historicalAssessments.map((item, index) => ({ reportingPeriod: periodLabel(item), assessmentId: item._id, values: result.decisionMatrix[index] })),
    normalizedDecisionMatrix: historicalAssessments.map((item, index) => ({ reportingPeriod: periodLabel(item), assessmentId: item._id, values: result.normalizedDecisionMatrix[index] })),
    finalScore: Number((result.finalScores[selectedIndex] * 100).toFixed(2)),
    weightedScores: selectedInsights.criterionPerformance.reduce((values, item) => { values[item.criterion] = Number((item.weight * item.normalizedValue).toFixed(6)); return values; }, {}),
    weights: result.weights,
    rankings,
    criterionPerformance: selectedInsights.criterionPerformance,
    strengths: selectedInsights.strengths,
    weaknesses: selectedInsights.weaknesses,
    priorityAreas: selectedInsights.priorityAreas,
    priorityDetails: selectedInsights.priorityDetails,
    status: 'ready',
    calculationVersion: MCDM_CONFIG.calculationVersion,
    rawOutput: { bwm: result.bwm, entropy: result.entropy, hybrid: result.hybrid, dNumbers: result.dNumbers, weights: result.weights, rankings, finalScores: result.finalScores, normalizedDecisionMatrix: result.normalizedDecisionMatrix, criterionPerformance: selectedInsights.criterionPerformance, historicalAssessmentIds: historicalAssessments.map((item) => item._id) }
  };
  const existing = await McdmAssessment.findOne({ businessId, sustainabilityAssessmentId: assessment._id });
  return existing
    ? McdmAssessment.findByIdAndUpdate(existing._id, payload, { new: true, runValidators: true })
    : McdmAssessment.create(payload);
}

async function saveRecommendations(businessId, record, assessment, mcdm) {
  const result = generateRecommendations({ assessment, mcdm, record });
  if (result.status !== 'ready') throw workflowError(422, 'RECOMMENDATION_GENERATION_FAILED', result.message || 'Recommendations could not be generated.');
  const payload = {
    businessId,
    sustainabilityRecordId: record._id,
    sustainabilityAssessmentId: assessment._id,
    mcdmAssessmentId: mcdm._id,
    reportingMonth: record.reportingMonth,
    reportingYear: record.reportingYear,
    recommendations: result.recommendations,
    recommendationVersion: result.recommendationVersion,
    mcdmScore: result.mcdmScore,
    priorityAreas: result.priorityAreas
  };
  const existing = await RecommendationResult.findOne({ businessId, mcdmAssessmentId: mcdm._id });
  return existing
    ? RecommendationResult.findByIdAndUpdate(existing._id, payload, { new: true, runValidators: true })
    : RecommendationResult.create(payload);
}

async function runAssessmentWorkflow({ businessId, sustainabilityRecordId, mcdmOptions = {} } = {}) {
  const business = await Business.findById(businessId).lean();
  if (!business) throw workflowError(404, 'BUSINESS_NOT_FOUND', 'Business profile is required.');
  const record = await SustainabilityRecord.findOne({ _id: sustainabilityRecordId, businessId });
  if (!record) throw workflowError(404, 'SUSTAINABILITY_RECORD_NOT_FOUND', 'Sustainability data is required for assessment.');
  const assessment = await saveAssessment(businessId, record);
  const historicalAssessments = await SustainabilityAssessment.find({ businessId }).sort({ reportingYear: 1, reportingMonth: 1 }).lean();
  const mcdm = await saveMcdm(businessId, assessment, historicalAssessments, mcdmOptions);
  const recommendations = await saveRecommendations(businessId, record.toObject(), assessment.toObject(), mcdm.toObject());
  return { business, record, assessment, mcdm, recommendations };
}

module.exports = { runAssessmentWorkflow, assessmentObservation, periodLabel, upsertAssessment };
