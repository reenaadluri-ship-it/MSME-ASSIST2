const mongoose = require('mongoose');

const numberField = { type: Number, min: 0, default: 0 };
const booleanField = { type: Boolean, default: false };

const sustainabilityRecordSchema = new mongoose.Schema({
  businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  reportingMonth: { type: Number, required: true, min: 1, max: 12 },
  reportingYear: { type: Number, required: true, min: 2000, max: 2200 },
  energy: {
    electricityConsumption: numberField, diesel: numberField, petrol: numberField,
    lpg: numberField, naturalGas: numberField, renewableElectricity: numberField
  },
  production: { productionQuantity: numberField, revenue: numberField },
  water: {
    freshwater: numberField, recycledWater: numberField, waterConsumption: numberField,
    waterDischarge: numberField, rainwaterHarvesting: numberField
  },
  waste: {
    totalWaste: numberField, recycled: numberField, reused: numberField,
    composted: numberField, landfilled: numberField, incinerated: numberField,
    hazardousWaste: numberField, nonHazardousWaste: numberField
  },
  greenPractices: {
    solarEnergy: booleanField, energyEfficientEquipment: booleanField,
    wasteSegregation: booleanField, waterReuse: booleanField,
    environmentalMonitoring: booleanField, greenCertification: booleanField
  }
}, { timestamps: true, versionKey: false });

sustainabilityRecordSchema.index({ businessId: 1, reportingMonth: 1, reportingYear: 1 }, { unique: true });
module.exports = mongoose.model('SustainabilityRecord', sustainabilityRecordSchema);
