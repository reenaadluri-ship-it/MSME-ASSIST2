const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { getProgressAnalytics } = require('../controllers/analyticsController');

const router = express.Router();
router.use(requireAuth);
router.get('/progress', getProgressAnalytics);

module.exports = router;
