const mongoose = require('mongoose');

// ── Normalized eligibility rule sub-schema ────────────────────────────────────
// Each rule maps a business profile field to an operator + expected value.
// Source evidence (PDF filename + page) is preserved per rule so results are
// traceable back to the original document.
const eligibilityRuleSchema = new mongoose.Schema({
  ruleId:            { type: String, required: true },
  field:             { type: String, required: true },   // business profile field path
  operator:          {
    type: String,
    required: true,
    enum: ['IN', 'PRESENT', 'EQUALS', 'GTE', 'LTE', 'BETWEEN', 'LOCATION_MATCH', 'INDUSTRY_MATCH', 'UNKNOWN']
  },
  // value / allowedValues / min+max depend on operator
  value:             mongoose.Schema.Types.Mixed,        // for EQUALS / LOCATION_MATCH / INDUSTRY_MATCH
  allowedValues:     [mongoose.Schema.Types.Mixed],      // for IN
  min:               Number,                             // for GTE / BETWEEN
  max:               Number,                             // for LTE / BETWEEN
  mandatory:         { type: Boolean, default: true },   // non-mandatory rules contribute to score only
  description:       String,
  sourceDocument:    String,   // PDF filename or document ID
  pageNumber:        Number,
  evidenceExcerpt:   String,   // verbatim supporting text (≤ 300 chars)
  verificationStatus: { type: String, enum: ['verified', 'unverified', 'conflict', 'outdated'], default: 'unverified' }
}, { _id: false });

// ── Benefit / funding sub-schema ──────────────────────────────────────────────
const benefitSchema = new mongoose.Schema({
  type:         String,   // e.g. 'Subsidy', 'Loan', 'Credit Guarantee', 'Certification'
  description:  String,
  amount:       String,   // free-text, e.g. '15-35% of project cost' — never invent numbers
  maxAmount:    Number,   // ₹ lakhs, null if unknown
  sourceDocument: String,
  pageNumber:   Number,
  verificationStatus: { type: String, default: 'unverified' }
}, { _id: false });

// ── Main Scheme schema ─────────────────────────────────────────────────────────
const schemeSchema = new mongoose.Schema({
  schemeId:            { type: String, unique: true, required: true },
  name:                { type: String, required: true },
  objective:           String,   // short purpose statement from source
  description:         String,
  governmentLevel:     { type: String, enum: ['Central', 'State', 'District', null], default: null },
  ministry:            String,
  implementingAgency:  String,
  stateApplicability:  [String],  // [] = all-India; populated list = state-specific
  geographicScope:     { type: String, enum: ['All India', 'State-specific', 'Rural', 'Urban', 'Rural and Urban', null], default: null },

  // ── Target applicant ────────────────────────────────────────────────────────
  categories:          [String],  // 'Micro', 'Small', 'Medium', 'Startup', 'Any'
  industries:          [String],  // [] = all industries
  businessStages:      [String],  // 'New', 'Existing', 'Both'
  constitutions:       [String],  // Proprietorship, Partnership …

  // ── Financial parameters ────────────────────────────────────────────────────
  maxProjectCost:      { type: Number, default: null },   // ₹ lakhs
  maxFundingAmount:    { type: Number, default: null },   // ₹ lakhs
  ownContribution:     String,   // e.g. '10% of project cost'

  // ── Rules and benefits ──────────────────────────────────────────────────────
  eligibilityRules:    { type: [eligibilityRuleSchema], default: [] },
  benefits:            { type: [benefitSchema], default: [] },
  requiredDocuments:   [String],
  applicationInformation: String,
  applicationUrl:      String,   // official application portal URL (verified only)
  sourceUrl:           String,   // primary source URL
  sourceDocument:      String,   // primary source PDF filename/ID
  sourceDocuments:     [String], // all PDFs that reference this scheme

  // ── Type classification (for UI filtering) ─────────────────────────────────
  supportTypes:        [String],  // 'Loan', 'Subsidy', 'Credit Guarantee', 'Certification', …
  schemeCategory:      String,   // e.g. 'Credit & Finance', 'Sustainability', 'Technology'

  // ── Status & versioning ─────────────────────────────────────────────────────
  effectiveDate:       Date,
  expiryDate:          Date,
  lastVerifiedAt:      { type: Date, default: null },
  verificationStatus:  { type: String, enum: ['verified', 'unverified', 'conflict', 'outdated'], default: 'unverified' },
  // Legacy status string kept for backward compat with existing API consumers
  status:              { type: String, default: 'reference_requires_current_verification' },

  // ── Conflict tracking ───────────────────────────────────────────────────────
  conflictNotes:       [String],   // populated when two source docs disagree
  catalogVersion:      { type: String, default: '2.0' }

}, { timestamps: true, versionKey: false });

schemeSchema.index({ categories: 1 });
schemeSchema.index({ supportTypes: 1 });

module.exports = mongoose.model('Scheme', schemeSchema);
