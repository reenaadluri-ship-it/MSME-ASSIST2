const express = require('express');
const Business = require('../models/Business');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/profile', async (req, res, next) => { try { res.json({ business: await Business.findById(req.businessId) }); } catch (error) { next(error); } });
router.put('/profile', async (req, res, next) => {
  try {
    const allowed = [
      // existing fields
      'name', 'mobile', 'businessName', 'businessType', 'industry', 'location',
      'msmeCategory', 'udyamNumber',
      // new scheme-matching fields
      'state', 'district', 'ruralUrban',
      'businessStage', 'businessConstitution',
      'projectCost', 'fundingRequirement', 'intendedSupport',
      'ownerAge', 'ownerGender', 'ownerCategory', 'ownerEducation'
    ];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));

    // Numeric validation for financial fields
    for (const numField of ['projectCost', 'fundingRequirement', 'ownerAge']) {
      if (numField in updates) {
        const val = updates[numField] === null || updates[numField] === '' ? null : Number(updates[numField]);
        if (val !== null && !Number.isFinite(val)) {
          return res.status(400).json({ message: `${numField} must be a valid number.` });
        }
        updates[numField] = val;
      }
    }

    // Sanitize intendedSupport array
    if ('intendedSupport' in updates) {
      if (!Array.isArray(updates.intendedSupport)) {
        updates.intendedSupport = updates.intendedSupport ? [String(updates.intendedSupport)] : [];
      }
    }

    const business = await Business.findByIdAndUpdate(req.businessId, updates, { new: true, runValidators: true });
    if (!business) return res.status(404).json({ message: 'Business not found.' });
    res.json({ business, message: 'Business profile updated.' });
  } catch (error) { next(error); }
});
module.exports = router;
