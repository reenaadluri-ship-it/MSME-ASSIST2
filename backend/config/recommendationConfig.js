const RECOMMENDATION_CONFIG = {
  version: '1.0',
  thresholds: {
    energyIntensityMax: 10,
    renewableEnergyMin: 20,
    carbonIntensityMax: 2,
    waterIntensityMax: 50,
    waterReuseRateMin: 20,
    recyclingRateMin: 40,
    diversionRateMin: 60
  },
  priority: {
    high: 0.9,
    medium: 0.55
  }
};

const RECOMMENDATION_RULES = [
  {
    ruleId: 'ENERGY_HIGH_INTENSITY', category: 'Energy', metric: 'energyIntensity', condition: 'greater_than', thresholdKey: 'energyIntensityMax',
    title: 'Improve energy efficiency', priority: 'High',
    reason: 'Energy intensity is above the configured threshold.',
    action: 'Evaluate energy-efficient equipment, maintenance routines, monitoring, and production-process optimisation.',
    expectedImprovement: 'Potential reduction in energy consumption per unit of production.', criterion: 'energy', dedupeKey: 'energy-efficiency'
  },
  {
    ruleId: 'RENEWABLE_ENERGY_LOW', category: 'Energy', metric: 'renewablePercentage', condition: 'less_than', thresholdKey: 'renewableEnergyMin',
    title: 'Increase renewable energy adoption', priority: 'High',
    reason: 'Renewable energy contribution is below the configured target.',
    action: 'Evaluate feasible rooftop solar, renewable electricity procurement, or other suitable renewable options.',
    expectedImprovement: 'Higher renewable energy share and potential reduction in purchased-electricity-related emissions.', criterion: 'energy', dedupeKey: 'renewable-energy'
  },
  {
    ruleId: 'CARBON_HIGH_INTENSITY', category: 'Carbon', metric: 'carbonIntensity', condition: 'greater_than', thresholdKey: 'carbonIntensityMax',
    title: 'Reduce carbon intensity', priority: 'High',
    reason: 'Carbon intensity is above the configured threshold.',
    action: 'Review direct fuel use, purchased electricity, equipment efficiency, and process emissions to identify reduction opportunities.',
    expectedImprovement: 'Potential reduction in emissions per unit of production.', criterion: 'carbon', dedupeKey: 'carbon-intensity'
  },
  {
    ruleId: 'WATER_HIGH_INTENSITY', category: 'Water', metric: 'waterIntensity', condition: 'greater_than', thresholdKey: 'waterIntensityMax',
    title: 'Improve water efficiency', priority: 'Medium',
    reason: 'Water intensity is above the configured threshold.',
    action: 'Assess leaks, metering, water-efficient equipment, process optimisation, and opportunities for rainwater harvesting or reuse.',
    expectedImprovement: 'Potential reduction in water consumption per unit of production.', criterion: 'water', dedupeKey: 'water-efficiency'
  },
  {
    ruleId: 'WATER_LOW_REUSE', category: 'Water', metric: 'reuseRate', condition: 'less_than', thresholdKey: 'waterReuseRateMin',
    title: 'Increase water reuse', priority: 'Medium',
    reason: 'The water reuse rate is below the configured target.',
    action: 'Assess process-water reuse and rainwater-harvesting feasibility before selecting an appropriate solution.',
    expectedImprovement: 'Potential increase in reused water and lower freshwater dependency.', criterion: 'water', dedupeKey: 'water-reuse'
  },
  {
    ruleId: 'WASTE_LOW_RECYCLING', category: 'Waste', metric: 'recyclingRate', condition: 'less_than', thresholdKey: 'recyclingRateMin',
    title: 'Improve waste recycling', priority: 'Medium',
    reason: 'The recycling rate is below the configured target.',
    action: 'Strengthen source segregation, track waste streams, and evaluate verified recycling or material-recovery partners.',
    expectedImprovement: 'Potential increase in recycling and waste diversion.', criterion: 'waste', dedupeKey: 'waste-recycling'
  },
  {
    ruleId: 'WASTE_LOW_DIVERSION', category: 'Waste', metric: 'diversionRate', condition: 'less_than', thresholdKey: 'diversionRateMin',
    title: 'Improve waste recovery', priority: 'Medium',
    reason: 'The waste diversion rate is below the configured target.',
    action: 'Review reuse, recycling, composting, and material-recovery options for each waste stream.',
    expectedImprovement: 'Potential reduction in waste sent to landfill or incineration.', criterion: 'waste', dedupeKey: 'waste-recovery'
  },
  {
    ruleId: 'GREEN_MONITORING_ABSENT', category: 'Green Practices', metric: 'environmentalMonitoring', condition: 'equals', threshold: 0,
    title: 'Establish environmental monitoring', priority: 'Low',
    reason: 'Periodic environmental monitoring is not recorded as implemented.',
    action: 'Define a periodic monitoring checklist for energy, water, waste, and emissions indicators.',
    expectedImprovement: 'Improved visibility into sustainability performance and follow-up actions.', criterion: 'greenPractices', dedupeKey: 'environmental-monitoring'
  },
  {
    ruleId: 'GREEN_CERTIFICATION_ABSENT', category: 'Green Practices', metric: 'greenCertification', condition: 'equals', threshold: 0,
    title: 'Assess certification readiness', priority: 'Low',
    reason: 'A green certification is not recorded as implemented.',
    action: 'Review relevant certification options and identify the evidence and process changes required for eligibility.',
    expectedImprovement: 'Potentially stronger formalisation and recognition of sustainability practices.', criterion: 'greenPractices', dedupeKey: 'green-certification'
  }
];

module.exports = { RECOMMENDATION_CONFIG, RECOMMENDATION_RULES };
