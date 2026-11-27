const { KNOWLEDGE_CATALOG } = require('../config/knowledgeCatalog');

function tokenize(value) {
  return [...new Set(String(value || '').toLowerCase().match(/[a-z0-9]+/g) || [])];
}

function scoreChunk(query, chunk) {
  const queryTokens = tokenize(query);
  const chunkTokens = new Set(chunk.tokens || tokenize(`${chunk.documentTitle} ${chunk.category} ${chunk.text}`));
  return queryTokens.reduce((score, token) => score + (chunkTokens.has(token) ? 1 : 0), 0);
}

function normalizeKnowledgeDomain(domain) {
  const value = String(domain || '').trim().toLowerCase();
  if (!value) return null;
  if (value === 'both') return 'both';
  if (value === 'government_scheme' || value === 'government_schemes') return 'government_schemes';
  if (value === 'sustainability_guidance' || value === 'sustainability') return 'sustainability';
  return null;
}

function classifyKnowledgeQuery(query) {
  const intents = classifyIntent(query);
  const domain = selectKnowledgeDomain(intents, query);
  return domain || 'general';
}

function classifyIntent(query) {
  const value = String(query || '').toLowerCase();
  const conceptual = /^(what is|what are|explain|define|meaning of)\b/.test(value.trim()) && !/(recommend|scheme|eligib|score|sustainab|energy|carbon|water|waste|efficien|mcdm|bwm|entropy|government|program|criteria|decision)/.test(value);
  const eligibility = /(eligib|not eligible|requirements? .*satisfy|requirements? .*meet|qualif|am i .*eligible|which schemes.*eligible|why am i not eligible|am i .*pmegp|am i .*scheme)/.test(value);
  const government = /(scheme|pmegp|zed|champions|subsid|grant|government program|government scheme|msme scheme|benefit|portal|udyam|registration|program(?:me)?s?)/.test(value);
  const score = /(why is .* score|why is .* low|how was .* score calculated|how was .* mcdm .* calculated|explain my score|score explanation|my sustainability score|sustainability score|score is [0-9]|score of [0-9]|mcdm score|bwm score|final score)/.test(value);
  const recommendation = /(recommend|what should|what can i improve|what improvements should i make|what do i need to improve|what i need to improve|what should i work on|where should i improve|need to improve|actions? should|next steps|improve my .* score|improve .*sustainability|what actions.*take|how can i improve)/.test(value);
  const sustainability = /(energy|carbon|emission|water|waste|recycl|renewable|sustainab|environment|green|efficien|reduce .*consumption|improve .*efficiency|reduce .*waste|reduce .*carbon|improve .*sustainability)/.test(value);
  const intents = [];

  if (eligibility) intents.push('eligibility');
  if (government && !eligibility) intents.push('government_scheme');
  if (score) intents.push('score_explanation');
  if (recommendation && !conceptual) intents.push('recommendation');
  if (sustainability && !conceptual) intents.push('sustainability');
  return intents.length ? intents : ['general'];
}

function selectKnowledgeDomain(intents = [], query = '') {
  const normalized = Array.isArray(intents) ? intents : [];
  const hasGovernment = normalized.includes('government_scheme') || normalized.includes('eligibility');
  const hasSustainability = normalized.includes('sustainability') || normalized.includes('recommendation') || normalized.includes('score_explanation');
  if (hasGovernment && hasSustainability) return 'both';
  if (hasGovernment) return 'government_schemes';
  if (hasSustainability) return 'sustainability';
  if (normalized.includes('general')) {
    const lower = String(query).toLowerCase();
    if (/(sustainab|energy|carbon|emission|water|waste|recycl|renewable|environment|green|efficien)/.test(lower)) return 'sustainability';
    if (/(scheme|pmegp|zed|champions|subsid|grant|government|udyam|portal|program(?:me)?s?)/.test(lower)) return 'government_schemes';
  }
  return null;
}

