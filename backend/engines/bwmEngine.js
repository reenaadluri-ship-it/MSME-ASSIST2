const { CRITERIA } = require('../config/mcdmConfig');

function validateBWMJudgments(bestToOthers, othersToWorst, bestCriterion, worstCriterion, criteria = CRITERIA) {
  const keys = criteria.map((criterion) => criterion.id);
  if (!keys.includes(bestCriterion) || !keys.includes(worstCriterion)) {
    return { valid: false, message: 'Best and worst criteria must match the configured MCDM criteria.' };
  }
  if (bestCriterion === worstCriterion) {
    return { valid: false, message: 'Best and worst criteria cannot be the same.' };
  }
  for (const key of keys) {
    if (key === bestCriterion) continue;
    const value = bestToOthers[key];
    if (!Number.isFinite(Number(value)) || Number(value) < 1 || Number(value) > 9) {
      return { valid: false, message: `Best-to-others comparison for ${key} must be between 1 and 9.` };
    }
  }
  for (const key of keys) {
    if (key === worstCriterion) continue;
    const value = othersToWorst[key];
    if (!Number.isFinite(Number(value)) || Number(value) < 1 || Number(value) > 9) {
      return { valid: false, message: `Others-to-worst comparison for ${key} must be between 1 and 9.` };
    }
  }
  return { valid: true };
}

function calculateBWM(bestCriterion, worstCriterion, bestToOthers, othersToWorst, criteria = CRITERIA) {
  const validation = validateBWMJudgments(bestToOthers, othersToWorst, bestCriterion, worstCriterion, criteria);
  if (!validation.valid) {
    return { status: 'invalid', message: validation.message };
  }

  const criterionIds = criteria.map((criterion) => criterion.id);
  const weights = {};
  let xi = 0;

  for (const criterion of criterionIds) {
    weights[criterion] = 0;
  }

  const bestWeight = 1 / (1 + criterionIds.filter((criterion) => criterion !== bestCriterion).reduce((sum, criterion) => sum + Number(bestToOthers[criterion]), 0));
  const worstWeight = 1 / (1 + criterionIds.filter((criterion) => criterion !== worstCriterion).reduce((sum, criterion) => sum + Number(othersToWorst[criterion]), 0));

  for (const criterion of criterionIds) {
    if (criterion === bestCriterion) {
      weights[criterion] = bestWeight;
    } else if (criterion === worstCriterion) {
      weights[criterion] = worstWeight;
    } else {
      weights[criterion] = (bestWeight / Number(bestToOthers[criterion])) * (Number(othersToWorst[criterion]) / worstWeight);
    }
  }

  const total = Object.values(weights).reduce((sum, value) => sum + value, 0) || 1;
  for (const criterion of criterionIds) {
    weights[criterion] = weights[criterion] / total;
  }

  const deviations = [];
  for (const criterion of criteria) {
    if (criterion !== bestCriterion) {
      deviations.push(Math.abs((weights[bestCriterion] / weights[criterion]) - bestToOthers[criterion]));
    }
    if (criterion !== worstCriterion) {
      deviations.push(Math.abs((weights[criterion] / weights[worstCriterion]) - othersToWorst[criterion]));
    }
  }
  xi = deviations.length ? Math.max(...deviations) : 0;

  const consistencyRatio = xi / (Number(criterionIds.length) + 1);

  return {
    bestCriterion,
    worstCriterion,
    weights,
    xi,
    consistencyRatio,
    status: consistencyRatio <= 0.1 ? 'acceptable' : 'needs_review',
    bestToOthers,
    othersToWorst,
    totalWeight: Object.values(weights).reduce((sum, value) => sum + value, 0)
  };
}

module.exports = {
  calculateBWM,
  validateBWMJudgments
};
