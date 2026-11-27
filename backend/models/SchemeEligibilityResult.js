const mongoose = require('mongoose');

const schemeEligibilityResultSchema = new mongoose.Schema({
  businessId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  schemeId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Scheme' },  // optional — may be null for catalog-only schemes
  schemeKey:    { type: String, required: true },

  // Period is optional now — scheme evaluation no longer requires a reporting period
  reportingMonth: { type: Number, min: 1, max: 12, default: null },
  reportingYear:  { type: Number, min: 2000, max: 2200, default: null },

  // ── Extended status ──────────────────────────────────────────────────────────
  // ELIGIBLE          — all known mandatory conditions satisfied and verified
  // POTENTIAL_MATCH   — profile suggests match but some conditions unresolved
  // NEEDS_INFORMATION — required profile fields are missing
  // NOT_ELIGIBLE      — at least one verified mandatory condition failed
  // VERIFY            — legacy value kept for backward compat
  status: {
    type: String,
    enum: ['ELIGIBLE', 'POTENTIAL_MATCH', 'NEEDS_INFORMATION', 'NOT_ELIGIBLE', 'VERIFY'],
    required: true
  },

  // ── Score (0–100, optional) ─────────────────────────────────────────────────
  eligibilityScore:     { type: Number, min: 0, max: 100, default: null },
  relevanceScore:       { type: Number, min: 0, max: 100, default: null },
  combinedScore:        { type: Number, min: 0, max: 100, default: null },

  // ── Detailed rule results ───────────────────────────────────────────────────
  matchedRules:         [String],
  failedRules:          [String],
  unresolvableRules:    [String],
  verificationRequirements: [String],
  requiredInformation:  [String],    // profile fields that are missing
  matchedCriteria:      [{ type: Object }],
  failedCriteria:       [{ type: Object }],
  unresolvableCriteria: [{ type: Object }],
  evaluatedRules:       [{ type: Object }],

  // ── Benefits and documents (populated from scheme at eval time) ─────────────
  applicableBenefits:   [{ type: Object }],
  requiredDocuments:    [String],

  // ── RAG evidence citations ──────────────────────────────────────────────────
  ragSources:           [{ type: Object }],  // retrieved KnowledgeChunk summaries

  // ── Human-readable explanation ──────────────────────────────────────────────
  explanation:          String,
  matchReasons:         [String],
  conflictNotes:        [String],

  evaluatedAt: { type: Date, default: Date.now }
}, { timestamps: true, versionKey: false });

// unique per business + scheme (period-independent now that evaluation
// doesn't require a reporting period; sparse so null values are excluded)
schemeEligibilityResultSchema.index(
  { businessId: 1, schemeKey: 1 },
  { unique: true }
);
schemeEligibilityResultSchema.index({ businessId: 1, status: 1 });
schemeEligibilityResultSchema.index({ businessId: 1, combinedScore: -1 });

module.exports = mongoose.model('SchemeEligibilityResult', schemeEligibilityResultSchema);
