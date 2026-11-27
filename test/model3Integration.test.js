const test = require('node:test');
const assert = require('node:assert/strict');

const { CRITERIA, MCDM_CONFIG } = require('../backend/config/mcdmConfig');
const { normalizeCriterion, normalizeValue } = require('../backend/engines/normalizationEngine');
const { calculateBWM } = require('../backend/engines/bwmEngine');
const { calculateEntropyWeights } = require('../backend/engines/entropyEngine');
const { calculateHybridWeights } = require('../backend/engines/hybridWeightEngine');
const { combineDNumbers, applyDNumberImpact } = require('../backend/engines/dNumberEngine');
const { calculateMCDMDecision } = require('../backend/engines/mcdmEngine');
const { assessmentObservation, periodLabel, calculateMcdmForAssessment, getMcdmById } = require('../backend/controllers/mcdmController');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const McdmAssessment = require('../backend/models/McdmAssessment');

const judgments = MCDM_CONFIG.bwmJudgments;

function matrix() {
  return [
    { carbon: 10, energy: 20, water: 30, waste: 40, greenPractices: 50 },
    { carbon: 20, energy: 30, water: 20, waste: 30, greenPractices: 75 },
    { carbon: 30, energy: 10, water: 10, waste: 20, greenPractices: 90 }
  ];
}

test('normalization handles benefit, cost, zero range, and missing values', () => {
  assert.deepEqual(normalizeCriterion([10, 20, 30], 'benefit').normalized, [0, 0.5, 1]);
  assert.deepEqual(normalizeCriterion([10, 20, 30], 'cost').normalized, [1, 0.5, 0]);
  assert.deepEqual(normalizeCriterion([5, 5], 'benefit').normalized, [1, 1]);
  assert.equal(normalizeValue(null, 'cost', { min: 1, max: 2 }), null);
});

test('BWM validates judgments and produces normalized weights', () => {
  const result = calculateBWM(judgments.bestCriterion, judgments.worstCriterion, judgments.bestToOthers, judgments.othersToWorst);
  assert.notEqual(result.status, 'invalid');
  assert.ok(Math.abs(result.totalWeight - 1) < 1e-9);
  assert.equal(calculateBWM('missing', judgments.worstCriterion, judgments.bestToOthers, judgments.othersToWorst).status, 'invalid');
});

