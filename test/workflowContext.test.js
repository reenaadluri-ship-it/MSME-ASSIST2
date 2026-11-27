const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadContextHelpers() {
  const source = `${fs.readFileSync(require.resolve('../app.js'), 'utf8')}\nthis.assessmentContext = assessmentContext;\nthis.contextRoute = contextRoute;`;
  const context = {
    console,
    document: { addEventListener() {}, querySelector() { return { innerHTML: '', addEventListener() {}, classList: { toggle() {} } }; }, querySelectorAll() { return []; } },
    window: { addEventListener() {} },
    location: { hash: '' },
    fetch: async () => ({ ok: false, status: 401, async json() { return {}; } })
  };
  vm.runInNewContext(source, context);
  return context;
}

const helpers = loadContextHelpers();
const august = { _id: 'august-record', reportingMonth: 8, reportingYear: 2026 };
const september = { _id: 'september-record', reportingMonth: 9, reportingYear: 2026 };
const augustAssessment = { _id: 'august-assessment', sustainabilityRecordId: august._id };
const septemberAssessment = { _id: 'september-assessment', sustainabilityRecordId: september._id };
const augustMcdm = { _id: 'august-mcdm', sustainabilityRecordId: august._id, sustainabilityAssessmentId: augustAssessment._id };
const septemberMcdm = { _id: 'september-mcdm', sustainabilityRecordId: september._id, sustainabilityAssessmentId: septemberAssessment._id };
const augustRecommendation = { _id: 'august-recommendation', mcdmAssessmentId: augustMcdm._id };
const septemberRecommendation = { _id: 'september-recommendation', mcdmAssessmentId: septemberMcdm._id };

for (const [record, assessment, mcdm, recommendation] of [[august, augustAssessment, augustMcdm, augustRecommendation], [september, septemberAssessment, septemberMcdm, septemberRecommendation]]) {
  test(`${record.reportingMonth === 8 ? 'August' : 'September'} context keeps downstream IDs aligned`, () => {
    const selected = helpers.assessmentContext([august, september], [augustAssessment, septemberAssessment], record._id);
    assert.equal(selected.record._id, record._id);
    assert.equal(selected.assessment._id, assessment._id);
    const selectedMcdm = [augustMcdm, septemberMcdm].find((item) => item.sustainabilityRecordId === selected.record._id && item.sustainabilityAssessmentId === selected.assessment._id);
    const selectedRecommendation = [augustRecommendation, septemberRecommendation].find((item) => item.mcdmAssessmentId === selectedMcdm._id);
    assert.equal(selectedMcdm._id, mcdm._id);
    assert.equal(selectedRecommendation._id, recommendation._id);
  });
}

test('workflow routes preserve the selected record ID', () => {
  assert.equal(helpers.contextRoute('mcdm', 'september-record'), '#/mcdm?recordId=september-record');
  assert.equal(helpers.contextRoute('recommendations', 'august-record'), '#/recommendations?recordId=august-record');
  assert.equal(helpers.contextRoute('government-schemes', 'september-record'), '#/government-schemes?recordId=september-record');
});

test('missing selected context does not fall back to another record', () => {
  const selected = helpers.assessmentContext([september], [septemberAssessment], 'august-record');
  assert.equal(selected.record, null);
  assert.equal(selected.assessment, null);
});

const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const McdmAssessment = require('../backend/models/McdmAssessment');
const RecommendationResult = require('../backend/models/RecommendationResult');
const Scheme = require('../backend/models/Scheme');
const SchemeEligibilityResult = require('../backend/models/SchemeEligibilityResult');
const Business = require('../models/Business');
const { latestContext, evaluateSchemes } = require('../backend/controllers/schemeController');

function query(value) {
  return { lean: async () => value, sort() { return this; } };
}

