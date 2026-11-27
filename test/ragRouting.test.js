const test = require('node:test');
const assert = require('node:assert/strict');

const Business = require('../models/Business');
const SustainabilityRecord = require('../models/SustainabilityRecord');
const SustainabilityAssessment = require('../backend/models/SustainabilityAssessment');
const McdmAssessment = require('../backend/models/McdmAssessment');
const RecommendationResult = require('../backend/models/RecommendationResult');
const SchemeEligibilityResult = require('../backend/models/SchemeEligibilityResult');
const KnowledgeChunk = require('../backend/models/KnowledgeChunk');
const RagInteraction = require('../backend/models/RagInteraction');
const { queryKnowledge } = require('../backend/controllers/ragController');

function query(value) {
  return { sort() { return this; }, lean: async () => value };
}

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function installContextMocks() {
  const originals = {
    businessFindById: Business.findById,
    recordFindOne: SustainabilityRecord.findOne,
    assessmentFindOne: SustainabilityAssessment.findOne,
    mcdmFindOne: McdmAssessment.findOne,
    recommendationFindOne: RecommendationResult.findOne,
    schemeFind: SchemeEligibilityResult.find,
    knowledgeAggregate: KnowledgeChunk.aggregate,
    interactionCreate: RagInteraction.create,
    fetch: global.fetch
  };
  const record = { _id: 'record-current', reportingMonth: 9, reportingYear: 2026 };
  const assessment = { _id: 'assessment-current', scores: { overall: 53.2 }, reportingMonth: 9, reportingYear: 2026 };
  const mcdm = { _id: 'mcdm-current', finalScore: 53.2, priorityAreas: ['water'] };
  const recommendations = { recommendations: [{ title: 'Reduce water intensity' }] };
  let vectorPipeline;
  let prompt;

  Business.findById = () => ({ lean: async () => ({ businessName: 'DairyForm', industry: 'Dairy', msmeCategory: 'Small' }) });
  SustainabilityRecord.findOne = () => query(record);
  SustainabilityAssessment.findOne = () => query(assessment);
  McdmAssessment.findOne = () => ({ lean: async () => mcdm });
  RecommendationResult.findOne = () => ({ lean: async () => recommendations });
  SchemeEligibilityResult.find = () => ({ lean: async () => [{ schemeKey: 'PMEGP', status: 'VERIFY' }] });
  KnowledgeChunk.aggregate = (pipeline) => {
    vectorPipeline = pipeline;
    return { then(resolve) { resolve([{ _id: 'source-1', text: 'Water efficiency guidance.', documentTitle: 'Water guide', source: 'Official source', domain: 'sustainability', pipeline: 'sustainability_guidance' }]); } };
  };
  RagInteraction.create = async (payload) => ({ _id: 'interaction-1', ...payload });
  global.fetch = async (url, options) => {
    prompt = JSON.parse(options.body).contents[0].parts[0].text;
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Focused answer.' }] } }] }) };
  };

  return {
    get vectorPipeline() { return vectorPipeline; },
    get prompt() { return prompt; },
    restore() {
      Business.findById = originals.businessFindById;
      SustainabilityRecord.findOne = originals.recordFindOne;
      SustainabilityAssessment.findOne = originals.assessmentFindOne;
      McdmAssessment.findOne = originals.mcdmFindOne;
      RecommendationResult.findOne = originals.recommendationFindOne;
      SchemeEligibilityResult.find = originals.schemeFind;
      KnowledgeChunk.aggregate = originals.knowledgeAggregate;
      RagInteraction.create = originals.interactionCreate;
      global.fetch = originals.fetch;
    }
  };
}

test('sustainability query selects sustainability evidence without recommendations or schemes', async () => {
  const mocks = installContextMocks();
  const originalProvider = process.env.LLM_PROVIDER;
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'test-only-key';
  try {
    const res = response();
    await queryKnowledge({ businessId: 'business-a', body: { question: 'How can I reduce water consumption?' } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.intent, ['sustainability']);
    assert.equal(res.body.pipeline, 'sustainability_guidance');
    assert.deepEqual(mocks.vectorPipeline[0].$vectorSearch.filter, { domain: { $eq: 'sustainability' } });
    assert.match(mocks.prompt, /INTENT: sustainability/);
    assert.match(mocks.prompt, /"sustainability"/);
    assert.match(mocks.prompt, /"recommendations":\[\]/);
    assert.match(mocks.prompt, /"schemes":\[\]/);
    assert.doesNotMatch(mocks.prompt, /PMEGP|Model 4/);
  } finally {
    mocks.restore();
    if (originalProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = originalProvider;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  }
});

test('recommendation intent answers from persisted Model 4 recommendations even without RAG evidence', async () => {
  const mocks = installContextMocks();
  const originalProvider = process.env.LLM_PROVIDER;
  const originalKey = process.env.GEMINI_API_KEY;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'test-only-key';
  KnowledgeChunk.aggregate = () => ({ then(resolve) { resolve([]); } });
  try {
    const res = response();
    await queryKnowledge({ businessId: 'business-a', body: { question: 'What i need to improve?' } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.intent, ['recommendation']);
    assert.equal(res.body.answer, 'Focused answer.');
    assert.deepEqual(res.body.sources, []);
  } finally {
    mocks.restore();
    if (originalProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = originalProvider;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  }
});

test('multi-intent query selects only sustainability and government domains', () => {
  const { classifyIntent, selectKnowledgeDomain } = require('../backend/engines/knowledgeEngine');
  const intents = classifyIntent('How can I reduce water consumption and what government scheme can help me?');
  assert.deepEqual(intents, ['government_scheme', 'sustainability']);
  assert.equal(selectKnowledgeDomain(intents), 'both');
});
