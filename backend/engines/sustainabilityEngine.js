const { calculateCarbon } = require('./carbonEngine');
const { calculateEnergy } = require('./energyEngine');
const { calculateWater } = require('./waterEngine');
const { calculateWaste } = require('./wasteEngine');
const { calculateGreenPractices } = require('./greenPracticeEngine');
const { SCORE_WEIGHTS, CALCULATION_VERSION } = require('../config/emissionFactors');
const { clamp } = require('../utils/validation');

function determineStatus(parts) {
  let status = 'complete';
  const missingData = [];
  const warnings = [];

  for (const part of parts) {
    if (part && Array.isArray(part.missingData) && part.missingData.length) {
      missingData.push(...part.missingData);
    }
    if (part && Array.isArray(part.warnings) && part.warnings.length) {
      warnings.push(...part.warnings);
    }
  }

  const hasValidationError = warnings.some((warning) => /must not be negative|exceeds the available input|invalid/i.test(warning));
  const hasIncompleteData = missingData.length > 0 || parts.some((part) => part && part.status === 'incomplete' || part && part.status === 'partial');

  if (hasValidationError) {
    status = 'validation_error';
  } else if (hasIncompleteData) {
    status = 'partial';
  }

  return { status, missingData: [...new Set(missingData)], warnings: [...new Set(warnings)] };
}

function buildWeightedScore(categoryScores) {
  const entries = Object.entries(categoryScores)
    .filter(([, value]) => Number.isFinite(value))
    .map(([key, value]) => ({ key, value, weight: SCORE_WEIGHTS[key] ?? 0 }));

  if (!entries.length) return null;

  const totalWeight = entries.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) return null;

  const weightedTotal = entries.reduce((sum, item) => sum + (item.value * item.weight), 0);
  return Number((weightedTotal / totalWeight).toFixed(2));
}

function calculateAssessment(record = {}) {
  const carbon = calculateCarbon(record);
  const energy = calculateEnergy(record);
  const water = calculateWater(record);
  const waste = calculateWaste(record);
  const greenPractices = calculateGreenPractices(record);

  const categoryScores = {
    energy: energy.energyIntensity !== null && Number.isFinite(energy.energyIntensity)
      ? clamp(100 - Math.min(energy.energyIntensity, 100), 0, 100)
      : null,
    renewableEnergy: energy.renewablePercentage !== null && Number.isFinite(energy.renewablePercentage)
      ? clamp(energy.renewablePercentage, 0, 100)
      : null,
    water: water.reuseRate !== null && Number.isFinite(water.reuseRate)
      ? clamp((water.reuseRate + (water.freshwaterDependency !== null ? (100 - water.freshwaterDependency) / 2 : 0)), 0, 100)
      : null,
    waste: waste.diversionRate !== null && Number.isFinite(waste.diversionRate)
      ? clamp((waste.diversionRate + (waste.recyclingRate !== null ? waste.recyclingRate : 0) / 2), 0, 100)
      : null,
    pollution: carbon.totalEmissions !== null && Number.isFinite(carbon.totalEmissions)
      ? clamp(100 - Math.min(carbon.totalEmissions, 100), 0, 100)
      : null,
    sustainableOperations: greenPractices.categoryScore !== null && Number.isFinite(greenPractices.categoryScore)
      ? clamp(greenPractices.categoryScore, 0, 100)
      : null
  };

  const overall = buildWeightedScore(categoryScores);
  const engineStatus = determineStatus([carbon, energy, water, waste, greenPractices]);

  return {
    businessId: record.businessId || null,
    reportingMonth: record.reportingMonth || null,
    reportingYear: record.reportingYear || null,
    status: engineStatus.status,
    missingData: engineStatus.missingData,
    warnings: engineStatus.warnings,
    calculationVersion: CALCULATION_VERSION,
    carbon,
    energy,
    water,
    waste,
    greenPractices,
    scores: {
      ...categoryScores,
      overall
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

module.exports = { calculateAssessment };