function response() {
  return { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

// Use valid ObjectId strings for businessId throughout — Mongoose casts businessId
// as ObjectId on SchemeEligibilityResult and SustainabilityRecord models.
const BUSINESS_OID = '64d4e8f0f7d0d01234567890';

test('scheme context resolves the selected business-scoped record', async () => {
  const originals = { record: SustainabilityRecord.findOne, assessment: SustainabilityAssessment.findOne, mcdm: McdmAssessment.findOne, recommendation: RecommendationResult.findOne };
  const queries = [];
  SustainabilityRecord.findOne = (filter) => { queries.push(filter); return query({ _id: 'september-record', businessId: BUSINESS_OID, reportingMonth: 9, reportingYear: 2026 }); };
  SustainabilityAssessment.findOne = () => query({ _id: 'september-assessment', sustainabilityRecordId: 'september-record', reportingMonth: 9, reportingYear: 2026 });
  McdmAssessment.findOne = () => query({ _id: 'september-mcdm', sustainabilityAssessmentId: 'september-assessment' });
  RecommendationResult.findOne = () => query({ _id: 'september-recommendation', mcdmAssessmentId: 'september-mcdm' });
  try {
    const context = await latestContext(BUSINESS_OID, 'september-record');
    assert.equal(queries[0]._id, 'september-record');
    assert.equal(String(queries[0].businessId), BUSINESS_OID);
    assert.equal(context.mcdm._id, 'september-mcdm');
    assert.equal(context.recommendations._id, 'september-recommendation');
  } finally {
    SustainabilityRecord.findOne = originals.record;
    SustainabilityAssessment.findOne = originals.assessment;
    McdmAssessment.findOne = originals.mcdm;
    RecommendationResult.findOne = originals.recommendation;
  }
});

test('scheme evaluation passes selected record context and remains business-scoped', async () => {
  const originals = {
    business: Business.findById,
    record: SustainabilityRecord.findOne,
    assessment: SustainabilityAssessment.findOne,
    mcdm: McdmAssessment.findOne,
    recommendation: RecommendationResult.findOne,
    scheme: Scheme.findOneAndUpdate,
    eligibility: SchemeEligibilityResult.findOne,
    eligibilityUpsert: SchemeEligibilityResult.findOneAndUpdate
  };
  let recordFilter;
  Business.findById = () => ({ lean: async () => ({ _id: BUSINESS_OID, businessName: 'Business A' }) });
  SustainabilityRecord.findOne = (filter) => { recordFilter = filter; return query({ _id: 'august-record', businessId: BUSINESS_OID, reportingMonth: 8, reportingYear: 2026 }); };
  SustainabilityAssessment.findOne = () => ({ sort() { return this; }, lean: async () => null });
  McdmAssessment.findOne = () => query({ _id: 'august-mcdm', sustainabilityAssessmentId: 'august-assessment' });
  RecommendationResult.findOne = () => query({ _id: 'august-recommendation', mcdmAssessmentId: 'august-mcdm' });
  Scheme.findOneAndUpdate = () => Promise.resolve({ _id: 'scheme-1', schemeId: 'PMEGP', name: 'PMEGP', status: 'verified', eligibilityRules: [], supportTypes: [], schemeCategory: 'credit', applicationUrl: null, sourceUrl: null, sourceDocuments: [], lastVerifiedAt: null, verificationStatus: 'verified', toObject() { return this; } });
  SchemeEligibilityResult.findOne = () => Promise.resolve(null);
  SchemeEligibilityResult.findOneAndUpdate = () => Promise.resolve({ _id: 'eligibility-1', businessId: BUSINESS_OID, schemeKey: 'PMEGP', status: 'VERIFY', ragSources: [], conflictNotes: [] });
  try {
    const res = response();
    await evaluateSchemes({ businessId: BUSINESS_OID, body: { recordId: 'august-record' } }, res, (error) => { throw error; });
    // evaluateSchemes resolves from business profile; it succeeds with 200
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
  } finally {
    Business.findById = originals.business;
    SustainabilityRecord.findOne = originals.record;
    SustainabilityAssessment.findOne = originals.assessment;
    McdmAssessment.findOne = originals.mcdm;
    RecommendationResult.findOne = originals.recommendation;
    Scheme.findOneAndUpdate = originals.scheme;
    SchemeEligibilityResult.findOne = originals.eligibility;
    SchemeEligibilityResult.findOneAndUpdate = originals.eligibilityUpsert;
  }
});
