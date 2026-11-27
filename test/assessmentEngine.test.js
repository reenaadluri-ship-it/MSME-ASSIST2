const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateAssessment } = require('../backend/engines/sustainabilityEngine');
const { EMISSION_FACTORS, ENERGY_CONVERSION_FACTORS } = require('../backend/config/emissionFactors');

const sampleRecord = {
  businessId: '64d4e8f0f7d0d01234567890',
  reportingMonth: 10,
  reportingYear: 2026,
  energy: {
    electricityConsumption: 10000,
    diesel: 500,
    petrol: 100,
    lpg: 50,
    naturalGas: 200,
    renewableElectricity: 2000,
  },
  production: {
    productionQuantity: 1000,
    revenue: 500000,
  },
  water: {
    freshwater: 50000,
    recycledWater: 10000,
    waterConsumption: 40000,
    waterDischarge: 10000,
  },
  waste: {
    totalWaste: 2000,
    recycled: 800,
    reused: 200,
    composted: 100,
    landfilled: 700,
    incinerated: 200,
    hazardousWaste: 150,
    nonHazardousWaste: 1850,
  },
  greenPractices: {
    solarEnergy: true,
    energyEfficientEquipment: true,
    wasteSegregation: true,
    waterReuse: true,
    environmentalMonitoring: false,
    greenCertification: false,
  },
};

test('assessment engine produces deterministic metrics for normal data', () => {
  const assessment = calculateAssessment(sampleRecord);
  assert.equal(assessment.status, 'complete');
  assert.ok(assessment.carbon);
  assert.ok(assessment.energy);
  assert.ok(assessment.water);
  assert.ok(assessment.waste);
  assert.ok(assessment.greenPractices);
  assert.ok(assessment.scores);
  assert.ok(typeof assessment.scores.overall === 'number');
  assert.ok(assessment.scores.overall >= 0 && assessment.scores.overall <= 100);
});

test('assessment handles zero production safely', () => {
  const record = JSON.parse(JSON.stringify(sampleRecord));
  record.production.productionQuantity = 0;
  const assessment = calculateAssessment(record);
  assert.equal(assessment.carbon.carbonIntensity, null);
  assert.equal(assessment.energy.energyIntensity, null);
  assert.equal(assessment.waste.wasteIntensity, null);
});

test('assessment flags invalid negative values', () => {
  const record = JSON.parse(JSON.stringify(sampleRecord));
  record.water.waterConsumption = -1;
  const assessment = calculateAssessment(record);
  assert.equal(assessment.status, 'validation_error');
  assert.ok(assessment.warnings.some((warning) => warning.includes('water consumption')));
});

test('assessment marks missing carbon factors as incomplete instead of silently zero', () => {
  const record = JSON.parse(JSON.stringify(sampleRecord));
  record.energy.diesel = 10;
  record.energy.electricityConsumption = 100;
  const originalDieselFactor = EMISSION_FACTORS.diesel.value;
  try {
    EMISSION_FACTORS.diesel.value = null;
    const assessment = calculateAssessment(record);
    assert.equal(assessment.status, 'partial');
    assert.ok(assessment.missingData.some((item) => item.includes('diesel')));
    assert.ok(Number.isFinite(assessment.carbon.totalEmissions));
    assert.ok(Number.isFinite(assessment.carbon.carbonIntensity));
  } finally {
    EMISSION_FACTORS.diesel.value = originalDieselFactor;
  }
});

test('assessment keeps zero denominators and missing water data from becoming false values', () => {
  const record = JSON.parse(JSON.stringify(sampleRecord));
  record.water.freshwater = 0;
  record.water.recycledWater = 0;
  record.water.rainwaterHarvesting = 0;
  record.water.waterConsumption = 0;
  record.production.productionQuantity = 0;
  const assessment = calculateAssessment(record);
  assert.equal(assessment.water.reuseRate, null);
  assert.equal(assessment.water.waterIntensity, null);
  assert.equal(assessment.waste.recyclingRate, 40);
  assert.ok(Math.abs(assessment.waste.diversionRate - 55) < 1e-9);
  assert.equal(assessment.waste.wasteIntensity, null);
});

test('assessment does not give a false perfect green score when a practice is missing', () => {
  const record = JSON.parse(JSON.stringify(sampleRecord));
  delete record.greenPractices.environmentalMonitoring;
  const assessment = calculateAssessment(record);
  assert.equal(assessment.greenPractices.status, 'partial');
  assert.ok(assessment.greenPractices.categoryScore < 100);
  assert.ok(Number.isFinite(assessment.greenPractices.categoryScore));
});

