const mongoose = require('mongoose');

const recommendationSchema = new mongoose.Schema({
  recommendationId: { type: String, required: true },
  category: { type: String, required: true },
  title: { type: String, required: true },
  priority: { type: String, required: true, enum: ['High', 'Medium', 'Low'] },
  priorityScore: { type: Number, required: true },
  reason: { type: String, required: true },
  action: { type: String, required: true },
  expectedImprovement: { type: String, required: true },
  sourceType: { type: String, required: true, default: 'RuleBased' },
  ruleId: { type: String, required: true },
  triggeredBy: { type: Object, required: true },
  priorityReason: { type: String, required: true }
}, { _id: false });

const recommendationResultSchema = new mongoose.Schema({
  businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  sustainabilityRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'SustainabilityRecord', required: true },
  sustainabilityAssessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SustainabilityAssessment', required: true },
  mcdmAssessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'McdmAssessment', required: true },
  reportingMonth: { type: Number, required: true, min: 1, max: 12 },
  reportingYear: { type: Number, required: true, min: 2000, max: 2200 },
  recommendations: { type: [recommendationSchema], default: [] },
  recommendationVersion: { type: String, required: true, default: '1.0' },
  mcdmScore: { type: Number, default: null },
  priorityAreas: [{ type: String }]
}, { timestamps: true, versionKey: false });

recommendationResultSchema.index({ businessId: 1, mcdmAssessmentId: 1 }, { unique: true });
recommendationResultSchema.index({ businessId: 1, reportingYear: -1, reportingMonth: -1 });

module.exports = mongoose.model('RecommendationResult', recommendationResultSchema);
