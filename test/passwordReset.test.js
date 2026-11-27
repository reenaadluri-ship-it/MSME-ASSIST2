const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeIdentifier,
  generateOtp,
  hashOtp,
  verifyOtp,
  validatePassword,
  buildDeliveryOptions,
  isResetTokenExpired,
  createPasswordResetTokenPayload,
} = require('../backend/utils/passwordResetService');

test('forgot password normalizes email and mobile identifiers', () => {
  assert.equal(normalizeIdentifier('  USER@EXAMPLE.COM  '), 'user@example.com');
  assert.equal(normalizeIdentifier('9876543210'), '9876543210');
});

test('OTP generation creates a 6-digit numeric value', () => {
  const otp = generateOtp();
  assert.match(String(otp), /^\d{6}$/);
  assert.ok(Number(otp) >= 100000 && Number(otp) <= 999999);
});

test('OTP hashing is one-way and does not equal the raw OTP', async () => {
  const otp = '123456';
  const hash = await hashOtp(otp);
  assert.notEqual(hash, otp);
  assert.ok(await verifyOtp(hash, otp));
  assert.equal(await verifyOtp(hash, '654321'), false);
});

test('password strength validation rejects weak passwords and accepts strong ones', () => {
  assert.equal(validatePassword('weak'), false);
  assert.equal(validatePassword('Welcome1'), true);
  assert.equal(validatePassword('welcome123'), false);
});

test('delivery options include only registered recovery methods', () => {
  const options = buildDeliveryOptions({ email: 'user@example.com', mobile: '9876543210' });
  assert.deepEqual(options, ['email', 'mobile']);
  assert.deepEqual(buildDeliveryOptions({ email: 'user@example.com' }), ['email']);
  assert.deepEqual(buildDeliveryOptions({ mobile: '9876543210' }), ['mobile']);
  assert.deepEqual(buildDeliveryOptions({}), []);
});

test('password reset token payload contains expected expiring metadata', () => {
  const payload = createPasswordResetTokenPayload({ businessId: 'abc', purpose: 'password_reset' }, 300000);
  assert.equal(payload.businessId, 'abc');
  assert.equal(payload.purpose, 'password_reset');
  assert.ok(payload.exp > Date.now());
});

test('expired reset tokens are detected as expired', () => {
  assert.equal(isResetTokenExpired(Date.now() - 1000), true);
  assert.equal(isResetTokenExpired(Date.now() + 1000), false);
});
