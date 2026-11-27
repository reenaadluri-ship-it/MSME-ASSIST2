const { normalizeCriterion } = require('./normalizationEngine');

function safeLog(value) {
  return value > 0 ? Math.log(value) : 0;
}

function calculateEntropyWeights(matrix, criteria = Object.keys(matrix?.[0] || {}).map((id) => ({ id, type: 'benefit' }))) {
  if (!Array.isArray(matrix) || matrix.length < 2 || matrix[0] === undefined) {
    return { status: 'insufficient_data', message: 'Entropy weighting requires at least two observations.' };
  }

  const m = matrix.length;
  const k = 1 / Math.log(m || 1);

  const probabilities = {};
  const entropyValues = {};
  const diversification = {};
  const weights = {};

  for (const criterion of criteria) {
    const values = matrix.map((row) => row[criterion.id]);
    const normalized = normalizeCriterion(values, criterion.type);
    if (normalized.status !== 'ready' || normalized.normalized.some((value) => value === null)) {
      return { status: 'insufficient_data', message: `Entropy weighting requires complete numeric data for ${criterion.id}.`, missingCriterion: criterion.id };
    }
    const sum = normalized.normalized.reduce((total, value) => total + value, 0);
    const safeSum = sum > 0 ? sum : normalized.normalized.length;
    const normalizedValues = sum > 0 ? normalized.normalized : normalized.normalized.map(() => 1);

    const pValues = normalizedValues.map((value) => value / safeSum);
    probabilities[criterion.id] = pValues;

    const entropy = -k * pValues.reduce((total, p) => {
      if (p <= 0) return total;
      return total + p * safeLog(p);
    }, 0);

    entropyValues[criterion.id] = Number.isFinite(entropy) ? entropy : 1;
    diversification[criterion.id] = Math.max(0, 1 - entropyValues[criterion.id]);
  }

  const divergenceTotal = Object.values(diversification).reduce((sum, value) => sum + value, 0) || 1;
  const equalWeight = 1 / criteria.length;
  for (const criterion of criteria) {
    weights[criterion.id] = Object.values(diversification).every((value) => value === 0)
      ? equalWeight
      : (diversification[criterion.id] || 0) / divergenceTotal;
  }

  return {
    entropy: entropyValues,
    diversification,
    weights,
    probabilities,
    status: Object.values(weights).every((weight) => Number.isFinite(weight) && weight >= 0) ? 'ready' : 'insufficient_data'
  };
}

module.exports = {
  calculateEntropyWeights
};
