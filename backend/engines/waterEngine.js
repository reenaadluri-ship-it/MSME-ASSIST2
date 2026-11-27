const { addWarning, asNumber, clamp } = require('../utils/validation');

function calculateWater(record = {}) {
  const water = record.water || {};
  const production = record.production || {};
  const warnings = [];
  const missingData = [];

  const freshwater = asNumber(water.freshwater, 0);
  const recycledWater = asNumber(water.recycledWater, 0);
  const waterConsumption = asNumber(water.waterConsumption, 0);
  const waterDischarge = asNumber(water.waterDischarge, 0);
  const rainwaterHarvesting = asNumber(water.rainwaterHarvesting, 0);

  const negativeFields = [];
  if (freshwater < 0) negativeFields.push('freshwater');
  if (recycledWater < 0) negativeFields.push('recycledWater');
  if (waterConsumption < 0) negativeFields.push('waterConsumption');
  if (waterDischarge < 0) negativeFields.push('waterDischarge');
  if (rainwaterHarvesting < 0) negativeFields.push('rainwaterHarvesting');
  for (const field of negativeFields) {
    const label = field.replace(/([A-Z])/g, ' $1').trim().toLowerCase();
    addWarning(warnings, `water ${label} must not be negative.`);
  }

  const relevantWaterInput = freshwater + recycledWater + rainwaterHarvesting;
  const waterReuse = recycledWater;
  const reuseRate = relevantWaterInput > 0 ? clamp((waterReuse / relevantWaterInput) * 100, 0, 100) : null;
  const freshwaterDependency = relevantWaterInput > 0 ? clamp((freshwater / relevantWaterInput) * 100, 0, 100) : null;

  if (waterDischarge > relevantWaterInput && relevantWaterInput > 0) {
    addWarning(warnings, 'Water discharge exceeds the available input; the record may be logically inconsistent.');
  }

  const productionQuantity = asNumber(production.productionQuantity, 0);
  const waterIntensity = productionQuantity > 0 && Number.isFinite(waterConsumption)
    ? waterConsumption / productionQuantity
    : null;

  if (freshwater === 0 && recycledWater === 0 && rainwaterHarvesting === 0 && waterConsumption > 0) {
    missingData.push('water input values missing');
  }

  const hasInvalidInput = negativeFields.length > 0;

  return {
    consumption: waterConsumption,
    reuse: waterReuse,
    reuseRate,
    freshwaterDependency,
    discharge: waterDischarge,
    waterIntensity,
    unit: 'L',
    status: hasInvalidInput ? 'validation_error' : (missingData.length > 0 ? 'partial' : 'complete'),
    warnings,
    missingData
  };
}

module.exports = { calculateWater };
