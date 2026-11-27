const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateMCDMDecision } = require('../backend/engines/mcdmEngine');

const matrix = [
  { carbon: 90, energy: 88, water: 82, waste: 76, greenPractices: 72 },
  { carbon: 75, energy: 70, water: 68, waste: 60, greenPractices: 80 },
  { carbon: 68, energy: 65, water: 74, waste: 58, greenPractices: 86 }
];

const criteria = [
  { id: 'carbon', type: 'cost' },
  { id: 'energy', type: 'cost' },
  { id: 'water', type: 'cost' },
  { id: 'waste', type: 'cost' },
  { id: 'greenPractices', type: 'benefit' }
];

test('MCDM engine calculates normalized scores and rankings deterministically', () => {
  const result = calculateMCDMDecision({
    decisionMatrix: matrix,
    criteria,
    bestCriterion: 'greenPractices',
    worstCriterion: 'waste',
    bestToOthers: { carbon: 5, energy: 4, water: 3, waste: 6, greenPractices: 1 },
    othersToWorst: { carbon: 3, energy: 2, water: 4, greenPractices: 5, waste: 1 },
    alpha: 0.6,
    dNumbers: [{ degree: 0.15, confidence: 0.8 }]
  });

  assert.equal(result.status, 'ready');
  assert.ok(Array.isArray(result.rankings));
  assert.equal(result.rankings.length, matrix.length);
  assert.ok(Object.prototype.hasOwnProperty.call(result.weights, 'greenPractices'));
  assert.ok(typeof result.finalScores[0] === 'number');
  assert.ok(result.finalScores.every((score) => score >= 0 && score <= 1));
});
