const SustainabilityRecord = require('../../models/SustainabilityRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const { calculateAssessment } = require('../engines/sustainabilityEngine');
const { upsertAssessment } = require('../services/assessmentWorkflow');

async function ensureOwnSustainabilityRecord(businessId, recordId) {
  return SustainabilityRecord.findOne({ _id: recordId, businessId });
}

async function calculateAssessmentForRecord(req, res, next) {
  try {
    const record = await ensureOwnSustainabilityRecord(req.businessId, req.params.sustainabilityRecordId);
    if (!record) return res.status(404).json({ message: 'Sustainability record not found.' });

    const assessmentData = calculateAssessment(record.toObject());

    // Only hard-block on validation errors (negative values).
    // Partial/incomplete data (zero production, missing water etc.) is allowed
    // so new businesses can get an assessment from their first entry.
    if (assessmentData.status === 'validation_error') {
      return res.status(422).json({
        success: false,
        error: {
          code: 'ASSESSMENT_VALIDATION_FAILED',
          message: 'Sustainability data contains validation errors. Check for negative values.',
          warnings: assessmentData.warnings
        }
      });
    }

    const assessment = await upsertAssessment({ businessId: req.businessId, record, assessmentData });
    return res.status(200).json({ assessment, message: 'Assessment calculated successfully.' });
  } catch (error) {
    return next(error);
  }
}

async function listAssessments(req, res, next) {
  try {
    const assessments = await SustainabilityAssessment.find({ businessId: req.businessId }).sort({ reportingYear: -1, reportingMonth: -1 }).lean();
    return res.json({ assessments });
  } catch (error) {
    return next(error);
  }
}

async function getAssessmentById(req, res, next) {
  try {
    const assessment = await SustainabilityAssessment.findOne({ _id: req.params.id, businessId: req.businessId }).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found.' });
    return res.json({ assessment });
  } catch (error) {
    return next(error);
  }
}

async function getAssessmentByMonth(req, res, next) {
  try {
    const assessment = await SustainabilityAssessment.findOne({
      businessId: req.businessId,
      reportingYear: Number(req.params.year),
      reportingMonth: Number(req.params.month)
    }).lean();
    if (!assessment) return res.status(404).json({ message: 'Assessment not found for that period.' });
    return res.json({ assessment });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  calculateAssessmentForRecord,
  listAssessments,
  getAssessmentById,
  getAssessmentByMonth
};
