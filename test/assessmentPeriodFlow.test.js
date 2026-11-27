const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadAssessmentContext() {
  const source = `${fs.readFileSync(require.resolve('../app.js'), 'utf8')}\nthis.assessmentContext = assessmentContext;`;
  const context = {
    console,
    document: { addEventListener() {}, querySelector() { return { innerHTML: '', addEventListener() {}, classList: { toggle() {} } }; }, querySelectorAll() { return []; } },
    window: { addEventListener() {} },
    location: { hash: '' },
    fetch: async () => ({ ok: false, status: 401, async json() { return {}; } })
  };
  vm.runInNewContext(source, context);
  return context.assessmentContext;
}

const assessmentContext = loadAssessmentContext();
const august = { _id: 'august-record', reportingMonth: 8, reportingYear: 2026, energy: { electricityConsumption: 100 } };
const september = { _id: 'september-record', reportingMonth: 9, reportingYear: 2026, energy: { electricityConsumption: 200 } };
const augustAssessment = { _id: 'august-assessment', sustainabilityRecordId: august._id };
const septemberAssessment = { _id: 'september-assessment', sustainabilityRecordId: september._id };

 test('selected August routes to the August assessment context', () => {
  const context = assessmentContext([august, september], [augustAssessment, septemberAssessment], august._id);
  assert.equal(context.record._id, august._id);
  assert.equal(context.assessment._id, augustAssessment._id);
});

test('selected September routes to the September assessment context', () => {
  const context = assessmentContext([august, september], [augustAssessment, septemberAssessment], september._id);
  assert.equal(context.record._id, september._id);
  assert.equal(context.assessment._id, septemberAssessment._id);
});

test('each selected period retains its own sustainability data', () => {
  const augustContext = assessmentContext([august, september], [], august._id);
  const septemberContext = assessmentContext([august, september], [], september._id);
  assert.equal(augustContext.record.energy.electricityConsumption, 100);
  assert.equal(septemberContext.record.energy.electricityConsumption, 200);
});

test('missing requested record does not fall back to another period', () => {
  const context = assessmentContext([september], [septemberAssessment], august._id);
  assert.equal(context.record, null);
  assert.equal(context.assessment, null);
});

const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const { calculateAssessmentForRecord } = require('../backend/controllers/assessmentController');

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function fixture(id, month, electricityConsumption) {
  return {
    _id: id,
    businessId: 'business-a',
    reportingMonth: month,
    reportingYear: 2026,
    energy: { electricityConsumption, diesel: 0, petrol: 0, lpg: 0, naturalGas: 0, renewableElectricity: 0 },
    production: { productionQuantity: 100 },
    water: { freshwater: 100, recycledWater: 0, waterConsumption: 100, waterDischarge: 0, rainwaterHarvesting: 0 },
    waste: { totalWaste: 10, recycled: 5, reused: 0, composted: 0, landfilled: 5, incinerated: 0, hazardousWaste: 0, nonHazardousWaste: 10 },
    greenPractices: { solarEnergy: false, energyEfficientEquipment: false, wasteSegregation: true, waterReuse: false, environmentalMonitoring: false, greenCertification: false },
    toObject() { return this; }
  };
}

test('backend calculates the selected record and keeps periods isolated', async () => {
  const records = [fixture('august-record', 8, 100), fixture('september-record', 9, 200)];
  const originalFindOne = SustainabilityRecord.findOne;
  const originalUpsert = SustainabilityAssessment.findOneAndUpdate;
  const requestedIds = [];
  const persisted = [];
  SustainabilityRecord.findOne = async (filter) => {
    requestedIds.push(filter._id);
    return records.find((record) => record._id === filter._id && record.businessId === filter.businessId) || null;
  };
  SustainabilityAssessment.findOneAndUpdate = async (filter, update) => {
    persisted.push({ filter, assessment: update.$set });
    return { _id: `${filter.sustainabilityRecordId}-assessment`, ...update.$set };
  };
  try {
    const augustResponse = response();
    await calculateAssessmentForRecord({ businessId: 'business-a', params: { sustainabilityRecordId: 'august-record' } }, augustResponse, (error) => { throw error; });
    const septemberResponse = response();
    await calculateAssessmentForRecord({ businessId: 'business-a', params: { sustainabilityRecordId: 'september-record' } }, septemberResponse, (error) => { throw error; });
    assert.deepEqual(requestedIds, ['august-record', 'september-record']);
    assert.deepEqual(persisted.map(({ filter }) => filter.sustainabilityRecordId), ['august-record', 'september-record']);
    assert.equal(persisted[0].assessment.reportingMonth, 8);
    assert.equal(persisted[1].assessment.reportingMonth, 9);
    assert.notEqual(persisted[0].assessment.energy.totalEnergy, persisted[1].assessment.energy.totalEnergy);
  } finally {
    SustainabilityRecord.findOne = originalFindOne;
    SustainabilityAssessment.findOneAndUpdate = originalUpsert;
  }
});

test('backend rejects a record owned by another business', async () => {
  const originalFindOne = SustainabilityRecord.findOne;
  SustainabilityRecord.findOne = async () => null;
  try {
    const res = response();
    await calculateAssessmentForRecord({ businessId: 'business-a', params: { sustainabilityRecordId: 'business-b-record' } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 404);
    assert.equal(res.body.message, 'Sustainability record not found.');
  } finally {
    SustainabilityRecord.findOne = originalFindOne;
  }
});
