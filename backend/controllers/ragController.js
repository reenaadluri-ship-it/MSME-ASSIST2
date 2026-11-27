const Business = require('../../models/Business');
const KnowledgeChunk = require('../models/KnowledgeChunk');
const RagInteraction = require('../models/RagInteraction');
const { classifyIntent, selectKnowledgeDomain, retrieveKnowledgeFromAtlas, normalizeKnowledgeDomain, buildGroundedAnswer, catalogChunks } = require('../engines/knowledgeEngine');
const { generateGroundedExplanation } = require('../engines/llmEngine');
const { latestContext } = require('./schemeController');
const SchemeEligibilityResult = require('../models/SchemeEligibilityResult');
const { buildKnowledgeChunks } = require('../engines/documentIngestionEngine');

function validateMetadata(body = {}) {
  const domain = String(body.domain || '').trim();
  const pipeline = String(body.pipeline || '').trim();
  if (!['government_schemes', 'sustainability'].includes(domain)) throw Object.assign(new Error('domain must be government_schemes or sustainability.'), { status: 400, code: 'INVALID_DOMAIN' });
  const expectedPipeline = domain === 'government_schemes' ? 'government_scheme' : 'sustainability_guidance';
  if (pipeline !== expectedPipeline) throw Object.assign(new Error(`pipeline must be ${expectedPipeline} for ${domain}.`), { status: 400, code: 'INVALID_PIPELINE' });
  if (!String(body.documentTitle || '').trim() || !String(body.source || '').trim()) throw Object.assign(new Error('documentTitle and source are required.'), { status: 400, code: 'DOCUMENT_METADATA_REQUIRED' });
  return { ...body, domain, pipeline, documentTitle: String(body.documentTitle).trim(), source: String(body.source).trim() };
}

async function ingestDocument(req, res, next) {
  try {
    if (!req.file || req.file.mimetype !== 'application/pdf') return res.status(400).json({ success: false, error: { code: 'PDF_REQUIRED', message: 'Upload a PDF document.' } });
    const metadata = validateMetadata(req.body);
    const documentId = metadata.documentId || metadata.sourceUrl || metadata.source;
    const existing = await KnowledgeChunk.exists({ documentId });
    if (existing) return res.status(409).json({ success: false, error: { code: 'DOCUMENT_ALREADY_INGESTED', message: 'A document with this identity already exists.', documentId } });
    const chunks = await buildKnowledgeChunks(req.file.buffer, { ...metadata, documentId });
    if (!chunks.length) return res.status(422).json({ success: false, error: { code: 'NO_TEXT_CHUNKS', message: 'PDF contains no extractable text; OCR is required.' } });
    const inserted = await KnowledgeChunk.insertMany(chunks, { ordered: true });
    return res.status(201).json({ success: true, documentId, chunkCount: inserted.length, chunks: inserted.map((chunk) => ({ id: chunk._id, documentId: chunk.documentId, page: chunk.page, section: chunk.section, domain: chunk.domain, pipeline: chunk.pipeline })) });
  } catch (error) { return next(error); }
}

