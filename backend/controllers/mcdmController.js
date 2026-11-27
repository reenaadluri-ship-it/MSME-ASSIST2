const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const McdmAssessment = require('../models/McdmAssessment');
const { calculateMCDMDecision } = require('../engines/mcdmEngine');
const { CRITERIA, MCDM_CONFIG } = require('../config/mcdmConfig');

function metricValue(assessment, path) {
  return path.split('.').reduce((value, key) => value?.[key], assessment);
}

function assessmentObservation(assessment) {
  return CRITERIA.reduce((row, criterion) => {
    row[criterion.id] = metricValue(assessment, criterion.sourceMetric);
    return row;
  }, {});
}

function periodLabel(assessment) {
  return `${assessment.reportingYear}-${String(assessment.reportingMonth).padStart(2, '0')}`;
}

async function calculateMcdmForAssessment(req, res, next) {
  try {
    const assessment = await SustainabilityAssessment.findOne({
      _id: req.params.assessmentId,
      businessId: req.businessId
    }).lean();

    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });

    const historicalAssessments = await SustainabilityAssessment.find({ businessId: req.businessId })
      .sort({ reportingYear: 1, reportingMonth: 1 })
      .lean();
    if (historicalAssessments.length < 1) {
      return res.status(422).json({ success: false, error: { code: 'INSUFFICIENT_HISTORICAL_DATA', message: 'At least one assessment is required for decision support.' } });
    }

    const decisionMatrix = historicalAssessments.map(assessmentObservation);
    // Only use client-provided MCDM options if they are valid objects — never trust raw req.body
    // to override expert judgment vectors without validation
    const requestOptions = req.body && typeof req.body === 'object' ? req.body : {};
    const configuredJudgments = MCDM_CONFIG.bwmJudgments;

    // Validate alpha if provided
    const alpha = requestOptions.alpha === undefined
      ? MCDM_CONFIG.hybridAlpha
      : Math.min(1, Math.max(0, Number(requestOptions.alpha) || MCDM_CONFIG.hybridAlpha));

    const mcdmResult = calculateMCDMDecision({
      decisionMatrix,
      // Only accept bestCriterion/worstCriterion if they are valid strings matching known criteria IDs
      bestCriterion:  typeof requestOptions.bestCriterion  === 'string' ? requestOptions.bestCriterion  : configuredJudgments.bestCriterion,
      worstCriterion: typeof requestOptions.worstCriterion === 'string' ? requestOptions.worstCriterion : configuredJudgments.worstCriterion,
      // Only accept judgment vectors if they are plain objects; otherwise use configured defaults
      bestToOthers:  (requestOptions.bestToOthers  && typeof requestOptions.bestToOthers  === 'object' && !Array.isArray(requestOptions.bestToOthers))  ? requestOptions.bestToOthers  : configuredJudgments.bestToOthers,
      othersToWorst: (requestOptions.othersToWorst && typeof requestOptions.othersToWorst === 'object' && !Array.isArray(requestOptions.othersToWorst)) ? requestOptions.othersToWorst : configuredJudgments.othersToWorst,
      alpha,
      dNumbers: Array.isArray(requestOptions.dNumbers) ? requestOptions.dNumbers : []
    });

    if (mcdmResult.status !== 'ready') {
      const statusCode = mcdmResult.status === 'INSUFFICIENT_DATA' || mcdmResult.status === 'INSUFFICIENT_HISTORICAL_DATA' ? 422 : 400;
      return res.status(statusCode).json({ success: false, error: { code: mcdmResult.code || mcdmResult.status, message: mcdmResult.message || 'MCDM calculation could not be completed.' } });
    }

    const selectedIndex = historicalAssessments.findIndex((item) => String(item._id) === String(assessment._id));
    const selectedInsights = mcdmResult.insights[selectedIndex];
    if (!selectedInsights) return res.status(422).json({ success: false, error: { code: 'ASSESSMENT_NOT_IN_HISTORY', message: 'The selected assessment is not present in the historical Model 2 data.' } });
    const rankings = mcdmResult.rankings.map((ranking) => ({ ...ranking, reportingPeriod: periodLabel(historicalAssessments[ranking.originalIndex]) }));

    const payload = {
      businessId: req.businessId,
      sustainabilityRecordId: assessment.sustainabilityRecordId,
      sustainabilityAssessmentId: assessment._id,
      reportingMonth: assessment.reportingMonth,
      reportingYear: assessment.reportingYear,
      criteria: mcdmResult.criteria,
      decisionMatrix: historicalAssessments.map((item, index) => ({ reportingPeriod: periodLabel(item), assessmentId: item._id, values: mcdmResult.decisionMatrix[index] })),
      normalizedDecisionMatrix: historicalAssessments.map((item, index) => ({ reportingPeriod: periodLabel(item), assessmentId: item._id, values: mcdmResult.normalizedDecisionMatrix[index] })),
      finalScore: Number((mcdmResult.finalScores[selectedIndex] * 100).toFixed(2)),
      weightedScores: selectedInsights.criterionPerformance.reduce((result, item) => { result[item.criterion] = Number((item.weight * item.normalizedValue).toFixed(6)); return result; }, {}),
      weights: mcdmResult.weights,
      rankings,
      criterionPerformance: selectedInsights.criterionPerformance,
      strengths: selectedInsights.strengths,
      weaknesses: selectedInsights.weaknesses,
      priorityAreas: selectedInsights.priorityAreas,
      priorityDetails: selectedInsights.priorityDetails,
      status: 'ready',
      calculationVersion: MCDM_CONFIG.calculationVersion,
      rawOutput: {
        bwm: mcdmResult.bwm,
        entropy: mcdmResult.entropy,
        hybrid: mcdmResult.hybrid,
        dNumbers: mcdmResult.dNumbers,
        weights: mcdmResult.weights,
        rankings,
        finalScores: mcdmResult.finalScores,
        normalizedDecisionMatrix: mcdmResult.normalizedDecisionMatrix,
        criterionPerformance: selectedInsights.criterionPerformance,
        historicalAssessmentIds: historicalAssessments.map((item) => item._id)
      }
    };

    const existing = await McdmAssessment.findOne({ businessId: req.businessId, sustainabilityAssessmentId: assessment._id });
    const saved = existing ? await McdmAssessment.findByIdAndUpdate(existing._id, payload, { new: true, runValidators: true }) : await McdmAssessment.create(payload);

    return res.status(existing ? 200 : 201).json({ assessment: saved, message: 'MCDM assessment calculated successfully.' });
  } catch (error) {
    return next(error);
  }
}

async function listMcdmAssessments(req, res, next) {
  try {
    const assessments = await McdmAssessment.find({ businessId: req.businessId }).sort({ reportingYear: -1, reportingMonth: -1 }).lean();
    return res.json({ assessments });
  } catch (error) {
    return next(error);
  }
}

async function getMcdmById(req, res, next) {
  try {
    const assessment = await McdmAssessment.findOne({ _id: req.params.id, businessId: req.businessId }).lean();
    if (!assessment) return res.status(404).json({ message: 'MCDM assessment not found.' });
    return res.json({ assessment });
  } catch (error) {
    return next(error);
  }
}

async function getMcdmByMonth(req, res, next) {
  try {
    const assessment = await McdmAssessment.findOne({
      businessId: req.businessId,
      reportingYear: Number(req.params.year),
      reportingMonth: Number(req.params.month)
    }).lean();
    if (!assessment) return res.status(404).json({ message: 'MCDM assessment not found for that period.' });
    return res.json({ assessment });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  calculateMcdmForAssessment,
  listMcdmAssessments,
  getMcdmById,
  getMcdmByMonth,
  assessmentObservation,
  periodLabel
};