async function retrieveKnowledgeFromAtlas({ model, query, domain = classifyKnowledgeQuery(query), limit = 5 } = {}) {
  if (!model || typeof model.aggregate !== 'function') throw Object.assign(new Error('Atlas Vector Search is unavailable.'), { code: 'ATLAS_VECTOR_SEARCH_UNAVAILABLE', status: 503 });
  if (!String(query || '').trim()) throw Object.assign(new Error('A knowledge query is required.'), { code: 'QUERY_REQUIRED', status: 400 });
  const normalizedDomain = normalizeKnowledgeDomain(domain);
  if (normalizedDomain === null && domain !== 'both') {
    throw Object.assign(new Error('A supported knowledge domain is required.'), { code: 'INVALID_DOMAIN', status: 400 });
  }
  const filter = normalizedDomain === 'both' ? undefined : { domain: { $eq: normalizedDomain } };
  const vectorStage = {
    $vectorSearch: {
      index: process.env.MONGODB_VECTOR_INDEX || 'autoembed_index',
      path: 'text',
      query: { text: query },
      model: process.env.MONGODB_EMBEDDING_MODEL || 'voyage-4',
      numCandidates: Math.max(limit * 10, 50),
      limit,
      ...(filter ? { filter } : {})
    }
  };
  try {
    return await model.aggregate([
      vectorStage,
      { $addFields: { relevanceScore: { $meta: 'vectorSearchScore' } } },
      { $project: { embedding: 0, tokens: 0 } }
    ]);
  } catch (error) {
    throw Object.assign(new Error('Atlas Vector Search query failed.'), { code: 'ATLAS_VECTOR_SEARCH_FAILED', status: 503, cause: error });
  }
}

function buildGroundedAnswer({ question, business, assessment, mcdm, recommendations, schemes, sources }) {
  if (!sources.length) return { answer: "I couldn't find sufficient information in the current knowledge base to answer this reliably.", llmStatus: 'unavailable' };
  const period = assessment?.reportingYear && assessment?.reportingMonth ? `${assessment.reportingYear}-${String(assessment.reportingMonth).padStart(2, '0')}` : 'the latest available period';
  const priority = Array.isArray(mcdm?.priorityAreas) && mcdm.priorityAreas.length ? mcdm.priorityAreas.join(', ') : 'the stored MCDM criterion weights';
  const actions = Array.isArray(recommendations) && recommendations.length ? recommendations.slice(0, 3).map((item) => item.title).join('; ') : 'no stored rule-based actions for this period';
  const schemeSummary = Array.isArray(schemes) && schemes.length ? schemes.map((item) => `${item.schemeName}: ${item.status}`).join('; ') : 'no scheme evaluation is stored for this period';
  return {
    answer: `This grounded assistant response uses your ${business?.businessName || 'business'} context for ${period}. The current decision-support priorities are ${priority}. The recommendation engine has identified: ${actions}. Government scheme results currently show: ${schemeSummary}. The retrieved guidance supports reviewing the cited actions and checking each official source for current requirements. The configured LLM explanation provider is not available, so this is a deterministic source-grounded summary rather than an LLM-generated answer.`,
    llmStatus: 'unavailable'
  };
}

function catalogChunks() {
  return KNOWLEDGE_CATALOG.map((chunk) => ({ ...chunk, domain: chunk.domain || (chunk.category === 'government_schemes' ? 'government_schemes' : 'sustainability'), pipeline: chunk.pipeline || (chunk.category === 'government_schemes' ? 'government_scheme' : 'sustainability_guidance'), sourceUrl: chunk.sourceUrl || chunk.source }));
}

module.exports = { tokenize, classifyKnowledgeQuery, classifyIntent, selectKnowledgeDomain, retrieveKnowledgeFromAtlas, buildGroundedAnswer, catalogChunks, normalizeKnowledgeDomain };