test('entropy and hybrid weights remain finite for ordinary and identical data', () => {
  const result = calculateEntropyWeights(matrix(), CRITERIA);
  assert.equal(result.status, 'ready');
  assert.ok(Object.values(result.weights).every((weight) => Number.isFinite(weight)));
  const identical = calculateEntropyWeights([{ carbon: 1, energy: 1, water: 1, waste: 1, greenPractices: 1 }, { carbon: 1, energy: 1, water: 1, waste: 1, greenPractices: 1 }], CRITERIA);
  assert.equal(identical.status, 'ready');
  const hybrid = calculateHybridWeights(judgments.bestToOthers, result.weights, 0.5);
  assert.equal(hybrid.status, 'ready');
  assert.ok(Math.abs(Object.values(hybrid.weights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9);
});

test('D-Numbers expose uncertainty and affect the score', () => {
  const result = combineDNumbers([{ value: 0.4, mass: 0.75 }]);
  assert.equal(result.status, 'ready');
  assert.equal(result.uncertainty, 0.25);
  assert.ok(Math.abs(applyDNumberImpact(0.8, result) - 0.6) < 1e-9);
});

test('MCDM calculates actual matrix scores and dynamic insights', () => {
  const result = calculateMCDMDecision({ decisionMatrix: matrix(), criteria: CRITERIA, ...judgments, dNumbers: [{ value: 0.2, mass: 0.9 }] });
  assert.equal(result.status, 'ready');
  assert.equal(result.finalScores.length, 3);
  assert.ok(result.insights[0].criterionPerformance.length === CRITERIA.length);
  assert.ok(Array.isArray(result.insights[0].strengths));
  assert.ok(Array.isArray(result.insights[0].weaknesses));
  assert.ok(Array.isArray(result.insights[0].priorityDetails));
  assert.ok(result.finalScores.every((score) => Number.isFinite(score) && score >= 0 && score <= 1));
});

test('MCDM reports insufficient history and missing metrics without fabrication', () => {
  // Single period now succeeds with singlePeriod mode (BWM weights only)
  const singleResult = calculateMCDMDecision({ decisionMatrix: [matrix()[0]], criteria: CRITERIA, ...judgments });
  assert.equal(singleResult.status, 'ready');
  assert.equal(singleResult.singlePeriod, true);
  assert.ok(Array.isArray(singleResult.warnings) && singleResult.warnings.length > 0);
  // Empty matrix still fails
  assert.equal(calculateMCDMDecision({ decisionMatrix: [], criteria: CRITERIA, ...judgments }).status, 'INSUFFICIENT_HISTORICAL_DATA');
  // Missing metrics still fails
  const missing = calculateMCDMDecision({ decisionMatrix: [{ ...matrix()[0], carbon: null }, matrix()[1]], criteria: CRITERIA, ...judgments });
  assert.equal(missing.status, 'INSUFFICIENT_DATA');
  assert.ok(!missing.finalScores);
});

test('Model 2 observations retain source metrics and reporting periods', () => {
  const assessment = {
    _id: 'assessment-id',
    reportingMonth: 9,
    reportingYear: 2026,
    carbon: { carbonIntensity: 1 },
    energy: { energyIntensity: 2 },
    water: { waterIntensity: 3 },
    waste: { wasteIntensity: 4 },
    greenPractices: { categoryScore: 5 }
  };
  assert.deepEqual(assessmentObservation(assessment), { carbon: 1, energy: 2, water: 3, waste: 4, greenPractices: 5 });
  assert.equal(periodLabel(assessment), '2026-09');
});

test('Model 3 API succeeds with a single assessment (single-period mode)', () => {
  // Test the engine directly — single period should work and carry singlePeriod flag
  const singleMatrix = [{
    carbon: 3.5, energy: 12, water: 25, waste: 0.6, greenPractices: 50
  }];
  const result = calculateMCDMDecision({
    decisionMatrix: singleMatrix,
    criteria: CRITERIA,
    ...MCDM_CONFIG.bwmJudgments
  });

  assert.equal(result.status, 'ready', `Expected ready but got ${result.status}`);
  assert.equal(result.singlePeriod, true);
  assert.equal(result.finalScores.length, 1);
  assert.ok(Number.isFinite(result.finalScores[0]), 'finalScore must be a number');
  assert.ok(result.weights, 'weights must exist');
  assert.ok(Array.isArray(result.warnings) && result.warnings.length > 0, 'should carry a warning for new businesses');
  assert.equal(result.entropy.status, 'skipped', 'entropy must be skipped for single period');
  // Insights must still provide priority areas based on BWM weights
  assert.ok(result.insights[0].priorityAreas.length > 0, 'must provide priority areas from day one');
});

test('Model 3 access queries are business-scoped and persistence fields exist', async () => {
  const originalFindOne = McdmAssessment.findOne;
  let query = null;
  McdmAssessment.findOne = (filter) => { query = filter; return { lean: async () => null }; };
  const response = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await getMcdmById({ params: { id: 'mcdm-id' }, businessId: 'business-a' }, response, (error) => { throw error; });
  } finally {
    McdmAssessment.findOne = originalFindOne;
  }
  assert.deepEqual(query, { _id: 'mcdm-id', businessId: 'business-a' });
  assert.equal(response.statusCode, 404);
  assert.ok(McdmAssessment.schema.path('decisionMatrix'));
  assert.ok(McdmAssessment.schema.path('bwm'));
  assert.ok(McdmAssessment.schema.path('entropy'));
  assert.ok(McdmAssessment.schema.path('dNumbers'));
});