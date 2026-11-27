function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function combineDNumbers(dNumberList) {
  if (!Array.isArray(dNumberList) || dNumberList.length === 0) {
    return { value: 0, uncertainty: 0, status: 'not_provided', message: 'No D-numbers were provided.' };
  }

  const numericItems = dNumberList.map((item) => ({
    value: safeNumber(item.value ?? item.degree),
    mass: safeNumber(item.mass ?? item.confidence)
  }));
  if (numericItems.some((item) => item.value === null || item.mass === null || item.mass < 0 || item.mass > 1)) {
    return { value: 0, uncertainty: 1, status: 'invalid', message: 'D-Number values must be numeric and masses must be between 0 and 1.' };
  }

  const totalMass = numericItems.reduce((result, item) => result + item.mass, 0);
  const combined = totalMass > 0
    ? numericItems.reduce((result, item) => result + item.value * item.mass, 0) / totalMass
    : 0;

  return {
    value: combined,
    uncertainty: Math.max(0, 1 - Math.min(1, totalMass)),
    items: numericItems,
    status: 'ready'
  };
}

function applyDNumberImpact(baseScore, dNumber) {
  const base = safeNumber(baseScore);
  if (base === null) return null;
  const uncertainty = typeof dNumber === 'object' ? safeNumber(dNumber.uncertainty) : 0;
  return Math.min(1, Math.max(0, base * (1 - (uncertainty || 0))));
}

module.exports = {
  combineDNumbers,
  applyDNumberImpact
};
