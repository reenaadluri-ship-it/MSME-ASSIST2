const { ENERGY_CONVERSION_FACTORS } = require('../config/emissionFactors');
const { addWarning, asNumber, clamp } = require('../utils/validation');

function calculateEnergy(record = {}) {
  const energy = record.energy || {};
  const production = record.production || {};
  const warnings = [];
  const missingData = [];

  const fuelInputs = [
    ['diesel', 'diesel'],
    ['petrol', 'petrol'],
    ['lpg', 'lpg'],
    ['naturalGas', 'naturalGas'],
    ['electricityConsumption', 'electricity']
  ];

  let totalEnergy = 0;
  let validEnergyInputs = 0;
  const renewableEnergyRaw = asNumber(energy.renewableElectricity, 0);
  const electricityConsumption = asNumber(energy.electricityConsumption, 0);
  const renewableEnergy = Math.min(renewableEnergyRaw, Math.max(0, electricityConsumption));

  for (const [inputKey, factorKey] of fuelInputs) {
    const value = asNumber(energy[inputKey], 0);
    if (value < 0) {
      addWarning(warnings, `${inputKey} must not be negative.`);
      continue;
    }

    if (value === 0) continue;

    const factor = ENERGY_CONVERSION_FACTORS[factorKey];
    if (factor && Number.isFinite(factor.value)) {
      totalEnergy += value * factor.value;
      validEnergyInputs += 1;
    } else {
      missingData.push(`${inputKey} conversion factor missing`);
      addWarning(warnings, `Energy conversion factor for ${inputKey} is not configured; energy totals remain incomplete and are not treated as zero.`);
    }
  }

  const renewablePercentage = totalEnergy > 0 && renewableEnergy >= 0 ? clamp((renewableEnergy / totalEnergy) * 100, 0, 100) : null;
  const productionQuantity = asNumber(production.productionQuantity, 0);
  const energyIntensity = productionQuantity > 0 && (totalEnergy > 0 || validEnergyInputs > 0)
    ? totalEnergy / productionQuantity
    : null;

  const hasInvalidInput = warnings.some((warning) => /must not be negative/i.test(warning));

  return {
    totalEnergy,
    renewableEnergy,
    renewablePercentage,
    energyIntensity,
    unit: 'kWh',
    status: hasInvalidInput ? 'validation_error' : (missingData.length > 0 ? 'incomplete' : 'complete'),
    warnings,
    missingData
  };
}

module.exports = { calculateEnergy };
