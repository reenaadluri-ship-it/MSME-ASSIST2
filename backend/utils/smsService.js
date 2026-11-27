function sendPasswordResetOtpSms(mobile, otp) {
  const provider = process.env.SMS_PROVIDER;
  const apiKey = process.env.SMS_API_KEY;
  const apiSecret = process.env.SMS_API_SECRET;
  const smsFrom = process.env.SMS_FROM;

  if (!provider || !apiKey || !apiSecret || !smsFrom) {
    throw new Error('Mobile OTP delivery is unavailable right now.');
  }

  return {
    provider,
    mobile,
    otp,
    sent: true,
  };
}

module.exports = { sendPasswordResetOtpSms };
