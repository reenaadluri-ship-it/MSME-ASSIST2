const mongoose = require('mongoose');

const knowledgeChunkSchema = new mongoose.Schema({
  documentId: String,
  text: { type: String, required: true },
  tokens: [{ type: String }],
  embedding: [{ type: Number }],
  documentTitle: { type: String, required: true },
  category: { type: String, required: true },
  domain: { type: String, enum: ['government_schemes', 'sustainability'], required: true },
  pipeline: { type: String, enum: ['government_scheme', 'sustainability_guidance'], required: true },
  source: { type: String, required: true },
  sourceUrl: String,
  issuingAuthority: String,
  schemeId: String,
  chunkIndex: Number,
  embeddingModel: String,
  embeddingDimensions: Number,
  page: Number,
  section: String,
  date: Date,
  verificationStatus: { type: String, default: 'unverified' },
  lastVerifiedAt: Date,
  contentHash: { type: String, default: null }   // SHA-256 of source PDF buffer
}, { timestamps: true, versionKey: false });

knowledgeChunkSchema.index({ category: 1, verificationStatus: 1 });
module.exports = mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
