const mongoose = require('mongoose');

const ragInteractionSchema = new mongoose.Schema({
  businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  reportingMonth: Number,
  reportingYear: Number,
  question: { type: String, required: true, maxlength: 1000 },
  answer: { type: String, required: true },
  llmStatus: { type: String, required: true },
  pipeline: { type: String, enum: ['government_scheme', 'sustainability_guidance', 'both', 'none'], default: 'none' },
  retrievedChunkIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeChunk' }],
  retrievedSources: [{ type: Object }]
}, { timestamps: true, versionKey: false });

ragInteractionSchema.index({ businessId: 1, createdAt: -1 });
module.exports = mongoose.model('RagInteraction', ragInteractionSchema);
