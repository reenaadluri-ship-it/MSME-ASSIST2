const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Business = require('../models/Business');
const PasswordReset = require('../backend/models/PasswordReset');
const { requireAuth } = require('../middleware/auth');
const { sendPasswordResetOtpEmail } = require('../backend/utils/emailService');
const { sendPasswordResetOtpSms } = require('../backend/utils/smsService');
const { normalizeIdentifier, generateOtp, hashOtp, verifyOtp, validatePassword, buildDeliveryOptions, createPasswordResetTokenPayload, isResetTokenExpired } = require('../backend/utils/passwordResetService');

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const mobilePattern = /^[6-9]\d{9}$/;
const OTP_TTL_MS = 5 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;

function publicBusiness(business) {
  const value = business.toObject ? business.toObject() : business;
  delete value.passwordHash;
  return value;
}

function setToken(res, businessId) {
  const token = jwt.sign({ businessId }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.cookie('msme_token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 });
}

function genericResetResponse() {
  return { message: 'If an account exists with this email or mobile number, an OTP has been sent.' };
}

async function findBusinessByIdentifier(identifier) {
  const normalized = normalizeIdentifier(identifier);
  if (!normalized) return null;
  const orClauses = [];
  if (emailPattern.test(normalized)) orClauses.push({ email: normalized.toLowerCase() });
  if (mobilePattern.test(normalized)) orClauses.push({ mobile: normalized });
  if (!orClauses.length) return null;
  return Business.findOne({ $or: orClauses }).select('+passwordHash');
}

async function invalidatePreviousResetRequests(userId) {
  await PasswordReset.updateMany(
    { userId, purpose: 'password_reset', used: false, verified: false },
    { $set: { used: true, verified: false } }
  );
}

async function createPasswordResetRecord(user, identifier, deliveryMethod) {
  const normalized = normalizeIdentifier(identifier);
  const otp = generateOtp();
  const otpHash = await hashOtp(otp);
  const delivery = deliveryMethod && ['email', 'mobile'].includes(deliveryMethod) ? deliveryMethod : (user.email && user.mobile ? 'email' : user.email ? 'email' : 'mobile');
  const record = await PasswordReset.create({
    userId: user._id,
    identifier: normalized,
    identifierType: user.email && normalized.toLowerCase() === user.email.toLowerCase() ? 'email' : (user.mobile && normalized === user.mobile ? 'mobile' : 'email'),
    otpHash,
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
    attempts: 0,
    verified: false,
    used: false,
    purpose: 'password_reset',
    deliveryMethod: delivery,
  });
  return { record, otp };
}

async function sendOtpToUser(user, deliveryMethod, otp) {
  if (deliveryMethod === 'email') {
    if (!process.env.EMAIL_HOST || !process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD || !process.env.EMAIL_FROM) {
      // In development — emailService will print OTP to console
      if ((process.env.NODE_ENV || 'development') === 'development') {
        await sendPasswordResetOtpEmail(user.email, otp);
        return;
      }
      throw new Error('Email OTP delivery is unavailable right now.');
    }
    try {
      await sendPasswordResetOtpEmail(user.email, otp);
    } catch (emailError) {
      console.error('[OTP email failed]', emailError.message);
      if (emailError.message?.includes('535') || emailError.message?.includes('BadCredentials') ||
          emailError.message?.includes('Username and Password')) {
        throw new Error('Email delivery is currently unavailable. Please contact support or try again later.');
      }
      throw new Error('Unable to send OTP email. Please try again in a few minutes.');
    }
    return;
  }

  if (!process.env.SMS_PROVIDER || !process.env.SMS_API_KEY || !process.env.SMS_API_SECRET || !process.env.SMS_FROM) {
    throw new Error('Mobile OTP delivery is unavailable right now.');
  }
  await Promise.resolve(sendPasswordResetOtpSms(user.mobile, otp));
}

async function ensureOtpCooldown(userId) {
  const lastRequest = await PasswordReset.findOne({ userId, purpose: 'password_reset' }).sort({ createdAt: -1 }).lean();
  if (lastRequest && Date.now() - new Date(lastRequest.createdAt).getTime() < OTP_COOLDOWN_MS) {
    return true;
  }
  return false;
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, mobile, password, businessName, businessType, industry, location, msmeCategory, udyamNumber } = req.body;
    if (!name || !businessName || !businessType || !industry || !location || !msmeCategory || !email || !mobile || !password) return res.status(400).json({ message: 'Please complete all required fields.' });
    if (!emailPattern.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (!mobilePattern.test(mobile)) return res.status(400).json({ message: 'Enter a valid 10-digit Indian mobile number.' });
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return res.status(400).json({ message: 'Password must be at least 8 characters and include a letter and number.' });
    if (!['Micro', 'Small', 'Medium'].includes(msmeCategory)) return res.status(400).json({ message: 'Select a valid MSME category.' });
    if (await Business.exists({ email: email.toLowerCase() })) return res.status(409).json({ message: 'An account with this email already exists.' });
    const passwordHash = await bcrypt.hash(password, 12);
    const business = await Business.create({ name, email, mobile, passwordHash, businessName, businessType, industry, location, msmeCategory, udyamNumber });
    setToken(res, business._id.toString());
    res.status(201).json({ business: publicBusiness(business), message: 'Registration successful.' });
  } catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const business = await Business.findOne({ email: String(email || '').toLowerCase() }).select('+passwordHash');
    if (!business || !(await bcrypt.compare(password || '', business.passwordHash))) return res.status(401).json({ message: 'Incorrect email or password.' });
    setToken(res, business._id.toString());
    res.json({ business: publicBusiness(business), message: 'Login successful.' });
  } catch (error) { next(error); }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const identifier = normalizeIdentifier(req.body?.identifier);
    if (!identifier) return res.status(400).json({ message: 'Enter a valid email address or mobile number.' });
    const business = await findBusinessByIdentifier(identifier);
    if (!business) return res.json(genericResetResponse());

    if (await ensureOtpCooldown(business._id)) {
      return res.json(genericResetResponse());
    }

    const methods = buildDeliveryOptions({ email: business.email, mobile: business.mobile });
    if (!methods.length) return res.json(genericResetResponse());

    await invalidatePreviousResetRequests(business._id);
    const { otp, record } = await createPasswordResetRecord(business, identifier, methods[0]);
    const deliveryMethod = record.deliveryMethod;
    try {
      await sendOtpToUser(business, deliveryMethod, otp);
    } catch (error) {
      await PasswordReset.deleteOne({ _id: record._id });
      if (methods.length > 1 && deliveryMethod !== methods[0]) {
        return res.status(503).json({ message: error.message || 'OTP delivery is unavailable.' });
      }
    }

    return res.json({
      ...genericResetResponse(),
      deliveryMethods: methods
      // Note: identifier is NOT returned to prevent account enumeration
    });
  } catch (error) { next(error); }
});

