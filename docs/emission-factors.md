# Model 2 Emission Factors

The carbon engine uses `Emission = Activity x Factor` and expects the factor units to match the sustainability form exactly.

The energy engine uses the following net-calorific-value conversions to express every energy source in kWh. Electricity is already entered in kWh, so its factor is 1 kWh/kWh.

| Input | Factor | Unit | Basis | Source |
| --- | ---: | --- | --- | --- |
| Electricity | 0.675098683 | kg CO2/kWh | CO2 | Central Electricity Authority of India, CO2 Baseline Database Version 22.0, 2025-26, weighted average grid emission rate including RES and captive generation |
| Diesel | 2.66155 | kg CO2e/L | CO2e | UK DESNZ Greenhouse gas reporting: conversion factors 2024, diesel (100% mineral diesel), litres |
| Petrol | 2.35372 | kg CO2e/L | CO2e | UK DESNZ Greenhouse gas reporting: conversion factors 2024, petrol (100% mineral petrol), litres |
| LPG | 2.93936095 | kg CO2e/kg | CO2e | UK DESNZ Greenhouse gas reporting: conversion factors 2024, LPG, 2,939.36095 kg CO2e per tonne divided by 1,000 |
| Natural gas | 2.04542 | kg CO2e/m3 | CO2e | UK DESNZ Greenhouse gas reporting: conversion factors 2024, natural gas, cubic metres |

## Energy conversion factors

| Input | Factor | Unit | Basis | Source or conversion |
| --- | ---: | --- | --- | --- |
| Electricity | 1 | kWh/kWh | Direct unit equivalence | Electricity is already reported in kWh |
| Diesel | 9.927 | kWh/L | Net calorific value | UK DESNZ 2024 Fuel properties, 100% mineral diesel |
| Petrol | 9.245 | kWh/L | Net calorific value | UK DESNZ 2024 Fuel properties, 100% mineral petrol |
| LPG | 12.762 | kWh/kg | Net calorific value | UK DESNZ 2024 Fuel properties, LPG |
| Natural gas | 10.0886366667 | kWh/m3 | Net calorific value plus density | `45.627 GJ/tonne x 0.796 kg/m3 / 3.6 MJ/kWh` using the published natural-gas properties |

## Method and assumptions

- Electricity uses the latest Indian CEA grid factor available in the selected Version 22.0 workbook. The CEA value is published as CO2, not CO2e.
- Fuel factors use the UK Department for Energy Security and Net Zero 2024 conversion-factor workbook. The application does not collect biofuel blend percentages, so the 100% mineral diesel and 100% mineral petrol rows are used explicitly rather than assuming an average blend.
- LPG uses the published mass-based tonnes row because the application input is kilograms. No LPG litre-to-kilogram conversion is applied.
- Natural gas uses the published cubic-metre row because the application input is cubic metres.
- Energy conversions use net calorific value consistently. The form does not capture gross-versus-net calorific-value basis, so this assumption is explicit and should remain stable for comparable reporting.
- Renewable electricity is a subset of `electricityConsumption` in the current data model. The energy engine reports it separately for the renewable percentage and does not add it again to total energy.
- These source bases are recorded separately in `backend/config/emissionFactors.js`. The existing Model 2 output contract and formulas are unchanged.

## Sources

- CEA CO2 Baseline Database: https://cea.nic.in/cdm-co2-baseline-database/
- UK DESNZ Greenhouse gas reporting: conversion factors 2024: https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2024