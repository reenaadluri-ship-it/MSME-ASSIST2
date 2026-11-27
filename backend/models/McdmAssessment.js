const mongoose = require('mongoose');

const mcdmAssessmentSchema = new mongoose.Schema({
  businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  sustainabilityRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'SustainabilityRecord', required: true },
  sustainabilityAssessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SustainabilityAssessment', required: true },
  reportingMonth: { type: Number, required: true, min: 1, max: 12 },
  reportingYear: { type: Number, required: true, min: 2000, max: 2200 },
  criteria: { type: Object, default: {} },
  decisionMatrix: { type: Object, default: {} },
  normalizedDecisionMatrix: { type: Object, default: {} },
  criterionPerformance: [{ type: Object, default: {} }],
  priorityDetails: [{ type: Object, default: {} }],
  bwm: { type: Object, default: {} },
  entropy: { type: Object, default: {} },
  hybrid: { type: Object, default: {} },
  dNumbers: { type: Object, default: {} },
  finalScore: { type: Number, default: 0 },
  weightedScores: { type: Object, default: {} },
  weights: { type: Object, default: {} },
  rankings: [{ type: Object, default: {} }],
  strengths: [{ type: String, default: [] }],
  weaknesses: [{ type: String, default: [] }],
  priorityAreas: [{ type: String, default: [] }],
  status: { type: String, default: 'ready' },
  calculationVersion: { type: String, default: '1.0' },
  rawOutput: { type: Object, default: {} },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true, versionKey: false });

mcdmAssessmentSchema.index({ businessId: 1, sustainabilityAssessmentId: 1 }, { unique: true });

module.exports = mongoose.model('McdmAssessment', mcdmAssessmentSchema);
