const test = require('node:test');
const assert = require('node:assert/strict');

const { runAssessment } = require('../backend/controllers/integrationController');
const { runAssessmentWorkflow } = require('../backend/services/assessmentWorkflow');
const Business = require('../models/Business');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const McdmAssessment = require('../backend/models/McdmAssessment');
const RecommendationResult = require('../backend/models/RecommendationResult');
const { calculateAssessment } = require('../backend/engines/sustainabilityEngine');

// Use a valid 24-hex ObjectId string throughout — SustainabilityAssessment.businessId
// is typed ObjectId, and runValidators:true in the upsert will CastError on 'business-a'.
const BUSINESS_ID = '64d4e8f0f7d0d01234567890';

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('workflow endpoint requires an authenticated-owned sustainability record id', async () => {
  const res = response();
  await runAssessment({ businessId: BUSINESS_ID, body: {} }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error.code, 'SUSTAINABILITY_RECORD_REQUIRED');
});

test('workflow rejects a record owned by another business', async () => {
  const originalBusinessFindById = Business.findById;
  const originalRecordFindOne = SustainabilityRecord.findOne;
  Business.findById = () => ({ lean: async () => ({ _id: BUSINESS_ID }) });
  let recordFilter;
  SustainabilityRecord.findOne = (filter) => {
    recordFilter = filter;
    return Promise.resolve(null);
  };
  try {
    await assert.rejects(
      () => runAssessmentWorkflow({ businessId: BUSINESS_ID, sustainabilityRecordId: 'record-b' }),
      (error) => error.code === 'SUSTAINABILITY_RECORD_NOT_FOUND' && error.status === 404
    );
    assert.deepEqual(recordFilter, { _id: 'record-b', businessId: BUSINESS_ID });
  } finally {
    Business.findById = originalBusinessFindById;
    SustainabilityRecord.findOne = originalRecordFindOne;
  }
});

test('workflow returns structured missing-data errors without fabrication', async () => {
  const originalBusinessFindById = Business.findById;
  const originalRecordFindOne = SustainabilityRecord.findOne;
  Business.findById = () => ({ lean: async () => ({ _id: BUSINESS_ID }) });
  const record = {
    _id: '64d4e8f0f7d0d01234567890',
    reportingMonth: 9,
    reportingYear: 2026,
    energy: { electricityConsumption: 100 },
    production: { productionQuantity: 100 },
    water: { waterConsumption: 100 },
    toObject() { return this; }
  };
  SustainabilityRecord.findOne = () => Promise.resolve(record);
  try {
    await assert.rejects(
      () => runAssessmentWorkflow({ businessId: BUSINESS_ID, sustainabilityRecordId: record._id }),
      (error) => error.code === 'SUSTAINABILITY_DATA_INCOMPLETE' && error.status === 422 && Array.isArray(error.details.missingData)
    );
  } finally {
    Business.findById = originalBusinessFindById;
    SustainabilityRecord.findOne = originalRecordFindOne;
  }
});

test('workflow persists Model 3 before generating and persisting Model 4 recommendations', async () => {
  const originals = {
    businessFindById: Business.findById,
    recordFindOne: SustainabilityRecord.findOne,
    assessmentUpsert: SustainabilityAssessment.findOneAndUpdate,
    assessmentFind: SustainabilityAssessment.find,
    mcdmFindOne: McdmAssessment.findOne,
    mcdmCreate: McdmAssessment.create,
    recommendationFindOne: RecommendationResult.findOne,
    recommendationCreate: RecommendationResult.create
  };
  const events = [];
  const record = {
    _id: 'record-current',
    businessId: BUSINESS_ID,
    reportingMonth: 10,
    reportingYear: 2026,
    energy: { electricityConsumption: 18000, diesel: 500, petrol: 100, lpg: 300, naturalGas: 0, renewableElectricity: 2000 },
    production: { productionQuantity: 1000, revenue: 500000 },
    water: { freshwater: 50000, recycledWater: 10000, waterConsumption: 40000, waterDischarge: 10000, rainwaterHarvesting: 0 },
    waste: { totalWaste: 2000, recycled: 800, reused: 200, composted: 100, landfilled: 700, incinerated: 200, hazardousWaste: 150, nonHazardousWaste: 1850 },
    greenPractices: { solarEnergy: true, energyEfficientEquipment: true, wasteSegregation: true, waterReuse: true, environmentalMonitoring: true, greenCertification: true },
    toObject() { return this; }
  };
  const calculated = calculateAssessment(record);
  const currentAssessment = { ...calculated, _id: 'assessment-current', businessId: BUSINESS_ID, sustainabilityRecordId: record._id, reportingMonth: record.reportingMonth, reportingYear: record.reportingYear, toObject() { return this; } };
  const previousAssessment = { ...currentAssessment, _id: 'assessment-previous', reportingMonth: 9, reportingYear: 2026 };
  const query = (value) => ({ sort() { return this; }, lean: async () => value });
  try {
    Business.findById = () => ({ lean: async () => ({ _id: BUSINESS_ID }) });
    SustainabilityRecord.findOne = () => Promise.resolve(record);
    SustainabilityAssessment.findOneAndUpdate = async (filter, update) => { events.push('model2-persisted'); return { ...currentAssessment, ...update.$set, toObject() { return this; } }; };
    SustainabilityAssessment.find = () => query([previousAssessment, currentAssessment]);
    McdmAssessment.findOne = () => Promise.resolve(null);
    McdmAssessment.create = async (payload) => { events.push('model3-persisted'); return { ...payload, _id: 'mcdm-current', toObject() { return this; } }; };
    RecommendationResult.findOne = () => Promise.resolve(null);
    RecommendationResult.create = async (payload) => { events.push('model4-persisted'); return { ...payload, _id: 'recommendation-current' }; };

    const result = await runAssessmentWorkflow({ businessId: BUSINESS_ID, sustainabilityRecordId: record._id });
    assert.deepEqual(events, ['model2-persisted', 'model3-persisted', 'model4-persisted']);
    assert.equal(result.mcdm._id, 'mcdm-current');
    assert.equal(result.recommendations._id, 'recommendation-current');
  } finally {
    Business.findById = originals.businessFindById;
    SustainabilityRecord.findOne = originals.recordFindOne;
    SustainabilityAssessment.findOneAndUpdate = originals.assessmentUpsert;
    SustainabilityAssessment.find = originals.assessmentFind;
    McdmAssessment.findOne = originals.mcdmFindOne;
    McdmAssessment.create = originals.mcdmCreate;
    RecommendationResult.findOne = originals.recommendationFindOne;
    RecommendationResult.create = originals.recommendationCreate;
  }
});

