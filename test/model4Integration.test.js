const test = require('node:test');
const assert = require('node:assert/strict');

const RecommendationResult = require('../backend/models/RecommendationResult');
const McdmAssessment = require('../backend/models/McdmAssessment');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const { generateForMcdm, getRecommendationById } = require('../backend/controllers/recommendationController');

function response() {
  return { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

test('recommendation API validates missing MCDM input with JSON', async () => {
  const res = response();
  await generateForMcdm({ body: {}, businessId: 'business-a' }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error.code, 'MCDM_ID_REQUIRED');
});

test('recommendation API preserves business and monthly isolation through queries', async () => {
  const originals = {
    mcdm: McdmAssessment.findOne,
    result: RecommendationResult.findOne,
    assessment: SustainabilityAssessment.findOne,
    record: SustainabilityRecord.findOne
  };
  const queries = [];
  McdmAssessment.findOne = (query) => { queries.push(query); return { lean: async () => null }; };
  const res = response();
  try {
    await generateForMcdm({ body: { mcdmAssessmentId: 'mcdm-a' }, businessId: 'business-a' }, res, (error) => { throw error; });
  } finally {
    McdmAssessment.findOne = originals.mcdm;
    RecommendationResult.findOne = originals.result;
    SustainabilityAssessment.findOne = originals.assessment;
    SustainabilityRecord.findOne = originals.record;
  }
  assert.equal(res.statusCode, 404);
  assert.deepEqual(queries[0], { _id: 'mcdm-a', businessId: 'business-a' });
});

test('recommendation retrieval is business-scoped and persistence schema contains trace metadata', async () => {
  const original = RecommendationResult.findOne;
  let query;
  RecommendationResult.findOne = (filter) => { query = filter; return { lean: async () => null }; };
  const res = response();
  try {
    await getRecommendationById({ params: { id: 'recommendation-a' }, businessId: 'business-a' }, res, (error) => { throw error; });
  } finally {
    RecommendationResult.findOne = original;
  }
  assert.deepEqual(query, { _id: 'recommendation-a', businessId: 'business-a' });
  assert.equal(res.statusCode, 404);
  assert.ok(RecommendationResult.schema.path('recommendations').schema.path('priorityReason'));
});