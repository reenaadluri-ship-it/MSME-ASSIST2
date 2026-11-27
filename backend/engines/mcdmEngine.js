const { CRITERIA, MCDM_CONFIG } = require('../config/mcdmConfig');
const { calculateBWM } = require('./bwmEngine');
const { calculateEntropyWeights } = require('./entropyEngine');
const { calculateHybridWeights } = require('./hybridWeightEngine');
const { normalizeCriterion } = require('./normalizationEngine');
const { combineDNumbers, applyDNumberImpact } = require('./dNumberEngine');

function buildDecisionMatrix(matrix, criteriaList = CRITERIA) {
  return (Array.isArray(matrix) ? matrix : []).map((row) => {
    const point = {};
    for (const criterion of criteriaList) {
      if (row?.[criterion.id] === null || row?.[criterion.id] === undefined || row?.[criterion.id] === '') {
        point[criterion.id] = null;
        continue;
      }
      const value = Number(row?.[criterion.id]);
      point[criterion.id] = Number.isFinite(value) ? value : null;
    }
    return point;
  });
}

function buildInsights(criteria, row, normalizedRow, weights) {
  const criterionPerformance = criteria.map((criterion) => ({
    criterion: criterion.id,
    name: criterion.name,
    sourceMetric: criterion.sourceMetric || criterion.id,
    type: criterion.type,
    unit: criterion.unit || null,
    currentValue: row[criterion.id],
    normalizedValue: normalizedRow[criterion.id],
    weight: Number((weights[criterion.id] || 0).toFixed(6)),
    priorityScore: normalizedRow[criterion.id] === null ? null : Number(((weights[criterion.id] || 0) * (1 - normalizedRow[criterion.id])).toFixed(6))
  }));
  const strengths = criterionPerformance.filter((item) => item.normalizedValue >= MCDM_CONFIG.scoreThresholds.strong).map((item) => `${item.name} is a relative strength at ${Number(item.normalizedValue.toFixed(3))} normalized performance.`);
  const weaknesses = criterionPerformance.filter((item) => item.normalizedValue <= MCDM_CONFIG.scoreThresholds.moderate).map((item) => `${item.name} is a relative weakness at ${Number(item.normalizedValue.toFixed(3))} normalized performance.`);
  const priorityDetails = criterionPerformance.filter((item) => item.priorityScore !== null && item.normalizedValue < MCDM_CONFIG.scoreThresholds.strong).sort((left, right) => right.priorityScore - left.priorityScore).slice(0, 3).map((item) => ({
    criterion: item.criterion,
    name: item.name,
    currentValue: item.currentValue,
    normalizedValue: item.normalizedValue,
    weight: item.weight,
    reason: `Priority score is ${item.priorityScore}, calculated as weight * (1 - normalized performance).`
  }));
  return { criterionPerformance, strengths, weaknesses, priorityDetails, priorityAreas: priorityDetails.map((item) => item.name) };
}

/**
 * Single-period insight builder.
 *
 * With only one period, all normalized values = 1 (range = 0).
 * Strengths/weaknesses cannot be derived from cross-period comparison.
 * Instead we derive priorities from the BWM criterion weights alone —
 * the highest-weight criterion is the most important area to focus on.
 * This gives a new business immediate, actionable direction from day one.
 */
function buildSinglePeriodInsights(criteria, row, weights) {
  const criterionPerformance = criteria.map((criterion) => ({
    criterion: criterion.id,
    name: criterion.name,
    sourceMetric: criterion.sourceMetric || criterion.id,
    type: criterion.type,
    unit: criterion.unit || null,
    currentValue: row[criterion.id],
    normalizedValue: 1,  // single period — baseline is 1
    weight: Number((weights[criterion.id] || 0).toFixed(6)),
    priorityScore: null  // no cross-period gap to compute
  }));

  // Sort by weight descending — highest-weight criterion = top focus area
  const byWeight = [...criterionPerformance].sort((a, b) => b.weight - a.weight);

  const priorityDetails = byWeight.slice(0, 3).map((item) => ({
    criterion: item.criterion,
    name: item.name,
    currentValue: item.currentValue,
    normalizedValue: item.normalizedValue,
    weight: item.weight,
    reason: `This criterion has the highest expert weight (${item.weight.toFixed(4)}) in the BWM model, making it the most important focus area for your first reporting period.`
  }));

  return {
    criterionPerformance,
    strengths: [],   // no cross-period baseline available yet
    weaknesses: [],
    priorityDetails,
    priorityAreas: priorityDetails.map((item) => item.name)
  };
}

/**
 * calculateMCDMDecision
 *
 * Single-period mode (new businesses):
 *   When only 1 assessment exists, entropy cannot be computed (needs variation).
 *   We fall back to BWM-only weights with normalization treating the single
 *   row as its own baseline (all normalized values = 1, range = 0 → score = 1).
 *   The result is flagged as `singlePeriod: true` so the UI can explain it.
 *
 * Multi-period mode (≥ 2 assessments):
 *   Full hybrid BWM + Entropy pipeline runs as before.
 */
