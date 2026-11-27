const SustainabilityRecord = require('../../models/SustainabilityRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const McdmAssessment = require('../models/McdmAssessment');
const RecommendationResult = require('../models/RecommendationResult');
const { generateRecommendations } = require('../engines/recommendationEngine');

async function generateForMcdm(req, res, next) {
  try {
    if (!req.body || !req.body.mcdmAssessmentId) return res.status(400).json({ success: false, error: { code: 'MCDM_ID_REQUIRED', message: 'mcdmAssessmentId is required.' } });
    const mcdm = await McdmAssessment.findOne({ _id: req.body.mcdmAssessmentId, businessId: req.businessId }).lean();
    if (!mcdm) return res.status(404).json({ success: false, error: { code: 'MCDM_NOT_FOUND', message: 'Decision Support assessment not found.' } });

    const assessment = await SustainabilityAssessment.findOne({
      _id: mcdm.sustainabilityAssessmentId,
      sustainabilityRecordId: mcdm.sustainabilityRecordId,
      businessId: req.businessId,
      reportingMonth: mcdm.reportingMonth,
      reportingYear: mcdm.reportingYear
    }).lean();
    if (!assessment) return res.status(404).json({ success: false, error: { code: 'ASSESSMENT_NOT_FOUND', message: 'Matching sustainability assessment not found.' } });

    const record = await SustainabilityRecord.findOne({
      _id: mcdm.sustainabilityRecordId,
      businessId: req.businessId,
      reportingMonth: mcdm.reportingMonth,
      reportingYear: mcdm.reportingYear
    }).lean();
    if (!record) return res.status(404).json({ success: false, error: { code: 'RECORD_NOT_FOUND', message: 'Matching sustainability record not found.' } });

    const result = generateRecommendations({ assessment, mcdm, record });
    if (result.status !== 'ready') {
      return res.status(400).json({ success: false, error: { code: 'RECOMMENDATION_GENERATION_FAILED', message: result.message } });
    }

    const payload = {
      businessId: req.businessId,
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
    const existing = await RecommendationResult.findOne({ businessId: req.businessId, mcdmAssessmentId: mcdm._id });
    const saved = existing
      ? await RecommendationResult.findByIdAndUpdate(existing._id, payload, { new: true, runValidators: true })
      : await RecommendationResult.create(payload);

    return res.status(existing ? 200 : 201).json({ success: true, result: saved, message: 'Recommendations generated successfully.' });
  } catch (error) {
    return next(error);
  }
}

async function listRecommendations(req, res, next) {
  try {
    const results = await RecommendationResult.find({ businessId: req.businessId }).sort({ reportingYear: -1, reportingMonth: -1 }).lean();
    return res.json({ results });
  } catch (error) {
    return next(error);
  }
}

async function getRecommendationById(req, res, next) {
  try {
    const result = await RecommendationResult.findOne({ _id: req.params.id, businessId: req.businessId }).lean();
    if (!result) return res.status(404).json({ success: false, error: { code: 'RECOMMENDATION_NOT_FOUND', message: 'Recommendation result not found.' } });
    return res.json({ result });
  } catch (error) {
    return next(error);
  }
}

async function getRecommendationByMonth(req, res, next) {
  try {
    const result = await RecommendationResult.findOne({
      businessId: req.businessId,
      reportingYear: Number(req.params.year),
      reportingMonth: Number(req.params.month)
    }).lean();
    if (!result) return res.status(404).json({ success: false, error: { code: 'RECOMMENDATION_NOT_FOUND', message: 'No recommendations exist for that period.' } });
    return res.json({ result });
  } catch (error) {
    return next(error);
  }
}

module.exports = { generateForMcdm, listRecommendations, getRecommendationById, getRecommendationByMonth };