async function queryKnowledge(req, res, next) {
  try {
    const question = String(req.body.question || req.body.query || '').trim();
    if (!question) return res.status(400).json({ success: false, error: { code: 'QUESTION_REQUIRED', message: 'Ask a sustainability or government-support question.' } });
    const requestedDomain = normalizeKnowledgeDomain(req.body.domain);
    const intents = classifyIntent(question);
    const selectedDomain = requestedDomain || selectKnowledgeDomain(intents, question);
    const pipeline = selectedDomain === 'government_schemes' ? 'government_scheme' : selectedDomain === 'sustainability' ? 'sustainability_guidance' : selectedDomain === 'both' ? 'both' : null;
    const needsBusinessContext = intents.some((intent) => ['sustainability', 'eligibility', 'recommendation', 'score_explanation'].includes(intent));
    const [business, context] = await Promise.all([Business.findById(req.businessId).lean(), needsBusinessContext ? latestContext(req.businessId) : Promise.resolve(null)]);
    if (!business) return res.status(404).json({ success: false, error: { code: 'BUSINESS_NOT_FOUND', message: 'Business profile not found.' } });
    if (requestedDomain && !['government_schemes', 'sustainability', 'both'].includes(requestedDomain)) return res.status(400).json({ success: false, error: { code: 'INVALID_DOMAIN', message: 'domain must be government_schemes, sustainability, or both.' } });

    // Try Atlas Vector Search first; fall back to local catalog search if not configured
    let sources = [];
    if (selectedDomain) {
      try {
        sources = await retrieveKnowledgeFromAtlas({ model: KnowledgeChunk, query: question, domain: selectedDomain, limit: Number(req.body.limit) || 5 });
      } catch (_atlasErr) {
        // Atlas not configured — use local knowledge catalog scored by keyword matching
        const { catalogChunks } = require('../engines/knowledgeEngine');
        const allChunks = catalogChunks();
        const queryLower = question.toLowerCase();
        const queryWords = queryLower.match(/[a-z0-9]+/g) || [];
        const domainFilter = selectedDomain === 'both' ? null : selectedDomain;
        sources = allChunks
          .filter(c => !domainFilter || c.domain === domainFilter)
          .map(c => {
            const textLower = (c.text + ' ' + c.documentTitle).toLowerCase();
            const score = queryWords.reduce((s, w) => s + (textLower.includes(w) ? 1 : 0), 0);
            return { ...c, relevanceScore: score };
          })
          .filter(c => c.relevanceScore > 0)
          .sort((a, b) => b.relevanceScore - a.relevanceScore)
          .slice(0, 5);
      }
    }
    const schemeResults = intents.includes('eligibility') && context ? await SchemeEligibilityResult.find({ businessId: req.businessId, reportingYear: context.record.reportingYear, reportingMonth: context.record.reportingMonth }).lean() : [];
    const groundedContext = {
      intent: intents,
      business: ['government_scheme', 'eligibility'].some((intent) => intents.includes(intent)) ? { businessName: business.businessName, industry: business.industry, msmeCategory: business.msmeCategory } : business.businessName,
      reportingPeriod: context ? `${context.record.reportingYear}-${String(context.record.reportingMonth).padStart(2, '0')}` : null,
      sustainability: intents.includes('sustainability') ? { record: context?.record || null, assessment: context?.assessment || null } : null,
      scoreExplanation: intents.includes('score_explanation') ? { assessment: context?.assessment || null, mcdm: context?.mcdm || null } : null,
      recommendations: intents.includes('recommendation') ? context?.recommendations?.recommendations || [] : [],
      schemes: intents.includes('eligibility') ? schemeResults.map((item) => ({ schemeKey: item.schemeKey, status: item.status, failedRules: item.failedRules, verificationRequirements: item.verificationRequirements })) : []
    };
    const hasRecommendationContext = intents.includes('recommendation') && Array.isArray(groundedContext.recommendations) && groundedContext.recommendations.length > 0;
    if (!sources.length && !hasRecommendationContext) {
      const answer = 'I could not find sufficient verified information in the connected knowledge sources.';
      const interaction = await RagInteraction.create({ businessId: req.businessId, reportingMonth: context?.record?.reportingMonth, reportingYear: context?.record?.reportingYear, question, answer, llmStatus: 'insufficient_evidence', pipeline: pipeline === 'both' ? 'both' : pipeline || 'none', retrievedChunkIds: [], retrievedSources: [] });
      return res.json({ success: true, answer, llmStatus: 'insufficient_evidence', intent: intents, pipeline, interactionId: interaction._id, sources: [], retrievedChunks: [] });
    }
    const llm = await generateGroundedExplanation({ question, context: groundedContext, sources });
    // If LLM is unavailable or not configured, use deterministic fallback instead of throwing
    let finalAnswer, llmStatus;
    if (llm.answer) {
      finalAnswer = llm.answer;
      llmStatus  = llm.status;
    } else {
      // Deterministic fallback using buildGroundedAnswer — works without any API key
      const fallback = buildGroundedAnswer({
        question,
        business,
        assessment: context?.assessment,
        mcdm:       context?.mcdm,
        recommendations: context?.recommendations?.recommendations || [],
        schemes:    [],
        sources
      });
      finalAnswer = fallback.answer;
      llmStatus   = 'unavailable';
    }
    const interaction = await RagInteraction.create({
      businessId: req.businessId,
      reportingMonth: context?.record?.reportingMonth,
      reportingYear: context?.record?.reportingYear,
      question,
      answer: finalAnswer,
      llmStatus,
      pipeline: pipeline || 'none',
      retrievedChunkIds: sources.map((source) => source._id).filter(Boolean),
      retrievedSources: sources.map((source) => ({ documentId: source.documentId, documentTitle: source.documentTitle, page: source.page, section: source.section, source: source.source, sourceUrl: source.sourceUrl || source.source, domain: source.domain, pipeline: source.pipeline, category: source.category }))
    });
    const retrievedChunks = sources.map((source) => ({ id: source._id || null, documentId: source.documentId, documentTitle: source.documentTitle, page: source.page || null, section: source.section || null, source: source.source, sourceUrl: source.sourceUrl || null, issuingAuthority: source.issuingAuthority || null, schemeId: source.schemeId || null, verificationStatus: source.verificationStatus || null, domain: source.domain, pipeline: source.pipeline, category: source.category, relevanceScore: source.relevanceScore ?? null }));
    return res.json({ success: true, answer: finalAnswer, llmStatus, intent: intents, pipeline, interactionId: interaction._id, sources: retrievedChunks, retrievedChunks });
  } catch (error) { return next(error); }
}

async function listInteractions(req, res, next) {
  try { return res.json({ interactions: await RagInteraction.find({ businessId: req.businessId }).sort({ createdAt: -1 }).limit(50).lean() }); } catch (error) { return next(error); }
}

async function searchKnowledge(req, res, next) {
  try {
    const query = String(req.query.q || '').trim();
    if (!query) return res.status(400).json({ success: false, error: { code: 'QUERY_REQUIRED', message: 'Provide a knowledge search query.' } });
    const requestedDomain = req.query.domain;
    const selectedDomain = normalizeKnowledgeDomain(requestedDomain) || classifyKnowledgeQuery(query);
    const domain = selectedDomain === 'government_schemes' ? 'government_scheme' : selectedDomain === 'sustainability' ? 'sustainability_guidance' : selectedDomain === 'both' ? 'both' : null;
    const sources = domain ? await retrieveKnowledgeFromAtlas({ model: KnowledgeChunk, query, domain: selectedDomain, limit: Number(req.query.limit) || 5 }) : [];
    return res.json({ domain, results: sources.map((chunk) => ({ id: chunk._id, text: chunk.text, documentTitle: chunk.documentTitle, category: chunk.category, source: chunk.source, sourceUrl: chunk.sourceUrl || null, issuingAuthority: chunk.issuingAuthority || null, documentId: chunk.documentId, page: chunk.page || null, section: chunk.section || null, domain: chunk.domain, pipeline: chunk.pipeline, relevanceScore: chunk.relevanceScore ?? null })) });
  } catch (error) { return next(error); }
}

module.exports = { ingestDocument, queryKnowledge, listInteractions, searchKnowledge, validateMetadata, normalizeErrorPayload };

function normalizeErrorPayload({ status, code, message }) {
  return { success: false, error: { code, message } };
}
