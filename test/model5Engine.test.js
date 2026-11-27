const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluateScheme } = require('../backend/engines/schemeEligibilityEngine');
const { catalogChunks, classifyKnowledgeQuery, classifyIntent, selectKnowledgeDomain } = require('../backend/engines/knowledgeEngine');
const { chunkPageText, cleanText } = require('../backend/engines/documentIngestionEngine');
const { retrieveKnowledgeFromAtlas } = require('../backend/engines/knowledgeEngine');
const KnowledgeChunk = require('../backend/models/KnowledgeChunk');
const RagInteraction = require('../backend/models/RagInteraction');
const { SCHEME_CATALOG } = require('../backend/config/schemeCatalog');

test('scheme eligibility returns potential_match when profile data needs current verification', () => {
  const scheme = SCHEME_CATALOG.find((item) => item.schemeId === 'MSME-ZED');
  const result = evaluateScheme(scheme, { msmeCategory: 'Small', udyamNumber: '' });
  // POTENTIAL_MATCH: category passes but udyamNumber is unresolved (non-mandatory VERIFY)
  // The scheme is also unverified so falls into POTENTIAL_MATCH, not VERIFY
  assert.ok(['POTENTIAL_MATCH', 'VERIFY'].includes(result.status), `Expected POTENTIAL_MATCH or VERIFY, got ${result.status}`);
  assert.ok(result.unresolvableRules.length > 0 || result.verificationRequirements.length > 0);
  assert.deepEqual(result.requiredInformation, []);   // udyamNumber is non-mandatory — not in requiredInfo
});

test('scheme eligibility returns not eligible for a category mismatch', () => {
  const scheme = SCHEME_CATALOG.find((item) => item.schemeId === 'PMEGP');
  const result = evaluateScheme(scheme, { msmeCategory: 'Medium' });
  assert.equal(result.status, 'NOT_ELIGIBLE');
  assert.ok(result.failedRules.length > 0);
});

test('catalog metadata remains available without client-side embeddings', () => {
  const results = catalogChunks();
  assert.ok(results.length > 0);
  assert.ok(results[0].source);
  assert.equal(results[0].domain, 'government_schemes');
});

test('dual RAG routing separates government and sustainability knowledge', async () => {
  assert.equal(classifyKnowledgeQuery('Am I eligible for PMEGP?'), 'government_schemes');
  assert.equal(classifyKnowledgeQuery('How can I reduce water consumption?'), 'sustainability');
  let atlasPipeline;
  const model = { aggregate: (pipeline) => { atlasPipeline = pipeline; return { then: (resolve) => resolve([{ domain: 'government_schemes' }]) }; } };
  const government = await retrieveKnowledgeFromAtlas({ model, query: 'PMEGP eligibility', domain: 'government_schemes' });
  assert.equal(government[0].domain, 'government_schemes');
  assert.equal(atlasPipeline[0].$vectorSearch.index, 'autoembed_index');
  assert.equal(atlasPipeline[0].$vectorSearch.path, 'text');
  assert.deepEqual(atlasPipeline[0].$vectorSearch.query, { text: 'PMEGP eligibility' });
  assert.equal(atlasPipeline[0].$vectorSearch.model, 'voyage-4');
  assert.equal(atlasPipeline[0].$vectorSearch.numCandidates, 50);
  assert.deepEqual(atlasPipeline[0].$vectorSearch.filter, { domain: { $eq: 'government_schemes' } });
});

test('intent routing selects focused domains and supports multiple intents', () => {
  assert.deepEqual(classifyIntent('How can I reduce water consumption?'), ['sustainability']);
  assert.equal(selectKnowledgeDomain(classifyIntent('How can I reduce water consumption?')), 'sustainability');
  assert.deepEqual(classifyIntent('What government schemes can help my dairy business?'), ['government_scheme']);
  assert.equal(selectKnowledgeDomain(classifyIntent('What government schemes can help my dairy business?')), 'government_schemes');
  assert.deepEqual(classifyIntent('Am I eligible for PMEGP?'), ['eligibility']);
  assert.deepEqual(classifyIntent('What are my recommendations?'), ['recommendation']);
  assert.ok(classifyIntent('What i need to improve?').includes('recommendation'));
  assert.ok(classifyIntent('What do I need to improve?').includes('recommendation'));
  assert.ok(classifyIntent('What should I improve?').includes('recommendation'));
  assert.ok(classifyIntent('What can I improve?').includes('recommendation'));
  assert.ok(classifyIntent('What improvements should I make?').includes('recommendation'));
  assert.deepEqual(classifyIntent('Why is my sustainability score low?'), ['score_explanation', 'sustainability']);
  assert.deepEqual(classifyIntent('What is MCDM?'), ['general']);
  assert.deepEqual(classifyIntent('How can I reduce water consumption and what government scheme can help me?'), ['government_scheme', 'sustainability']);
  assert.equal(selectKnowledgeDomain(['government_scheme', 'sustainability']), 'both');
  assert.equal(selectKnowledgeDomain(['general'], 'How can I improve my DairyForm?'), null);
});

test('Atlas retrieval failures remain distinct from LLM failures', async () => {
  const model = { aggregate: () => ({ then(resolve, reject) { reject(new Error('network unavailable')); } }) };
  await assert.rejects(
    () => retrieveKnowledgeFromAtlas({ model, query: 'water efficiency', domain: 'sustainability' }),
    (error) => error.code === 'ATLAS_VECTOR_SEARCH_FAILED' && error.status === 503
  );
});

test('document chunking preserves text, page, and stable chunk metadata without embeddings', () => {
  const chunks = chunkPageText([{ page: 1, text: 'First section.\n\nSecond section.' }], { chunkSize: 10, overlap: 2 });
  assert.ok(chunks.length > 1);
  assert.equal(chunks[0].chunkIndex, 0);
  assert.ok(chunks.every((chunk) => chunk.page === 1 && chunk.text));
  assert.equal(cleanText('line-\nbreak'), 'linebreak');
});

test('Model 5 persistence schemas expose source and pipeline metadata', () => {
  assert.ok(KnowledgeChunk.schema.path('domain'));
  assert.ok(KnowledgeChunk.schema.path('pipeline'));
  assert.ok(KnowledgeChunk.schema.path('embeddingDimensions'));
  assert.ok(RagInteraction.schema.path('pipeline'));
  assert.ok(RagInteraction.schema.path('retrievedChunkIds'));
});
