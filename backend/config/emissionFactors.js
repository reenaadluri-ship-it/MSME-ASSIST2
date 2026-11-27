const EMISSION_FACTORS = {
  diesel: {
    value: 2.66155,
    unit: 'kg CO₂e/L',
    scope: 'Scope 1',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuels worksheet, diesel (100% mineral diesel), litres',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024 v1.1',
    gasBasis: 'CO₂e',
    assumption: '100% mineral diesel is used because the application does not collect biofuel blend percentage.',
    status: 'defined'
  },
  petrol: {
    value: 2.35372,
    unit: 'kg CO₂e/L',
    scope: 'Scope 1',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuels worksheet, petrol (100% mineral petrol), litres',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024 v1.1',
    gasBasis: 'CO₂e',
    assumption: '100% mineral petrol is used because the application does not collect biofuel blend percentage.',
    status: 'defined'
  },
  lpg: {
    value: 2.93936095,
    unit: 'kg CO₂e/kg',
    scope: 'Scope 1',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuels worksheet, LPG, tonnes converted to kilograms',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024 v1.1',
    gasBasis: 'CO₂e',
    assumption: '2,939.36095 kg CO₂e per tonne divided by 1,000 kg per tonne; no volume conversion is applied because input is kilograms.',
    status: 'defined'
  },
  naturalGas: {
    value: 2.04542,
    unit: 'kg CO₂e/m³',
    scope: 'Scope 1',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuels worksheet, natural gas, cubic metres',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024 v1.1',
    gasBasis: 'CO₂e',
    assumption: 'Natural gas is reported in cubic metres, matching the application input unit.',
    status: 'defined'
  },
  electricity: {
    value: 0.675098683,
    unit: 'kg CO₂/kWh',
    scope: 'Scope 2',
    source: 'Central Electricity Authority of India, CO2 Baseline Database Version 22.0, 2025-26, Weighted Average Grid Emission Rate (Incl. RES, Captive)',
    sourceUrl: 'https://cea.nic.in/cdm-co2-baseline-database/',
    version: 'Version 22.0, 2025-26',
    gasBasis: 'CO₂',
    assumption: '0.675098683 tCO₂/MWh converted to 0.675098683 kgCO₂/kWh; 1 t = 1,000 kg and 1 MWh = 1,000 kWh, so the numeric value is unchanged.',
    status: 'defined'
  }
};

const ENERGY_CONVERSION_FACTORS = {
  diesel: {
    value: 9.927,
    unit: 'kWh/L',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuel properties worksheet, diesel (100% mineral diesel), Net CV',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024',
    basis: 'Net calorific value',
    assumption: '100% mineral diesel, matching the configured carbon factor and the application litre input.',
    status: 'defined'
  },
  petrol: {
    value: 9.245,
    unit: 'kWh/L',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuel properties worksheet, petrol (100% mineral petrol), Net CV',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024',
    basis: 'Net calorific value',
    assumption: '100% mineral petrol, matching the configured carbon factor and the application litre input.',
    status: 'defined'
  },
  lpg: {
    value: 12.762,
    unit: 'kWh/kg',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuel properties worksheet, LPG, Net CV',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024',
    basis: 'Net calorific value',
    assumption: 'The application collects LPG by mass, so the published kWh/kg value is used directly.',
    status: 'defined'
  },
  naturalGas: {
    value: 10.088636666666668,
    unit: 'kWh/m³',
    source: 'UK DESNZ Greenhouse gas reporting: conversion factors 2024, Fuel properties worksheet, Natural Gas, Net CV and density',
    sourceUrl: 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024',
    version: '2024',
    basis: 'Net calorific value with explicit density conversion',
    assumption: '45.627 GJ/tonne x 0.796 kg/m³ / 3.6 MJ per kWh = 10.0886366667 kWh/m³.',
    status: 'defined'
  },
  electricity: {
    value: 1,
    unit: 'kWh/kWh',
    source: 'by definition',
    version: '1.0',
    status: 'defined'
  }
};

const SCORE_WEIGHTS = {
  energy: 0.20,
  renewableEnergy: 0.15,
  water: 0.20,
  waste: 0.20,
  pollution: 0.12,
  sustainableOperations: 0.13
};

const BENCHMARKS = {
  energyIntensity: {},
  renewableEnergy: {},
  waterReuseRate: {},
  wasteDiversionRate: {},
  carbonIntensity: {}
};

const CALCULATION_VERSION = '1.0';

module.exports = {
  EMISSION_FACTORS,
  ENERGY_CONVERSION_FACTORS,
  SCORE_WEIGHTS,
  BENCHMARKS,
  CALCULATION_VERSION
};
