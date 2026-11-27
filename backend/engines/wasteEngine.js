const { addWarning, asNumber, clamp } = require('../utils/validation');

function calculateWaste(record = {}) {
  const waste = record.waste || {};
  const production = record.production || {};
  const warnings = [];

  const totalWaste = asNumber(waste.totalWaste, 0);
  const recycled = asNumber(waste.recycled, 0);
  const reused = asNumber(waste.reused, 0);
  const composted = asNumber(waste.composted, 0);
  const landfilled = asNumber(waste.landfilled, 0);
  const incinerated = asNumber(waste.incinerated, 0);
  const hazardousWaste = asNumber(waste.hazardousWaste, 0);
  const nonHazardousWaste = asNumber(waste.nonHazardousWaste, 0);

  if ([totalWaste, recycled, reused, composted, landfilled, incinerated, hazardousWaste, nonHazardousWaste].some((value) => value < 0)) {
    addWarning(warnings, 'Waste values must be zero or greater.');
  }

  const recyclingRate = totalWaste > 0 ? clamp((recycled / totalWaste) * 100, 0, 100) : null;
  const reuseRate = totalWaste > 0 ? clamp((reused / totalWaste) * 100, 0, 100) : null;
  const divertedWaste = recycled + reused + composted;
  const diversionRate = totalWaste > 0 ? clamp((divertedWaste / totalWaste) * 100, 0, 100) : null;
  const productionQuantity = asNumber(production.productionQuantity, 0);
  const wasteIntensity = productionQuantity > 0 && Number.isFinite(totalWaste)
    ? totalWaste / productionQuantity
    : null;

  const totalTreatment = recycled + reused + composted + landfilled + incinerated;
  if (totalWaste > 0 && totalTreatment > totalWaste) {
    addWarning(warnings, 'Waste treatment categories exceed total waste; this may indicate overlapping categories or a data issue.');
  }

  return {
    total: totalWaste,
    recycled,
    recyclingRate,
    reused,
    reuseRate,
    divertedWaste,
    diversionRate,
    wasteIntensity,
    unit: 'kg',
    status: warnings.length > 0 ? 'warning' : 'complete',
    warnings
  };
}

module.exports = { calculateWaste };
