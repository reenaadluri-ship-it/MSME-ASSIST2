const CRITERIA = [
  { id: 'carbon', name: 'Carbon intensity', sourceMetric: 'carbon.carbonIntensity', type: 'cost', unit: 'kg CO2e per production unit' },
  { id: 'energy', name: 'Energy intensity', sourceMetric: 'energy.energyIntensity', type: 'cost', unit: 'kWh per production unit' },
  { id: 'water', name: 'Water intensity', sourceMetric: 'water.waterIntensity', type: 'cost', unit: 'L per production unit' },
  { id: 'waste', name: 'Waste intensity', sourceMetric: 'waste.wasteIntensity', type: 'cost', unit: 'kg per production unit' },
  { id: 'greenPractices', name: 'Green-practice score', sourceMetric: 'greenPractices.categoryScore', type: 'benefit', unit: 'percent' }
];

const BWM_JUDGMENTS = {
  bestCriterion: 'greenPractices',
  worstCriterion: 'waste',
  bestToOthers: { carbon: 5, energy: 4, water: 3, waste: 6, greenPractices: 1 },
  othersToWorst: { carbon: 3, energy: 2, water: 4, greenPractices: 5, waste: 1 }
};

const MCDM_CONFIG = {
  calculationVersion: '1.0',
  normalisationMethod: 'historical',
  referenceStrategy: 'historical',
  hybridAlpha: 0.5,
  bwmScale: { min: 1, max: 9 },
  scoreThresholds: { strong: 0.75, moderate: 0.5 },
  priorityFormula: 'weight * (1 - normalizedPerformance)',
  criteria: CRITERIA,
  bwmJudgments: BWM_JUDGMENTS,
  dNumberMethod: 'expected_value',
  thresholds: {
    strong: 0.75,
    moderate: 0.5
  }
};

module.exports = {
  CRITERIA,
  BWM_JUDGMENTS,
  MCDM_CONFIG
};
