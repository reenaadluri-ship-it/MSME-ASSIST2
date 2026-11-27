const test = require('node:test');
const assert = require('node:assert/strict');

const { generateRecommendations } = require('../backend/engines/recommendationEngine');

function assessment(overrides = {}) {
  return {
    status: 'complete',
    carbon: { carbonIntensity: 1 },
    energy: { energyIntensity: 8, renewablePercentage: 30 },
    water: { waterIntensity: 30, reuseRate: 30 },
    waste: { recyclingRate: 60, diversionRate: 70 },
    greenPractices: { practiceResults: {
      environmentalMonitoring: { value: 1, status: 'implemented' },
      greenCertification: { value: 1, status: 'implemented' }
    } },
    ...overrides
  };
}

function mcdm(weights = {}) {
  return { status: 'ready', finalScore: 70, weights, priorityAreas: [] };
}

function richMcdm(overrides = {}) {
  return {
    ...mcdm({ energy: 0.2, carbon: 0.2, water: 0.2, waste: 0.3, greenPractices: 0.1 }),
    criterionPerformance: [
      { criterion: 'waste', sourceMetric: 'waste.wasteIntensity', normalizedValue: 0.1, weight: 0.3 },
      { criterion: 'energy', sourceMetric: 'energy.energyIntensity', normalizedValue: 0.7, weight: 0.2 }
    ],
    priorityDetails: [{ criterion: 'waste', priorityScore: 0.27, reason: 'Waste has the largest weighted performance gap.' }],
    ...overrides
  };
}

test('recommendation engine flags high energy intensity and uses MCDM weight', () => {
  const result = generateRecommendations({
    assessment: assessment({ energy: { energyIntensity: 15, renewablePercentage: 30 } }),
    mcdm: mcdm({ energy: 0.8 })
  });
  assert.equal(result.status, 'ready');
  assert.equal(result.recommendations[0].ruleId, 'ENERGY_HIGH_INTENSITY');
  assert.equal(result.recommendations[0].triggeredBy.mcdmPriorityWeight, 0.8);
  assert.equal(result.recommendations[0].priority, 'High');
});

test('recommendation engine flags low renewable energy and recycling', () => {
  const result = generateRecommendations({
    assessment: assessment({
      energy: { energyIntensity: 8, renewablePercentage: 5 },
      waste: { recyclingRate: 10, diversionRate: 70 }
    }),
    mcdm: mcdm({ energy: 0.4, waste: 0.3 })
  });
  assert.ok(result.recommendations.some((item) => item.ruleId === 'RENEWABLE_ENERGY_LOW'));
  assert.ok(result.recommendations.some((item) => item.ruleId === 'WASTE_LOW_RECYCLING'));
});

test('recommendation engine does not treat missing intensity as zero', () => {
  const result = generateRecommendations({
    assessment: assessment({ energy: { energyIntensity: null, renewablePercentage: 30 }, water: { waterIntensity: null, reuseRate: 30 } }),
    mcdm: mcdm()
  });
  assert.equal(result.recommendations.some((item) => item.ruleId === 'ENERGY_HIGH_INTENSITY'), false);
  assert.equal(result.recommendations.some((item) => item.ruleId === 'WATER_HIGH_INTENSITY'), false);
});

test('recommendation engine remains quiet for good performance', () => {
  const result = generateRecommendations({ assessment: assessment(), mcdm: mcdm() });
  assert.deepEqual(result.recommendations, []);
});

test('recommendation engine evaluates carbon, water, reuse, recycling, diversion, and green gaps', () => {
  const result = generateRecommendations({
    assessment: assessment({
      carbon: { carbonIntensity: 3 },
      water: { waterIntensity: 60, reuseRate: 10 },
      waste: { recyclingRate: 10, diversionRate: 20 },
      greenPractices: { practiceResults: { environmentalMonitoring: { value: 0 }, greenCertification: { value: 0 } } }
    }),
    mcdm: richMcdm()
  });
  const ids = result.recommendations.map((item) => item.ruleId);
  assert.ok(ids.includes('CARBON_HIGH_INTENSITY'));
  assert.ok(ids.includes('WATER_HIGH_INTENSITY'));
  assert.ok(ids.includes('WATER_LOW_REUSE'));
  assert.ok(ids.includes('WASTE_LOW_RECYCLING'));
  assert.ok(ids.includes('WASTE_LOW_DIVERSION'));
  const greenResult = generateRecommendations({
    assessment: assessment({
      carbon: { carbonIntensity: 1 },
      water: { waterIntensity: 30, reuseRate: 30 },
      waste: { recyclingRate: 60, diversionRate: 70 },
      greenPractices: { practiceResults: { environmentalMonitoring: { value: 0 }, greenCertification: { value: 0 } } }
    }),
    mcdm: mcdm({ greenPractices: 0.2 })
  });
  assert.ok(greenResult.recommendations.some((item) => item.ruleId === 'GREEN_MONITORING_ABSENT'));
  assert.ok(greenResult.recommendations.some((item) => item.ruleId === 'GREEN_CERTIFICATION_ABSENT'));
});

test('Model 3 priority evidence increases recommendation priority and is traceable', () => {
  const result = generateRecommendations({
    assessment: assessment({ waste: { recyclingRate: 10, diversionRate: 70, wasteIntensity: 12, reportingMonth: 9, reportingYear: 2026 } }),
    mcdm: richMcdm()
  });
  const item = result.recommendations.find((recommendation) => recommendation.ruleId === 'WASTE_LOW_RECYCLING');
  assert.ok(item);
  assert.equal(item.triggeredBy.mcdmPriority, true);
  assert.equal(item.triggeredBy.mcdmPriorityScore, 0.27);
  assert.equal(item.triggeredBy.source.model2, 'assessment.waste.recyclingRate');
  assert.equal(item.triggeredBy.source.model3, 'waste.wasteIntensity');
  assert.match(item.priorityReason, /weighted performance gap/);
});

test('missing and invalid metrics are skipped without fabricated recommendations', () => {
  const missing = generateRecommendations({ assessment: assessment({ energy: { energyIntensity: null, renewablePercentage: null } }), mcdm: mcdm() });
  assert.equal(missing.recommendations.some((item) => item.category === 'Energy'), false);
  const invalid = generateRecommendations({ assessment: assessment({ status: 'validation_error' }), mcdm: mcdm() });
  assert.equal(invalid.status, 'invalid');
});

test('duplicate recommendation families are emitted once and retain the period', () => {
  const result = generateRecommendations({
    assessment: assessment({ reportingMonth: 9, reportingYear: 2026, waste: { recyclingRate: 10, diversionRate: 20 } }),
    mcdm: richMcdm(),
    record: { reportingMonth: 9, reportingYear: 2026 }
  });
  const wasteRecommendations = result.recommendations.filter((item) => item.category === 'Waste');
  assert.equal(new Set(wasteRecommendations.map((item) => item.ruleId)).size, wasteRecommendations.length);
  assert.equal(result.reportingMonth, 9);
  assert.equal(result.reportingYear, 2026);
  assert.ok(wasteRecommendations.every((item) => item.triggeredBy.reportingMonth === 9));
});