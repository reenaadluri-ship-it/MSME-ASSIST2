const jwt = require('jsonwebtoken');
const Business = require('../models/Business');

function requireAuth(req, res, next) {
  const token = req.cookies.msme_token;
  if (!token) return res.status(401).json({ message: 'Authentication required.' });
  try {
    req.businessId = jwt.verify(token, process.env.JWT_SECRET).businessId;
    next();
  } catch {
    res.clearCookie('msme_token');
    return res.status(401).json({ message: 'Your session has expired. Please log in again.' });
  }
}

/**
 * requireAdmin — must be used AFTER requireAuth.
 * Looks up the business's role field and rejects non-admin users with 403.
 */
async function requireAdmin(req, res, next) {
  try {
    const business = await Business.findById(req.businessId).select('role').lean();
    if (!business) return res.status(401).json({ message: 'Account not found.' });
    if (business.role !== 'admin') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ADMIN_ONLY',
          message: 'This action is restricted to administrators only.'
        }
      });
    }
    next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { requireAuth, requireAdmin };
