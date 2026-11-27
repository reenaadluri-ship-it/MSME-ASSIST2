const { EMISSION_FACTORS } = require('../config/emissionFactors');
const { addWarning, asNumber } = require('../utils/validation');

function calculateCarbon(record = {}) {
  const energy = record.energy || {};
  const production = record.production || {};
  const warnings = [];
  const missingData = [];

  const scope1 = {
    diesel: 0,
    petrol: 0,
    lpg: 0,
    naturalGas: 0,
    total: 0,
    unit: 'kg CO₂e'
  };

  const scope2 = {
    purchasedElectricity: 0,
    total: 0,
    unit: 'kg CO₂e'
  };

  const scope3 = {
    total: 0,
    status: 'not_applicable',
    unit: 'kg CO₂e'
  };

  const activitySources = [
    ['diesel', 'diesel', 'Scope 1'],
    ['petrol', 'petrol', 'Scope 1'],
    ['lpg', 'lpg', 'Scope 1'],
    ['naturalGas', 'naturalGas', 'Scope 1'],
    ['electricityConsumption', 'electricity', 'Scope 2']
  ];

  let scope1Calculated = false;
  let scope2Calculated = false;

  for (const [inputKey, factorKey, scopeLabel] of activitySources) {
    const activity = asNumber(energy[inputKey], 0);
    const factor = EMISSION_FACTORS[factorKey];

    if (activity < 0) {
      addWarning(warnings, `${inputKey} must not be negative.`);
      continue;
    }

    if (activity === 0) continue;

    if (factor && Number.isFinite(factor.value)) {
      const emission = activity * factor.value;
      if (scopeLabel === 'Scope 1') {
        const targetKey = factorKey === 'diesel' ? 'diesel' : factorKey === 'petrol' ? 'petrol' : factorKey === 'lpg' ? 'lpg' : 'naturalGas';
        scope1[targetKey] += emission;
        scope1Calculated = true;
      }
      if (scopeLabel === 'Scope 2') {
        scope2.purchasedElectricity += emission;
        scope2Calculated = true;
      }
    } else {
      missingData.push(`${inputKey} emission factor missing`);
      addWarning(warnings, `Emission factor for ${inputKey} is not configured; carbon value remains incomplete and is not treated as zero.`);
    }
  }

  scope1.total = scope1.diesel + scope1.petrol + scope1.lpg + scope1.naturalGas;
  scope2.total = scope2.purchasedElectricity;

  const computedTotal = Number.isFinite(scope1.total + scope2.total + scope3.total) ? scope1.total + scope2.total + scope3.total : null;
  const totalEmissions = computedTotal > 0 || (scope1Calculated || scope2Calculated) ? computedTotal : null;
  const productionQuantity = asNumber(production.productionQuantity, 0);
  const carbonIntensity = productionQuantity > 0 && totalEmissions !== null ? totalEmissions / productionQuantity : null;

  const hasInvalidInput = warnings.some((warning) => /must not be negative/i.test(warning));

  return {
    scope1,
    scope2,
    scope3,
    totalEmissions,
    carbonIntensity,
    unit: 'kg CO₂e',
    status: hasInvalidInput ? 'validation_error' : (missingData.length > 0 ? 'incomplete' : (totalEmissions === null && (scope1Calculated || scope2Calculated) ? 'partial' : 'complete')),
    warnings,
    missingData
  };
}

module.exports = { calculateCarbon };