router.post('/send-reset-otp', async (req, res, next) => {
  try {
    const identifier = normalizeIdentifier(req.body?.identifier);
    const deliveryMethod = String(req.body?.deliveryMethod || '').toLowerCase();
    if (!identifier) return res.status(400).json({ message: 'Enter a valid email address or mobile number.' });
    if (!['email', 'mobile'].includes(deliveryMethod)) return res.status(400).json({ message: 'Choose a valid delivery method.' });

    const business = await findBusinessByIdentifier(identifier);
    if (!business) return res.json(genericResetResponse());
    const availableMethods = buildDeliveryOptions({ email: business.email, mobile: business.mobile });
    if (!availableMethods.includes(deliveryMethod)) return res.status(400).json({ message: 'This delivery method is not available for this account.' });
    if (await ensureOtpCooldown(business._id)) return res.json(genericResetResponse());

    await invalidatePreviousResetRequests(business._id);
    const { otp, record } = await createPasswordResetRecord(business, identifier, deliveryMethod);
    try {
      await sendOtpToUser(business, deliveryMethod, otp);
      return res.json({
        ...genericResetResponse(),
        deliveryMethods: availableMethods,
        resetRequestId: record._id.toString(),
      });
    } catch (error) {
      await PasswordReset.deleteOne({ _id: record._id });
      return res.status(503).json({ message: error.message || 'OTP delivery is unavailable.' });
    }
  } catch (error) { next(error); }
});

