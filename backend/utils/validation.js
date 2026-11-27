function isValidNumber(value) {
  return Number.isFinite(Number(value)) && Number(value) >= 0;
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(value, min), max);
}

function asNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function addWarning(warnings, message) {
  if (!warnings.includes(message)) warnings.push(message);
}

module.exports = {
  isValidNumber,
  clamp,
  asNumber,
  addWarning
};
