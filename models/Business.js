const mongoose = require('mongoose');

const businessSchema = new mongoose.Schema({
  // ── Core account fields ────────────────────────────────────────────────────
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  mobile: { type: String, required: true, match: /^[6-9]\d{9}$/ },
  passwordHash: { type: String, required: true, select: false },

  // ── Business identity ──────────────────────────────────────────────────────
  businessName: { type: String, required: true, trim: true, minlength: 2, maxlength: 150 },
  businessType: { type: String, required: true, trim: true },
  industry: { type: String, required: true, trim: true },

  // ── Location (extended for scheme geo-matching) ────────────────────────────
  location: { type: String, required: true, trim: true },
  state: { type: String, trim: true, default: null },
  district: { type: String, trim: true, default: null },
  ruralUrban: { type: String, enum: ['Rural', 'Urban', 'Semi-Urban', null], default: null },

  // ── MSME classification ────────────────────────────────────────────────────
  msmeCategory: { type: String, enum: ['Micro', 'Small', 'Medium'], required: true },
  udyamNumber: { type: String, trim: true, maxlength: 40, default: null },

  // ── Scheme-matching fields ─────────────────────────────────────────────────
  businessStage: {
    type: String,
    enum: ['New', 'Existing', null],
    default: null
  },
  businessConstitution: {
    type: String,
    enum: ['Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'OPC', 'Society', 'Trust', 'Co-operative', 'Other', null],
    default: null
  },
  projectCost: { type: Number, min: 0, default: null },       // in ₹ lakhs
  fundingRequirement: { type: Number, min: 0, default: null }, // in ₹ lakhs
  intendedSupport: {
    type: [String],
    enum: ['Loan', 'Subsidy', 'Credit Guarantee', 'Certification', 'Sustainability', 'Technology Upgrade', 'Marketing', 'Training', 'Other'],
    default: []
  },

  // ── Applicant details (only collected when relevant to scheme eligibility) ─
  ownerAge: { type: Number, min: 18, max: 100, default: null },
  ownerGender: { type: String, enum: ['Male', 'Female', 'Other', null], default: null },
  ownerCategory: {
    type: String,
    enum: ['General', 'SC', 'ST', 'OBC', 'Minority', 'Women', 'PwD', null],
    default: null
  },
  ownerEducation: { type: String, trim: true, default: null },

  // ── Role (access control) ──────────────────────────────────────────────────
  role: { type: String, enum: ['user', 'admin'], default: 'user' }

}, { timestamps: true, versionKey: false });

module.exports = mongoose.model('Business', businessSchema);
