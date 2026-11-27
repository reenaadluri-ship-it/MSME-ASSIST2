function safeNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeCriterion(values, type, { minValue = 0, maxValue = 0 } = {}) {
  if (!Array.isArray(values) || values.length === 0) {
    return { values: [], minValue: 0, maxValue: 0, normalized: [], status: 'insufficient_data', message: 'No reference data available for normalization.' };
  }

  const numericValues = values.map(safeNumber);
  const validValues = numericValues.filter((value) => value !== null);
  if (!validValues.length) {
    return { values: numericValues, minValue: null, maxValue: null, normalized: numericValues.map(() => null), status: 'insufficient_data', message: 'No numeric values available for normalization.' };
  }

  const min = Math.min(...validValues);
  const max = Math.max(...validValues);
  const range = max - min;

  const normalized = numericValues.map((value) => {
    if (value === null) return null;
    if (range === 0) return 1;
    if (type === 'benefit') return (value - min) / range;
    if (type === 'cost') return (max - value) / range;
    return null;
  });

  return {
    values: numericValues,
    minValue: min,
    maxValue: max,
    normalized,
    status: 'ready'
  };
}

function normalizeDecisionMatrix(matrix, criteria) {
  return matrix.map((row, rowIndex) => {
    const normalizedRow = {};
    for (const criterion of criteria) {
      const values = matrix.map((entry) => entry[criterion.id]);
      const info = normalizeCriterion(values, criterion.type);
      normalizedRow[criterion.id] = info.normalized[rowIndex];
    }
    return normalizedRow;
  });
}

function normalizeValue(value, type, reference = { min: 0, max: 0 }) {
  const number = safeNumber(value);
  if (number === null || reference.min === null || reference.max === null) return null;
  if (reference.max === reference.min) return 1;
  if (type === 'benefit') return (number - reference.min) / (reference.max - reference.min);
  if (type === 'cost') return (reference.max - number) / (reference.max - reference.min);
  return null;
}

module.exports = {
  normalizeCriterion,
  normalizeDecisionMatrix,
  normalizeValue
};
