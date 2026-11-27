const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const {
  generateForMcdm,
  listRecommendations,
  getRecommendationById,
  getRecommendationByMonth
} = require('../controllers/recommendationController');

const router = express.Router();
router.use(requireAuth);

router.post('/generate', generateForMcdm);
router.get('/', listRecommendations);
router.get('/month/:year/:month', getRecommendationByMonth);
router.get('/:id', getRecommendationById);

module.exports = router;
