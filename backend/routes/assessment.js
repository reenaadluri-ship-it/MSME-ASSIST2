const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const {
  calculateAssessmentForRecord,
  listAssessments,
  getAssessmentById,
  getAssessmentByMonth
} = require('../controllers/assessmentController');

const router = express.Router();
router.use(requireAuth);

router.post('/:sustainabilityRecordId/calculate', calculateAssessmentForRecord);
router.get('/', listAssessments);
router.get('/:id', getAssessmentById);
router.get('/month/:year/:month', getAssessmentByMonth);

module.exports = router;
