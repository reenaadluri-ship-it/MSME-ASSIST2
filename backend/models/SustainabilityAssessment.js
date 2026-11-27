const mongoose = require('mongoose');
const { CALCULATION_VERSION } = require('../config/emissionFactors');

const sustainabilityAssessmentSchema = new mongoose.Schema({
  businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true },
  sustainabilityRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'SustainabilityRecord', required: true },
  reportingMonth: { type: Number, required: true, min: 1, max: 12 },
  reportingYear: { type: Number, required: true, min: 2000, max: 2200 },
  carbon: {
    scope1: { type: Object, default: { diesel: 0, petrol: 0, lpg: 0, naturalGas: 0, total: 0, unit: 'kg CO₂e' } },
    scope2: { type: Object, default: { purchasedElectricity: 0, total: 0, unit: 'kg CO₂e' } },
    scope3: { type: Object, default: { total: 0, status: 'not_applicable', unit: 'kg CO₂e' } },
    totalEmissions: { type: Number, default: 0 },
    carbonIntensity: { type: Number, default: null },
    unit: { type: String, default: 'kg CO₂e' },
    status: { type: String, default: 'complete' },
    warnings: [{ type: String }],
    missingData: [{ type: String }]
  },
  energy: {
    totalEnergy: { type: Number, default: 0 },
    renewableEnergy: { type: Number, default: 0 },
    renewablePercentage: { type: Number, default: 0 },
    energyIntensity: { type: Number, default: null },
    unit: { type: String, default: 'kWh' },
    status: { type: String, default: 'complete' },
    warnings: [{ type: String }],
    missingData: [{ type: String }]
  },
  water: {
    consumption: { type: Number, default: 0 },
    reuse: { type: Number, default: 0 },
    reuseRate: { type: Number, default: 0 },
    freshwaterDependency: { type: Number, default: 0 },
    discharge: { type: Number, default: 0 },
    waterIntensity: { type: Number, default: null },
    unit: { type: String, default: 'L' },
    status: { type: String, default: 'complete' },
    warnings: [{ type: String }],
    missingData: [{ type: String }]
  },
  waste: {
    total: { type: Number, default: 0 },
    recycled: { type: Number, default: 0 },
    recyclingRate: { type: Number, default: 0 },
    reused: { type: Number, default: 0 },
    reuseRate: { type: Number, default: 0 },
    divertedWaste: { type: Number, default: 0 },
    diversionRate: { type: Number, default: 0 },
    wasteIntensity: { type: Number, default: null },
    unit: { type: String, default: 'kg' },
    status: { type: String, default: 'complete' },
    warnings: [{ type: String }]
  },
  greenPractices: {
    categoryScore: { type: Number, default: 0 },
    practiceResults: { type: Object, default: {} },
    status: { type: String, default: 'complete' },
    warnings: [{ type: String }]
  },
  scores: {
    energy: { type: Number, default: 0 },
    renewableEnergy: { type: Number, default: 0 },
    water: { type: Number, default: 0 },
    waste: { type: Number, default: 0 },
    pollution: { type: Number, default: 0 },
    sustainableOperations: { type: Number, default: 0 },
    overall: { type: Number, default: 0 }
  },
  status: { type: String, required: true, default: 'complete' },
  missingData: [{ type: String }],
  warnings: [{ type: String }],
  calculationVersion: { type: String, required: true, default: CALCULATION_VERSION },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true, versionKey: false });

sustainabilityAssessmentSchema.index({ businessId: 1, sustainabilityRecordId: 1, calculationVersion: 1 }, { unique: true });

module.exports = mongoose.model('SustainabilityAssessment', sustainabilityAssessmentSchema);
