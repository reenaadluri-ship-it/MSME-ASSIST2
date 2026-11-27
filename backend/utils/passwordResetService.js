const crypto = require('crypto');
const bcrypt = require('bcryptjs');

function normalizeIdentifier(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.includes('@')) return raw.toLowerCase();
  return raw.replace(/\D/g, '');
}

function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString().padStart(6, '0');
}

async function hashOtp(otp) {
  return bcrypt.hash(String(otp), 12);
}

async function verifyOtp(hash, otp) {
  if (!hash || !otp) return false;
  return bcrypt.compare(String(otp), hash);
}

function validatePassword(password) {
  const value = String(password ?? '');
  if (value.length < 8) return false;
  if (!/[A-Z]/.test(value)) return false;
  if (!/[a-z]/.test(value)) return false;
  if (!/\d/.test(value)) return false;
  return true;
}

function buildDeliveryOptions({ email, mobile }) {
  const methods = [];
  if (email) methods.push('email');
  if (mobile) methods.push('mobile');
  return methods;
}

function createPasswordResetTokenPayload({ businessId, resetId, purpose = 'password_reset' }, expiresInMs = 10 * 60 * 1000) {
  return {
    businessId,
    resetId,
    purpose,
    exp: Date.now() + expiresInMs,
  };
}

function isResetTokenExpired(exp) {
  return Date.now() > Number(exp);
}

module.exports = {
  normalizeIdentifier,
  generateOtp,
  hashOtp,
  verifyOtp,
  validatePassword,
  buildDeliveryOptions,
  createPasswordResetTokenPayload,
  isResetTokenExpired,
};
