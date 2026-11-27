const mongoose = require('mongoose');

const passwordResetSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
  identifier: { type: String, required: true, trim: true },
  identifierType: { type: String, enum: ['email', 'mobile'], required: true },
  otpHash: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 300 } },
  attempts: { type: Number, default: 0 },
  verified: { type: Boolean, default: false },
  used: { type: Boolean, default: false },
  purpose: { type: String, default: 'password_reset' },
  deliveryMethod: { type: String, enum: ['email', 'mobile'], default: 'email' },
}, { timestamps: true, versionKey: false });

module.exports = mongoose.model('PasswordReset', passwordResetSchema);
