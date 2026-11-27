const path = require('path');
const nodemailer = require('nodemailer');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

function getEmailConfig() {
  return {
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT || 465),
    secure: String(process.env.EMAIL_SECURE || 'true').toLowerCase() === 'true',
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
    from: process.env.EMAIL_FROM,
  };
}

async function verifySmtpConfiguration() {
  const { host, port, secure, user, pass, from } = getEmailConfig();
  if (!host || !user || !pass || !from) {
    return { ok: false, message: 'SMTP configuration is missing. Set EMAIL_HOST, EMAIL_USER, EMAIL_PASSWORD, EMAIL_FROM, and EMAIL_PORT in your local .env.' };
  }

  const transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });

  try {
    await transporter.verify();
    return { ok: true, message: 'SMTP configuration verified.' };
  } catch (error) {
    const hint = error.message?.includes('535') || error.message?.includes('Username and Password')
      ? 'Gmail rejected the password. Use a Gmail App Password: myaccount.google.com/apppasswords'
      : 'SMTP error: ' + error.message;
    return { ok: false, message: hint };
  }
}

async function sendPasswordResetOtpEmail(email, otp) {
  const isDev = (process.env.NODE_ENV || 'development') === 'development';

  // ── Development mode — always print OTP to server console ─────────────────
  // This ensures the demo/viva always works even if email is not configured.
  if (isDev) {
    console.log('\n' + '='.repeat(50));
    console.log('  📧  OTP FOR:', email);
    console.log('  🔑  YOUR OTP:', otp);
    console.log('  ⏰  Expires in 5 minutes');
    console.log('='.repeat(50) + '\n');
  }

  const { host, port, secure, user, pass, from } = getEmailConfig();

  // If email not configured — in dev mode just return (OTP already in console)
  if (!host || !user || !pass || !from) {
    if (isDev) return true; // OTP printed to console — good enough for dev/demo
    throw new Error('Email OTP delivery is temporarily unavailable. Please try again later.');
  }

  // Try to send actual email
  const transporter = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });

  try {
    await transporter.sendMail({
      from,
      to: email,
      subject: 'MSMEAssist — Your Password Reset OTP',
      text: [
        'Hello,',
        '',
        'Your MSMEAssist password reset OTP is:',
        '',
        '  ' + String(otp),
        '',
        'This OTP is valid for 5 minutes.',
        'Enter it on the MSMEAssist verification page to reset your password.',
        '',
        'If you did not request this, please ignore this email.',
        '',
        'Regards,',
        'MSMEAssist Team',
      ].join('\n'),
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e0e0e0;border-radius:8px">
          <div style="background:#1a3a5c;padding:16px;border-radius:6px 6px 0 0;text-align:center">
            <h2 style="color:#fff;margin:0">MSMEAssist</h2>
          </div>
          <div style="padding:24px">
            <p style="font-size:16px">Your password reset OTP is:</p>
            <div style="background:#f4f7fb;border-radius:8px;padding:20px;text-align:center;margin:16px 0">
              <span style="font-size:36px;font-weight:bold;letter-spacing:12px;color:#1a3a5c">${otp}</span>
            </div>
            <p style="color:#666;font-size:13px">This OTP expires in <strong>5 minutes</strong>.</p>
            <p style="color:#666;font-size:13px">If you did not request this, please ignore this email.</p>
          </div>
        </div>
      `
    });
    if (isDev) console.log('[email] OTP email sent successfully to', email);
    return true;
  } catch (emailError) {
    console.error('[email] Send failed:', emailError.message);
    // In dev mode — OTP already printed to console, so don't throw
    if (isDev) {
      console.log('[dev] Email failed but OTP is visible in console above ↑');
      return true;
    }
    if (emailError.message?.includes('535') || emailError.message?.includes('BadCredentials')) {
      throw new Error('Email delivery is currently unavailable. Please contact support or try again later.');
    }
    throw new Error('Unable to send OTP email. Please try again in a few minutes.');
  }
}

module.exports = { getEmailConfig, verifySmtpConfiguration, sendPasswordResetOtpEmail };
