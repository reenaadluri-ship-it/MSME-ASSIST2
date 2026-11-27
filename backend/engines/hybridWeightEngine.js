function calculateHybridWeights(bwmWeights, entropyWeights, alpha) {
  const criteria = Object.keys(bwmWeights || {});
  const normalized = {};
  const alphaValue = Number(alpha);

  if (!Number.isFinite(alphaValue) || alphaValue < 0 || alphaValue > 1) {
    return { status: 'invalid', message: 'Alpha must be between 0 and 1.' };
  }

  const total = criteria.reduce((sum, criterion) => {
    const hybrid = alphaValue * Number(bwmWeights[criterion] || 0) + (1 - alphaValue) * Number(entropyWeights[criterion] || 0);
    normalized[criterion] = hybrid;
    return sum + hybrid;
  }, 0);

  if (total <= 0) {
    return { status: 'insufficient_data', message: 'Hybrid weight sum is zero; insufficient data for combination.' };
  }

  for (const criterion of criteria) {
    normalized[criterion] = normalized[criterion] / total;
  }

  return {
    alpha: alphaValue,
    weights: normalized,
    status: 'ready'
  };
}

module.exports = { calculateHybridWeights };