test('concurrent workflow invocations do not surface a duplicate assessment error', async () => {
  const originals = {
    businessFindById: Business.findById,
    recordFindOne: SustainabilityRecord.findOne,
    assessmentUpsert: SustainabilityAssessment.findOneAndUpdate,
    assessmentFind: SustainabilityAssessment.find,
    mcdmFindOne: McdmAssessment.findOne,
    mcdmCreate: McdmAssessment.create,
    recommendationFindOne: RecommendationResult.findOne,
    recommendationCreate: RecommendationResult.create
  };
  const record = {
    _id: 'record-concurrent-workflow',
    reportingMonth: 10,
    reportingYear: 2026,
    energy: { electricityConsumption: 18000, diesel: 500, petrol: 100, lpg: 300, naturalGas: 0, renewableElectricity: 2000 },
    production: { productionQuantity: 1000, revenue: 500000 },
    water: { freshwater: 50000, recycledWater: 10000, waterConsumption: 40000, waterDischarge: 10000, rainwaterHarvesting: 0 },
    waste: { totalWaste: 2000, recycled: 800, reused: 200, composted: 100, landfilled: 700, incinerated: 200, hazardousWaste: 150, nonHazardousWaste: 1850 },
    greenPractices: { solarEnergy: true, energyEfficientEquipment: true, wasteSegregation: true, waterReuse: true, environmentalMonitoring: true, greenCertification: true },
    toObject() { return this; }
  };
  const calculated = calculateAssessment(record);
  let stored = null;
  let firstUpsert = true;
  const query = (value) => ({ sort() { return this; }, lean: async () => value });

  try {
    Business.findById = () => ({ lean: async () => ({ _id: BUSINESS_ID }) });
    SustainabilityRecord.findOne = () => Promise.resolve(record);
    SustainabilityAssessment.findOneAndUpdate = async (filter, update, options) => {
      if (options.upsert && firstUpsert) {
        firstUpsert = false;
        await new Promise((resolve) => setTimeout(resolve, 5));
        stored = { ...calculated, ...update.$set, _id: 'assessment-workflow', toObject() { return this; } };
        return stored;
      }
      if (options.upsert) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        throw Object.assign(new Error('duplicate key'), { code: 11000 });
      }
      return stored;
    };
    SustainabilityAssessment.find = () => query([stored, { ...stored, _id: 'assessment-previous', reportingMonth: 9 }]);
    McdmAssessment.findOne = () => Promise.resolve(null);
    McdmAssessment.create = async (payload) => ({ ...payload, _id: 'mcdm-workflow', toObject() { return this; } });
    RecommendationResult.findOne = () => Promise.resolve(null);
    RecommendationResult.create = async (payload) => ({ ...payload, _id: 'recommendation-workflow' });

    await assert.doesNotReject(() => Promise.all([
      runAssessmentWorkflow({ businessId: BUSINESS_ID, sustainabilityRecordId: record._id }),
      runAssessmentWorkflow({ businessId: BUSINESS_ID, sustainabilityRecordId: record._id })
    ]));
  } finally {
    Business.findById = originals.businessFindById;
    SustainabilityRecord.findOne = originals.recordFindOne;
    SustainabilityAssessment.findOneAndUpdate = originals.assessmentUpsert;
    SustainabilityAssessment.find = originals.assessmentFind;
    McdmAssessment.findOne = originals.mcdmFindOne;
    McdmAssessment.create = originals.mcdmCreate;
    RecommendationResult.findOne = originals.recommendationFindOne;
    RecommendationResult.create = originals.recommendationCreate;
  }
});