router.post('/verify-reset-otp', async (req, res, next) => {
  try {
    const identifier = normalizeIdentifier(req.body?.identifier);
    const otp = String(req.body?.otp || '').trim();
    if (!identifier || !otp || !/^\d{6}$/.test(otp)) return res.status(400).json({ message: 'Enter a valid 6-digit OTP.' });

    const business = await findBusinessByIdentifier(identifier);
    if (!business) return res.status(400).json({ message: 'The OTP is invalid or has expired.' });

    const record = await PasswordReset.findOne({ userId: business._id, purpose: 'password_reset', used: false, identifier }).sort({ createdAt: -1 });
    if (!record || new Date(record.expiresAt).getTime() < Date.now()) {
      return res.status(400).json({ message: 'The OTP is invalid or has expired.' });
    }

    const match = await verifyOtp(record.otpHash, otp);
    if (!match) {
      record.attempts = (record.attempts || 0) + 1;
      if (record.attempts >= 5) {
        record.used = true;
        record.verified = false;
        await record.save();
        return res.status(400).json({ message: 'Too many incorrect attempts. Please request a new OTP.' });
      }
      await record.save();
      return res.status(400).json({ message: 'Invalid OTP. Please try again.' });
    }

    record.verified = true;
    record.used = false;
    await record.save();
    const resetToken = jwt.sign({ businessId: business._id.toString(), resetId: record._id.toString(), purpose: 'password_reset' }, process.env.JWT_SECRET, { expiresIn: '10m' });
    return res.json({ message: 'OTP verified successfully.', resetToken, expiresInMinutes: 10 });
  } catch (error) { next(error); }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const { resetToken, newPassword, confirmPassword } = req.body || {};
    if (!resetToken) return res.status(400).json({ message: 'Reset authorization is missing or has expired.' });

    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ message: 'Reset authorization is invalid or has expired.' });
    }

    if (decoded.purpose !== 'password_reset' || !decoded.businessId || !decoded.resetId) {
      return res.status(401).json({ message: 'Reset authorization is invalid for this operation.' });
    }

    const record = await PasswordReset.findById(decoded.resetId);
    if (!record || record.used || !record.verified || new Date(record.expiresAt).getTime() < Date.now()) {
      return res.status(401).json({ message: 'Reset authorization has expired or already been used.' });
    }

    if (!newPassword || !confirmPassword) return res.status(400).json({ message: 'Please enter a new password and confirm it.' });
    if (newPassword !== confirmPassword) return res.status(400).json({ message: 'Passwords do not match.' });
    if (!validatePassword(newPassword)) return res.status(400).json({ message: 'Password must be at least 8 characters, include uppercase, lowercase, and a number.' });

    const business = await Business.findById(decoded.businessId).select('+passwordHash');
    if (!business) return res.status(404).json({ message: 'Business account not found.' });

    business.passwordHash = await bcrypt.hash(newPassword, 12);
    await business.save();

    record.used = true;
    record.verified = false;
    await record.save();
    await PasswordReset.updateMany({ userId: business._id, purpose: 'password_reset', _id: { $ne: record._id } }, { $set: { used: true, verified: false } });

    res.clearCookie('msme_token');
    res.json({ message: 'Password updated successfully.' });
  } catch (error) { next(error); }
});

router.post('/logout', (req, res) => { res.clearCookie('msme_token'); res.json({ message: 'Logged out successfully.' }); });
router.get('/me', requireAuth, async (req, res, next) => {
  try { const business = await Business.findById(req.businessId); if (!business) return res.status(404).json({ message: 'Business not found.' }); res.json({ business: publicBusiness(business) }); }
  catch (error) { next(error); }
});

// ── Admin role management ─────────────────────────────────────────────────────

/**
 * POST /api/auth/make-admin
 * Promotes an account to admin using the ADMIN_SECRET from environment.
 * A user submits their own account + the secret to self-promote.
 * This avoids needing a separate admin registration flow.
 *
 * Body: { secret: string }
 */
router.post('/make-admin', requireAuth, async (req, res, next) => {
  try {
    const adminSecret = process.env.ADMIN_SECRET;
    if (!adminSecret) {
      return res.status(503).json({ message: 'Admin promotion is not configured on this server.' });
    }
    const { secret } = req.body || {};
    if (!secret || secret !== adminSecret) {
      return res.status(403).json({ message: 'Invalid admin secret.' });
    }
    const business = await Business.findByIdAndUpdate(
      req.businessId,
      { role: 'admin' },
      { new: true }
    );
    if (!business) return res.status(404).json({ message: 'Account not found.' });
    return res.json({
      message: 'Your account has been promoted to admin. You can now upload and manage RAG documents.',
      role: business.role
    });
  } catch (error) { next(error); }
});

/**
 * GET /api/auth/role
 * Returns the current user's role. Frontend uses this to show/hide admin UI.
 */
router.get('/role', requireAuth, async (req, res, next) => {
  try {
    const business = await Business.findById(req.businessId).select('role').lean();
    if (!business) return res.status(404).json({ message: 'Account not found.' });
    return res.json({ role: business.role || 'user' });
  } catch (error) { next(error); }
});

module.exports = router;
