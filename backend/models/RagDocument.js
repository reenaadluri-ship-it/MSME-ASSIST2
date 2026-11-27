const mongoose = require('mongoose');

const ragDocumentSchema = new mongoose.Schema({
  documentId: { type: String, required: true, index: true, unique: true },
  documentTitle: { type: String, required: true },
  domain: { type: String, enum: ['government_schemes', 'sustainability'], required: true },
  pipeline: { type: String, enum: ['government_scheme', 'sustainability_guidance'], required: true },
  source: { type: String, required: true },
  sourceUrl: String,
  issuingAuthority: String,
  fileName: String,
  storageDirectory: String,
  storagePath: String,
  contentHash: String,
  version: { type: Number, default: 1 },
  status: { type: String, enum: ['active', 'updated', 'archived', 'missing', 'error'], default: 'active' },
  verificationStatus: { type: String, default: 'unverified' },
  lastCheckedAt: Date,
  lastVerifiedAt: Date,
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true, versionKey: false });

module.exports = mongoose.model('RagDocument', ragDocumentSchema);
