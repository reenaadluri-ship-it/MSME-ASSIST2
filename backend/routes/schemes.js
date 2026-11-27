const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const {
  evaluateSchemes,
  recommendSchemes,
  listEligibility,
  listSchemes
} = require('../controllers/schemeController');

const router = express.Router();
router.use(requireAuth);

// List all schemes from catalog
router.get('/', listSchemes);

// Full evaluation: evaluate profile against all schemes, persist results, return ranked list
// Does NOT require sustainability / MCDM data
router.post('/evaluate', evaluateSchemes);

// Lightweight on-the-fly recommendation (no persistence)
// Supports ?status=POTENTIAL_MATCH, ?category=credit, ?support=subsidy
router.get('/recommendations', recommendSchemes);

// Return previously saved eligibility results for the authenticated business
router.get('/eligibility', listEligibility);

module.exports = router;
