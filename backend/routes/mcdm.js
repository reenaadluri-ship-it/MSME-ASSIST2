const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { calculateMcdmForAssessment, listMcdmAssessments, getMcdmById, getMcdmByMonth } = require('../controllers/mcdmController');

const router = express.Router();
router.use(requireAuth);

router.post('/assessment/:assessmentId/calculate', calculateMcdmForAssessment);
router.get('/', listMcdmAssessments);
router.get('/:id', getMcdmById);
router.get('/month/:year/:month', getMcdmByMonth);

module.exports = router;