function calculateMCDMDecision({ decisionMatrix, criteria = CRITERIA, bestCriterion, worstCriterion, bestToOthers, othersToWorst, alpha = MCDM_CONFIG.hybridAlpha, dNumbers = [] } = {}) {
  if (!Array.isArray(decisionMatrix) || decisionMatrix.length === 0) {
    return { status: 'INSUFFICIENT_HISTORICAL_DATA', code: 'INSUFFICIENT_HISTORICAL_DATA', message: 'At least one Model 2 assessment is required for decision support.' };
  }

  const singlePeriod = decisionMatrix.length === 1;

  const preparedCriteria = Array.isArray(criteria) && criteria.length ? criteria : CRITERIA;
  const matrix = buildDecisionMatrix(decisionMatrix, preparedCriteria);
  const missingCriteria = preparedCriteria.filter((criterion) => matrix.some((row) => row[criterion.id] === null)).map((criterion) => criterion.id);
  if (missingCriteria.length) return { status: 'INSUFFICIENT_DATA', code: 'MISSING_MODEL2_METRICS', message: `Missing numeric Model 2 metrics for: ${missingCriteria.join(', ')}.`, missingCriteria };

  // Normalize — when range = 0 (single period or identical values), normalizeCriterion returns 1
  const normalizedDecisionMatrix = matrix.map(() => ({}));
  const referenceRange = {};
  for (const criterion of preparedCriteria) {
    const normalized = normalizeCriterion(matrix.map((row) => row[criterion.id]), criterion.type);
    if (normalized.status !== 'ready' || normalized.normalized.some((value) => value === null || !Number.isFinite(value))) {
      return { status: 'INSUFFICIENT_DATA', code: 'NORMALIZATION_FAILED', message: `Unable to normalize ${criterion.name}.` };
    }
    referenceRange[criterion.id] = { min: normalized.minValue, max: normalized.maxValue };
    normalized.normalized.forEach((value, rowIndex) => { normalizedDecisionMatrix[rowIndex][criterion.id] = value; });
  }

  // BWM weights (always computed — uses expert judgments only, no data needed)
  const configuredJudgments = MCDM_CONFIG.bwmJudgments;
  const bwmResult = calculateBWM(
    bestCriterion  || configuredJudgments.bestCriterion,
    worstCriterion || configuredJudgments.worstCriterion,
    bestToOthers   || configuredJudgments.bestToOthers,
    othersToWorst  || configuredJudgments.othersToWorst,
    preparedCriteria
  );
  if (bwmResult.status === 'invalid') return { status: 'INVALID_INPUT', code: 'INVALID_BWM_INPUT', message: bwmResult.message };

  // Entropy weights — require ≥ 2 periods with variation; skip for single period
  let entropyResult;
  let hybridResult;

  if (singlePeriod) {
    // Single-period: use BWM weights directly (alpha effectively = 1)
    entropyResult = { status: 'skipped', message: 'Entropy weighting skipped — only one period available. BWM weights are used directly.', weights: Object.fromEntries(preparedCriteria.map((c) => [c.id, bwmResult.weights[c.id]])) };
    hybridResult  = { status: 'ready', alpha: 1, weights: { ...bwmResult.weights } };
  } else {
    entropyResult = calculateEntropyWeights(matrix, preparedCriteria);
    if (entropyResult.status !== 'ready') return { status: 'INSUFFICIENT_DATA', code: 'ENTROPY_FAILED', message: entropyResult.message };
    hybridResult = calculateHybridWeights(bwmResult.weights, entropyResult.weights, alpha);
    if (hybridResult.status !== 'ready') return { status: 'INVALID_INPUT', code: 'INVALID_HYBRID_WEIGHTS', message: hybridResult.message };
  }

  const dNumberResult = combineDNumbers(dNumbers);
  if (dNumberResult.status === 'invalid') return { status: 'INVALID_INPUT', code: 'INVALID_D_NUMBER', message: dNumberResult.message };

  const finalScores = normalizedDecisionMatrix.map((row) => {
    const rawScore = preparedCriteria.reduce((sum, criterion) => sum + hybridResult.weights[criterion.id] * row[criterion.id], 0);
    return Number(applyDNumberImpact(rawScore, dNumberResult).toFixed(6));
  });

  const rankings = finalScores
    .map((score, index) => ({ index, score, alternative: `alternative_${index + 1}` }))
    .sort((left, right) => right.score - left.score)
    .map((entry, position) => ({ rank: position + 1, position, alternative: entry.alternative, score: entry.score, originalIndex: entry.index }));

  // For single-period: build insights from BWM weight priorities
  // For multi-period: build insights from cross-period normalized comparison
  const insights = matrix.map((row, index) => {
    if (singlePeriod) {
      return buildSinglePeriodInsights(preparedCriteria, row, hybridResult.weights);
    }
    return buildInsights(preparedCriteria, row, normalizedDecisionMatrix[index], hybridResult.weights);
  });

  const warnings = singlePeriod
    ? ['Single-period baseline: decision support uses BWM weights only. Add more reporting periods to enable entropy-based weighting and meaningful cross-period ranking.']
    : [];

  return {
    status: 'ready',
    singlePeriod,
    criteria: preparedCriteria,
    decisionMatrix: matrix,
    normalizedDecisionMatrix,
    referenceRange,
    bwm: bwmResult,
    entropy: entropyResult,
    hybrid: hybridResult,
    weights: hybridResult.weights,
    dNumbers: dNumberResult,
    finalScores,
    rankings,
    bestAlternative: rankings[0]?.alternative || null,
    priorityIndices: rankings.map((entry) => ({ alternative: entry.alternative, priorityIndex: entry.score })),
    insights,
    method: MCDM_CONFIG,
    warnings
  };
}

module.exports = { calculateMCDMDecision, buildDecisionMatrix, buildInsights, buildSinglePeriodInsights };
