const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluateScheme } = require('../backend/engines/schemeEligibilityEngine');
const { generateGroundedExplanation } = require('../backend/engines/llmEngine');
const { SCHEME_CATALOG } = require('../backend/config/schemeCatalog');

test('unknown eligibility criteria become needs_information or potential_match, not passes', () => {
  const scheme = SCHEME_CATALOG.find((item) => item.schemeId === 'PMEGP');
  const result = evaluateScheme(scheme, { msmeCategory: 'Micro' });
  // businessStage is null/missing → NEEDS_INFORMATION (mandatory rule cannot be evaluated)
  // UNKNOWN businessAge → VERIFY (also mandatory → goes into POTENTIAL_MATCH)
  assert.ok(['NEEDS_INFORMATION', 'POTENTIAL_MATCH'].includes(result.status),
    `Expected NEEDS_INFORMATION or POTENTIAL_MATCH, got ${result.status}`);
  assert.equal(result.failedCriteria.length, 0);   // nothing hard-fails
});

test('LLM explanation is unavailable without a secret and cannot calculate eligibility', async () => {
  const previousProvider = process.env.LLM_PROVIDER;
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.LLM_PROVIDER = 'gemini';
  delete process.env.GEMINI_API_KEY;
  try {
    const result = await generateGroundedExplanation({ question: 'Am I eligible?', context: { eligibilityStatus: 'VERIFY' }, sources: [] });
    assert.equal(result.status, 'unavailable');
    assert.equal(result.answer, null);
    assert.equal(result.error.code, 'LLM_NOT_CONFIGURED');
    assert.ok(result.error.message.toLowerCase().includes('gemini'));
  } finally {
    if (previousProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = previousProvider;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test('LLM prompt contains retrieved evidence and source metadata', async () => {
  const previousProvider = process.env.LLM_PROVIDER;
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = global.fetch;
  let request;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'test-only-key';
  global.fetch = async (url, options) => {
    request = { url, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Answer [1].' }] } }] }) };
  };
  try {
    const { generateGroundedExplanation } = require('../backend/engines/llmEngine');
    const result = await generateGroundedExplanation({
      question: 'What does the source say?',
      context: { eligibilityStatus: 'VERIFY' },
      sources: [{ text: 'Retrieved fact.', documentTitle: 'Official PDF', source: 'Official source', sourceUrl: 'https://official.example/source.pdf', issuingAuthority: 'Government authority', page: 12, section: 'Section A', domain: 'government_schemes', verificationStatus: 'verified' }]
    });
    assert.equal(result.status, 'available');
    assert.equal(result.model, 'gemini-1.5-flash');
    assert.match(request.body.contents[0].parts[0].text, /Retrieved fact/);
    assert.match(request.body.contents[0].parts[0].text, /Answer using only the supplied retrieved evidence and verified system context/i);
    assert.match(request.body.contents[0].parts[0].text, /page.*12/i);
    assert.doesNotMatch(JSON.stringify(request.body), /test-only-key/);
  } finally {
    global.fetch = previousFetch;
    if (previousProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = previousProvider;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test('provider HTTP failures preserve safe LLM diagnostics without provider response data', async () => {
  const previousProvider = process.env.LLM_PROVIDER;
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = global.fetch;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'test-only-key';
  try {
    const cases = [[400, 'invalid_request'], [401, 'authentication'], [403, 'authorization'], [404, 'not_found'], [429, 'rate_limit'], [503, 'service_unavailable']];
    for (const [status, category] of cases) {
      global.fetch = async () => ({ ok: false, status, json: async () => ({ error: { message: 'secret provider body', authorization: 'Bearer secret' } }) });
      const result = await generateGroundedExplanation({ question: 'Explain my score.', context: { intent: ['score_explanation'] }, sources: [{ text: 'Verified score evidence.' }] });
      assert.deepEqual(result, { status: 'unavailable', answer: null, error: { code: 'LLM_REQUEST_FAILED', message: 'Grounded LLM service returned an error.', details: { provider: 'gemini', httpStatus: status, category } } });
      assert.doesNotMatch(JSON.stringify(result), /test-only-key|secret provider body|Bearer secret/i);
    }
  } finally {
    global.fetch = previousFetch;
    if (previousProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = previousProvider;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});

test('provider network and timeout failures expose safe categories only', async () => {
  const previousProvider = process.env.LLM_PROVIDER;
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = global.fetch;
  process.env.LLM_PROVIDER = 'gemini';
  process.env.GEMINI_API_KEY = 'test-only-key';
  try {
    for (const error of [new Error('network secret'), Object.assign(new Error('timeout secret'), { name: 'AbortError' })]) {
      global.fetch = async () => { throw error; };
      const result = await generateGroundedExplanation({ question: 'Explain my score.', context: { intent: ['score_explanation'] }, sources: [{ text: 'Verified score evidence.' }] });
      assert.equal(result.error.code, 'LLM_REQUEST_FAILED');
      assert.equal(result.error.details.provider, 'gemini');
      assert.equal(result.error.details.category, error.name === 'AbortError' ? 'timeout' : 'network_error');
      assert.doesNotMatch(JSON.stringify(result), /test-only-key|network secret|timeout secret/i);
    }
  } finally {
    global.fetch = previousFetch;
    if (previousProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = previousProvider;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});