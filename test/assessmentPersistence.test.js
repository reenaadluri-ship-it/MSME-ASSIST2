const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateAssessment } = require('../backend/engines/sustainabilityEngine');
const {
  calculateAssessmentForRecord,
  getAssessmentById,
  getAssessmentByMonth
} = require('../backend/controllers/assessmentController');
const { upsertAssessment } = require('../backend/services/assessmentWorkflow');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');

const record = {
  _id: 'record-current',
  businessId: 'business-a',
  reportingMonth: 9,
  reportingYear: 2026,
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
  },
  toObject() { return this; }
};

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function queryResult(value) {
  return {
    lean: async () => value,
    sort() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); }
  };
}

function installMocks({ existing = null } = {}) {
  const originals = {
    recordFindOne: SustainabilityRecord.findOne,
    assessmentFindOne: SustainabilityAssessment.findOne,
    assessmentUpsert: SustainabilityAssessment.findOneAndUpdate
  };
  let stored = existing;
  let createCount = 0;
  let updateCount = 0;
  const assessmentFilters = [];

  SustainabilityRecord.findOne = async (filter) => (
    filter.businessId === record.businessId && filter._id === record._id ? record : null
  );
  SustainabilityAssessment.findOne = (filter) => {
    assessmentFilters.push(filter);
    return queryResult(stored);
  };
  SustainabilityAssessment.findOneAndUpdate = async (filter, update, options) => {
    assessmentFilters.push(filter);
    if (stored) updateCount += 1;
    else createCount += 1;
    stored = { ...stored, ...update.$set, _id: stored?._id || 'assessment-current' };
    return stored;
  };

  return {
    get stored() { return stored; },
    get createCount() { return createCount; },
    get updateCount() { return updateCount; },
    assessmentFilters,
    restore() {
      SustainabilityRecord.findOne = originals.recordFindOne;
      SustainabilityAssessment.findOne = originals.assessmentFindOne;
      SustainabilityAssessment.findOneAndUpdate = originals.assessmentUpsert;
    }
  };
}

test('POST calculation persists and returns the same carbon and pollution result', async () => {
  const mocks = installMocks();
  try {
    const res = response();
    await calculateAssessmentForRecord({
      businessId: record.businessId,
      params: { sustainabilityRecordId: record._id }
    }, res, (error) => { throw error; });

    const expected = calculateAssessment(record);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.assessment.carbon.totalEmissions, expected.carbon.totalEmissions);
    assert.equal(mocks.stored.carbon.totalEmissions, expected.carbon.totalEmissions);
    assert.equal(res.body.assessment.scores.pollution, expected.scores.pollution);
    assert.equal(mocks.stored.scores.pollution, expected.scores.pollution);
    assert.equal(res.body.assessment.scores.overall, mocks.stored.scores.overall);
  } finally {
    mocks.restore();
  }
});

test('current-period GET returns the persisted current result, not an older result', async () => {
  const current = { _id: 'current', businessId: record.businessId, reportingYear: 2026, reportingMonth: 9, carbon: { totalEmissions: 14599.731579 }, scores: { pollution: 0 } };
  const older = { _id: 'older', businessId: record.businessId, reportingYear: 2025, reportingMonth: 8, carbon: { totalEmissions: null }, scores: { pollution: null } };
  const originalFindOne = SustainabilityAssessment.findOne;
  let filter;
  SustainabilityAssessment.findOne = (query) => {
    filter = query;
    return queryResult(query.reportingYear === current.reportingYear && query.reportingMonth === current.reportingMonth ? current : older);
  };
  try {
    const res = response();
    await getAssessmentByMonth({ businessId: record.businessId, params: { year: '2026', month: '9' } }, res, (error) => { throw error; });
    assert.deepEqual(filter, { businessId: record.businessId, reportingYear: 2026, reportingMonth: 9 });
    assert.equal(res.body.assessment._id, 'current');
    assert.equal(res.body.assessment.carbon.totalEmissions, 14599.731579);
  } finally {
    SustainabilityAssessment.findOne = originalFindOne;
  }
});

test('recalculating the same business and period updates one current assessment', async () => {
  const first = installMocks();
  try {
    const firstResponse = response();
    await calculateAssessmentForRecord({ businessId: record.businessId, params: { sustainabilityRecordId: record._id } }, firstResponse, (error) => { throw error; });
    first.restore();

    const second = installMocks({ existing: first.stored });
    try {
      const secondResponse = response();
      await calculateAssessmentForRecord({ businessId: record.businessId, params: { sustainabilityRecordId: record._id } }, secondResponse, (error) => { throw error; });
      assert.equal(second.createCount, 0);
      assert.equal(second.updateCount, 1);
      assert.equal(second.stored._id, 'assessment-current');
      assert.equal(second.stored.reportingYear, record.reportingYear);
      assert.equal(second.stored.reportingMonth, record.reportingMonth);
    } finally {
      second.restore();
    }
  } catch (error) {
    first.restore();
    throw error;
  }
});

test('assessment persistence lookup remains business-scoped', async () => {
  const originalFindOne = SustainabilityAssessment.findOne;
  let filter;
  SustainabilityAssessment.findOne = (query) => {
    filter = query;
    return queryResult(null);
  };
  try {
    const res = response();
    await getAssessmentById({ businessId: 'business-a', params: { id: 'assessment-b' } }, res, (error) => { throw error; });
    assert.deepEqual(filter, { _id: 'assessment-b', businessId: 'business-a' });
    assert.equal(res.statusCode, 404);
  } finally {
    SustainabilityAssessment.findOne = originalFindOne;
  }
});

test('POST persistence lookup includes business, record, and reporting period', async () => {
  const mocks = installMocks();
  try {
    const res = response();
    await calculateAssessmentForRecord({ businessId: record.businessId, params: { sustainabilityRecordId: record._id } }, res, (error) => { throw error; });
    assert.deepEqual(mocks.assessmentFilters[0], {
      businessId: record.businessId,
      sustainabilityRecordId: record._id,
      calculationVersion: '1.0'
    });
  } finally {
    mocks.restore();
  }
});

test('concurrent first-time upserts recover from a duplicate-key race', async () => {
  const originalUpsert = SustainabilityAssessment.findOneAndUpdate;
  const recordForUpsert = { _id: 'record-concurrent', reportingMonth: 9, reportingYear: 2026 };
  const assessmentData = { calculationVersion: '1.0', scores: { overall: 50 } };
  let stored = null;
  let firstUpsert = true;

  SustainabilityAssessment.findOneAndUpdate = async (filter, update, options) => {
    if (options.upsert && firstUpsert) {
      firstUpsert = false;
      await new Promise((resolve) => setTimeout(resolve, 5));
      stored = { ...update.$set, _id: 'assessment-concurrent' };
      return stored;
    }
    if (options.upsert) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      throw Object.assign(new Error('duplicate key'), { code: 11000 });
    }
    stored = { ...stored, ...update.$set };
    return stored;
  };

  try {
    const results = await Promise.all([
      upsertAssessment({ businessId: 'business-a', record: recordForUpsert, assessmentData }),
      upsertAssessment({ businessId: 'business-a', record: recordForUpsert, assessmentData })
    ]);
    assert.equal(results[0]._id, 'assessment-concurrent');
    assert.equal(results[1]._id, 'assessment-concurrent');
  } finally {
    SustainabilityAssessment.findOneAndUpdate = originalUpsert;
  }
});