test('renewable electricity is not double counted in total energy', () => {
  const originalElectricityFactor = ENERGY_CONVERSION_FACTORS.electricity.value;
  const originalDieselFactor = EMISSION_FACTORS.diesel.value;
  const originalPetrolFactor = EMISSION_FACTORS.petrol.value;
  const originalLpgFactor = EMISSION_FACTORS.lpg.value;
  const originalNaturalGasFactor = EMISSION_FACTORS.naturalGas.value;
  const originalElectricityEmissionFactor = EMISSION_FACTORS.electricity.value;

  try {
    ENERGY_CONVERSION_FACTORS.electricity.value = 1;
    EMISSION_FACTORS.diesel.value = 0.1;
    EMISSION_FACTORS.petrol.value = 0.1;
    EMISSION_FACTORS.lpg.value = 0.1;
    EMISSION_FACTORS.naturalGas.value = 0.1;
    EMISSION_FACTORS.electricity.value = 0.1;

    const record = JSON.parse(JSON.stringify(sampleRecord));
    record.energy.electricityConsumption = 1000;
    record.energy.diesel = 0;
    record.energy.petrol = 0;
    record.energy.lpg = 0;
    record.energy.naturalGas = 0;
    record.energy.renewableElectricity = 400;
    record.production.productionQuantity = 100;

    const assessment = calculateAssessment(record);
    assert.equal(assessment.energy.totalEnergy, 1000);
    assert.equal(assessment.energy.renewableEnergy, 400);
    assert.ok(assessment.energy.renewablePercentage > 0);
    assert.ok(assessment.energy.renewablePercentage < 100);
    assert.ok(Number.isFinite(assessment.energy.energyIntensity));
  } finally {
    ENERGY_CONVERSION_FACTORS.electricity.value = originalElectricityFactor;
    EMISSION_FACTORS.diesel.value = originalDieselFactor;
    EMISSION_FACTORS.petrol.value = originalPetrolFactor;
    EMISSION_FACTORS.lpg.value = originalLpgFactor;
    EMISSION_FACTORS.naturalGas.value = originalNaturalGasFactor;
    EMISSION_FACTORS.electricity.value = originalElectricityEmissionFactor;
  }
});

test('configured emission factors calculate the textile carbon breakdown and pollution score', () => {
  const textileRecord = {
    energy: {
      electricityConsumption: 18000,
      diesel: 500,
      petrol: 100,
      lpg: 300,
      naturalGas: 0,
      renewableElectricity: 2000
    },
    production: { productionQuantity: 1000 },
    water: { freshwater: 1000, recycledWater: 0, waterConsumption: 2700000, waterDischarge: 0 },
    waste: { totalWaste: 4000, recycled: 3600, reused: 0, composted: 0, landfilled: 400, incinerated: 0 },
    greenPractices: {
      solarEnergy: true,
      energyEfficientEquipment: true,
      wasteSegregation: true,
      waterReuse: true,
      environmentalMonitoring: true,
      greenCertification: true
    }
  };

  const assessment = calculateAssessment(textileRecord);
  const expectedElectricity = 18000 * EMISSION_FACTORS.electricity.value;
  const expectedDiesel = 500 * EMISSION_FACTORS.diesel.value;
  const expectedPetrol = 100 * EMISSION_FACTORS.petrol.value;
  const expectedLpg = 300 * EMISSION_FACTORS.lpg.value;
  const expectedTotal = expectedElectricity + expectedDiesel + expectedPetrol + expectedLpg;

  assert.ok(Math.abs(assessment.carbon.scope2.total - expectedElectricity) < 1e-9);
  assert.ok(Math.abs(assessment.carbon.scope1.diesel - expectedDiesel) < 1e-9);
  assert.ok(Math.abs(assessment.carbon.scope1.petrol - expectedPetrol) < 1e-9);
  assert.ok(Math.abs(assessment.carbon.scope1.lpg - expectedLpg) < 1e-9);
  assert.equal(assessment.carbon.scope1.naturalGas, 0);
  assert.ok(Math.abs(assessment.carbon.totalEmissions - expectedTotal) < 1e-9);
  assert.ok(Math.abs(assessment.carbon.carbonIntensity - expectedTotal / 1000) < 1e-9);
  assert.equal(assessment.scores.pollution, 0);
  assert.equal(assessment.scores.carbon, undefined);
  assert.equal(assessment.carbon.missingData.length, 0);
  assert.equal(assessment.energy.totalEnergy, 27716.6);
  assert.equal(assessment.energy.energyIntensity, 27.7166);
  assert.equal(assessment.scores.energy, 72.2834);
  assert.equal(assessment.scores.renewableEnergy, 7.215892281160027);
  assert.equal(assessment.scores.water, 0);
  assert.equal(assessment.scores.waste, 100);
  assert.equal(assessment.scores.sustainableOperations, 100);
  assert.equal(assessment.scores.overall, 48.54);
});

test('configured energy conversions calculate each supported fuel in kWh', () => {
  const assessment = calculateAssessment({
    energy: { electricityConsumption: 1, diesel: 1, petrol: 1, lpg: 1, naturalGas: 1 },
    production: { productionQuantity: 1 },
    water: { freshwater: 1 },
    waste: { totalWaste: 1 },
    greenPractices: {}
  });

  const expected = 1 + ENERGY_CONVERSION_FACTORS.diesel.value + ENERGY_CONVERSION_FACTORS.petrol.value + ENERGY_CONVERSION_FACTORS.lpg.value + ENERGY_CONVERSION_FACTORS.naturalGas.value;
  assert.equal(assessment.energy.totalEnergy, expected);
  assert.equal(assessment.energy.energyIntensity, expected);
  assert.equal(assessment.energy.missingData.length, 0);
});

test('configured natural-gas factor calculates cubic-metre emissions', () => {
  const assessment = calculateAssessment({
    energy: { naturalGas: 10 },
    production: { productionQuantity: 10 },
    water: { freshwater: 1 },
    waste: { totalWaste: 1 },
    greenPractices: {}
  });

  assert.equal(assessment.carbon.scope1.naturalGas, 10 * EMISSION_FACTORS.naturalGas.value);
  assert.equal(assessment.carbon.totalEmissions, 10 * EMISSION_FACTORS.naturalGas.value);
  assert.equal(assessment.carbon.carbonIntensity, EMISSION_FACTORS.naturalGas.value);
});
