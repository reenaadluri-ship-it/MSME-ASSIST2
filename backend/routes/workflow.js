const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { runAssessment } = require('../controllers/integrationController');

const router = express.Router();
router.use(requireAuth);
router.post('/assessment', runAssessment);

module.exports = router;
