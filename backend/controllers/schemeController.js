/**
 * schemeController.js  — v2.0
 *
 * Key changes from v1:
 *  - evaluateSchemes() NO LONGER requires sustainability / MCDM / recommendations.
 *    It works directly from the authenticated business profile.
 *  - RAG evidence is retrieved for each recommended scheme via Atlas Vector Search.
 *  - Results are ranked by schemeRankingEngine before being saved and returned.
 *  - New handler: recommendSchemes() — lightweight profile-only recommendation.
 *  - Existing latestContext() kept for use by ragController (no change to that flow).
 *  - Backward-compatible: existing /api/schemes/evaluate, /eligibility, / routes unchanged.
 */

const Business               = require('../../models/Business');
const SustainabilityRecord   = require('../../models/SustainabilityRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');
const McdmAssessment         = require('../models/McdmAssessment');
const RecommendationResult   = require('../models/RecommendationResult');
const Scheme                 = require('../models/Scheme');
const SchemeEligibilityResult = require('../models/SchemeEligibilityResult');
const KnowledgeChunk         = require('../models/KnowledgeChunk');

const { SCHEME_CATALOG }     = require('../config/schemeCatalog');
const { evaluateScheme }     = require('../engines/schemeEligibilityEngine');
const { rankSchemes, filterActiveSchemes } = require('../engines/schemeRankingEngine');
const { retrieveKnowledgeFromAtlas } = require('../engines/knowledgeEngine');

// ── Catalog sync ──────────────────────────────────────────────────────────────

/**
 * Upsert every entry in SCHEME_CATALOG into MongoDB.
 * Existing records are updated; new ones are created.
 * Returns the saved Mongoose documents.
 */
// ── Catalog sync with 10-minute TTL cache ────────────────────────────────────
// Avoids N DB writes on every request — re-syncs at most once per 10 minutes.
let _schemeCache = null;
let _schemeCacheTime = 0;
const SCHEME_CACHE_TTL_MS = 10 * 60 * 1000;

async function syncSchemes() {
  if (_schemeCache && (Date.now() - _schemeCacheTime) < SCHEME_CACHE_TTL_MS) {
    return _schemeCache;
  }
  const results = [];
  for (const source of SCHEME_CATALOG) {
    const saved = await Scheme.findOneAndUpdate(
      { schemeId: source.schemeId },
      source,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    results.push(saved);
  }
  _schemeCache = results;
  _schemeCacheTime = Date.now();
  return results;
}

// ── RAG evidence retrieval ────────────────────────────────────────────────────

/**
 * Retrieve up to `limit` knowledge chunks relevant to a scheme name/ID.
 * Silently returns [] if Atlas Vector Search is unavailable or unconfigured.
 */
async function fetchRagEvidence(schemeNameOrQuery, limit = 3) {
  try {
    return await retrieveKnowledgeFromAtlas({
      model: KnowledgeChunk,
      query: schemeNameOrQuery,
      domain: 'government_schemes',
      limit
    });
  } catch {
    return [];
  }
}

// ── Persist eligibility result ─────────────────────────────────────────────────

async function persistResult(businessId, scheme, evalResult, ragSources, period) {
  const payload = {
    businessId,
    schemeId:    scheme._id,
    schemeKey:   scheme.schemeId,
    reportingMonth: period?.reportingMonth ?? null,
    reportingYear:  period?.reportingYear  ?? null,
    status:      evalResult.status,
    eligibilityScore:  evalResult.eligibilityScore  ?? null,
    relevanceScore:    evalResult.relevanceScore     ?? null,
    combinedScore:     evalResult.combinedScore      ?? null,
    matchedRules:           evalResult.matchedRules           ?? [],
    failedRules:            evalResult.failedRules             ?? [],
    unresolvableRules:      evalResult.unresolvableRules       ?? [],
    verificationRequirements: evalResult.verificationRequirements ?? [],
    requiredInformation:    evalResult.requiredInformation     ?? [],
    matchedCriteria:        evalResult.matchedCriteria         ?? [],
    failedCriteria:         evalResult.failedCriteria          ?? [],
    unresolvableCriteria:   evalResult.unresolvableCriteria    ?? [],
    evaluatedRules:         evalResult.evaluatedRules          ?? [],
    applicableBenefits:     scheme.benefits                    ?? [],
    requiredDocuments:      scheme.requiredDocuments           ?? [],
    ragSources: ragSources.map((chunk) => ({
      chunkId:       chunk._id,
      documentTitle: chunk.documentTitle,
      page:          chunk.page ?? null,
      section:       chunk.section ?? null,
      source:        chunk.source,
      sourceUrl:     chunk.sourceUrl ?? null,
      domain:        chunk.domain,
      relevanceScore: chunk.relevanceScore ?? null
    })),
    matchReasons:  evalResult.matchReasons  ?? [],
    conflictNotes: evalResult.conflictNotes ?? [],
    explanation:   evalResult.explanation   ?? '',
    evaluatedAt:   new Date()
  };

  // Upsert: unique per business + scheme (period-independent)
  const filter = {
    businessId,
    schemeKey: scheme.schemeId
  };
  return SchemeEligibilityResult.findOneAndUpdate(filter, payload, {
    upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true
  });
}

// ── Build public-facing scheme result ─────────────────────────────────────────

function buildPublicResult(saved, scheme, ranked) {
  return {
    // Core identification
    schemeKey:   scheme.schemeId,
    schemeName:  scheme.name,
    objective:   scheme.objective  ?? null,
    description: scheme.description ?? null,
    ministry:    scheme.ministry   ?? null,
    implementingAgency: scheme.implementingAgency ?? null,

    // Eligibility
    status:           saved.status,
    eligibilityScore: saved.eligibilityScore,
    relevanceScore:   saved.relevanceScore,
    combinedScore:    saved.combinedScore,
    explanation:      saved.explanation,
    matchReasons:     saved.matchReasons,

    // Conditions
    matchedRules:          saved.matchedRules,
    failedRules:           saved.failedRules,
    unresolvableRules:     saved.unresolvableRules,
    requiredInformation:   saved.requiredInformation,
    verificationRequirements: saved.verificationRequirements,

    // Benefits & documents
    applicableBenefits:  saved.applicableBenefits,
    requiredDocuments:   saved.requiredDocuments,
    ownContribution:     scheme.ownContribution ?? null,
    maxProjectCost:      scheme.maxProjectCost  ?? null,
    maxFundingAmount:    scheme.maxFundingAmount ?? null,
    supportTypes:        scheme.supportTypes    ?? [],
    schemeCategory:      scheme.schemeCategory  ?? null,

    // Application
    applicationUrl:  scheme.applicationUrl ?? scheme.sourceUrl ?? null,
    sourceUrl:       scheme.sourceUrl ?? null,

    // Source evidence
    sourceDocuments: scheme.sourceDocuments ?? [],
    ragSources:      saved.ragSources ?? [],
    conflictNotes:   saved.conflictNotes ?? [],
    lastVerifiedAt:  scheme.lastVerifiedAt ?? null,
    verificationStatus: scheme.verificationStatus ?? 'unverified',

    // Ranking breakdown (transparent)
    scoringBreakdown: ranked?.scoringBreakdown ?? null,

    // Preserve _id for client-side keying
    _id: saved._id
  };
}

// ── Main handlers ─────────────────────────────────────────────────────────────

/**
 * POST /api/schemes/evaluate
 *
 * Evaluates the authenticated business against all active schemes.
 * Does NOT require sustainability / MCDM data.
 * Fetches RAG evidence, ranks results, persists, and returns.
 */
async function evaluateSchemes(req, res, next) {
  try {
    const business = await Business.findById(req.businessId).lean();
    if (!business) {
      return res.status(404).json({ success: false, error: { code: 'BUSINESS_NOT_FOUND', message: 'Business profile not found.' } });
    }

    // Sync catalog → DB, then filter active entries
    const allSchemes   = await syncSchemes();
    const activeSchemes = filterActiveSchemes(allSchemes.map((s) => s.toObject ? s.toObject() : s));

    if (!activeSchemes.length) {
      return res.json({ success: true, results: [], message: 'No active schemes found in catalog.' });
    }

    // Evaluate every scheme against the business profile
    const evaluated = activeSchemes.map((scheme) => ({
      scheme,
      evalResult: evaluateScheme(scheme, business)
    }));

    // Rank (excludes NOT_ELIGIBLE)
    const ranked = rankSchemes(evaluated, business);

    // Also keep NOT_ELIGIBLE for completeness but append after ranked
    const notEligible = evaluated
      .filter((e) => e.evalResult.status === 'NOT_ELIGIBLE')
      .map((e) => ({
        scheme:      e.scheme,
        evalResult:  { ...e.evalResult, relevanceScore: 0, combinedScore: 0 },
        status:      'NOT_ELIGIBLE',
        combinedScore: 0
      }));

    const allResults = [...ranked, ...notEligible];

    // Persist results and attach RAG evidence per scheme
    const savedResults = [];
    for (const item of allResults) {
      const ragSources = await fetchRagEvidence(`${item.scheme.name} ${item.scheme.schemeId}`, 3);
      const saved = await persistResult(req.businessId, item.scheme, item.evalResult, ragSources, null);
      savedResults.push(buildPublicResult(saved, item.scheme, item));
    }

    return res.status(200).json({
      success: true,
      evaluatedAt: new Date().toISOString(),
      totalSchemes: allResults.length,
      results: savedResults,
      message: `Evaluated ${allResults.length} scheme(s) based on your business profile.`
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/schemes/recommendations
 *
 * Lightweight profile-only scheme recommendation endpoint.
 * Does not persist results — returns ranked recommendations on the fly.
 * Accepts optional ?status= and ?category= query filters.
 */
async function recommendSchemes(req, res, next) {
  try {
    const business = await Business.findById(req.businessId).lean();
    if (!business) {
      return res.status(404).json({ success: false, error: { code: 'BUSINESS_NOT_FOUND', message: 'Business profile not found.' } });
    }

    const schemes = await syncSchemes();
    const active  = filterActiveSchemes(schemes.map((s) => s.toObject ? s.toObject() : s));

    const evaluated = active.map((scheme) => ({
      scheme,
      evalResult: evaluateScheme(scheme, business)
    }));

    let ranked = rankSchemes(evaluated, business);

    // Query filters
    const statusFilter   = String(req.query.status   || '').toUpperCase();
    const categoryFilter = String(req.query.category || '').toLowerCase();
    const supportFilter  = String(req.query.support  || '').toLowerCase();

    if (statusFilter)   ranked = ranked.filter((r) => r.status === statusFilter);
    if (categoryFilter) ranked = ranked.filter((r) => (r.scheme.schemeCategory || '').toLowerCase().includes(categoryFilter));
    if (supportFilter)  ranked = ranked.filter((r) => (r.scheme.supportTypes || []).map((t) => t.toLowerCase()).includes(supportFilter));

    // Attach RAG evidence for top 5 results
    const results = [];
    for (const item of ranked.slice(0, 10)) {
      const ragSources = await fetchRagEvidence(`${item.scheme.name} ${item.scheme.schemeId}`, 2);
      results.push({
        schemeKey:       item.scheme.schemeId,
        schemeName:      item.scheme.name,
        objective:       item.scheme.objective  ?? null,
        description:     item.scheme.description ?? null,
        ministry:        item.scheme.ministry   ?? null,
        status:          item.status,
        eligibilityScore: item.eligibilityScore,
        relevanceScore:  item.relevanceScore,
        combinedScore:   item.combinedScore,
        explanation:     item.evalResult.explanation,
        matchReasons:    item.evalResult.matchReasons,
        matchedRules:    item.evalResult.matchedRules,
        failedRules:     item.evalResult.failedRules,
        requiredInformation: item.evalResult.requiredInformation,
        applicableBenefits: item.scheme.benefits ?? [],
        requiredDocuments:  item.scheme.requiredDocuments ?? [],
        supportTypes:    item.scheme.supportTypes ?? [],
        schemeCategory:  item.scheme.schemeCategory ?? null,
        applicationUrl:  item.scheme.applicationUrl ?? item.scheme.sourceUrl ?? null,
        sourceDocuments: item.scheme.sourceDocuments ?? [],
        ragSources: ragSources.map((c) => ({
          documentTitle: c.documentTitle,
          page:          c.page ?? null,
          section:       c.section ?? null,
          source:        c.source,
          sourceUrl:     c.sourceUrl ?? null,
          relevanceScore: c.relevanceScore ?? null
        })),
        conflictNotes:   item.evalResult.conflictNotes ?? [],
        lastVerifiedAt:  item.scheme.lastVerifiedAt ?? null,
        scoringBreakdown: item.scoringBreakdown
      });
    }

    return res.json({
      success: true,
      businessProfile: {
        msmeCategory:    business.msmeCategory,
        industry:        business.industry,
        businessStage:   business.businessStage    ?? null,
        intendedSupport: business.intendedSupport  ?? [],
        state:           business.state            ?? null
      },
      totalMatched: results.length,
      results,
      missingProfileFields: getMissingSchemeFields(business),
      message: results.length
        ? `Found ${results.length} potentially relevant scheme(s) based on your profile.`
        : 'No schemes matched your current profile. Complete your profile for better matches.'
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/schemes/eligibility
 * Returns previously saved eligibility results for this business.
 */
async function listEligibility(req, res, next) {
  try {
    const results = await SchemeEligibilityResult
      .find({ businessId: req.businessId })
      .sort({ combinedScore: -1, updatedAt: -1 })
      .lean();

    const schemes = await Scheme.find({
      schemeId: { $in: results.map((r) => r.schemeKey) }
    }).lean();
    const byKey = new Map(schemes.map((s) => [s.schemeId, s]));

    return res.json({
      results: results.map((r) => ({
        ...r,
        schemeName:  byKey.get(r.schemeKey)?.name ?? r.schemeKey,
        objective:   byKey.get(r.schemeKey)?.objective ?? null,
        sourceUrl:   byKey.get(r.schemeKey)?.sourceUrl ?? null,
        applicationUrl: byKey.get(r.schemeKey)?.applicationUrl ?? null,
        supportTypes: byKey.get(r.schemeKey)?.supportTypes ?? [],
        schemeCategory: byKey.get(r.schemeKey)?.schemeCategory ?? null
      }))
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/schemes
 * Lists all schemes in the catalog (syncs first).
 */
async function listSchemes(req, res, next) {
  try {
    const schemes = await syncSchemes();
    return res.json({ schemes });
  } catch (error) {
    return next(error);
  }
}

// ── Utility: identify which new profile fields are still missing ──────────────

function getMissingSchemeFields(business) {
  const missing = [];
  if (!business.state)             missing.push({ field: 'state',           label: 'State', reason: 'Needed for state-specific scheme filtering' });
  if (!business.businessStage)     missing.push({ field: 'businessStage',   label: 'Business stage (New / Existing)', reason: 'Required for PMEGP and other stage-specific schemes' });
  if (!business.businessConstitution) missing.push({ field: 'businessConstitution', label: 'Business constitution', reason: 'Required for Startup India and other constitution-specific schemes' });
  if (!business.intendedSupport?.length) missing.push({ field: 'intendedSupport', label: 'Intended support type', reason: 'Improves scheme relevance ranking' });
  if (business.projectCost == null) missing.push({ field: 'projectCost',    label: 'Project cost (₹ lakhs)', reason: 'Required for PMEGP and CGTMSE project cost checks' });
  if (!business.udyamNumber)        missing.push({ field: 'udyamNumber',    label: 'Udyam number', reason: 'Required or recommended for most central MSME schemes' });
  if (business.ownerAge == null)    missing.push({ field: 'ownerAge',       label: 'Owner age', reason: 'Required for PMEGP age eligibility check' });
  return missing;
}

// ── latestContext — kept unchanged for ragController ─────────────────────────

async function latestContext(businessId, recordId) {
  // If a specific recordId is requested, look it up directly (business-scoped).
  // Otherwise fall back to the most recent record by reporting period.
  const record = recordId
    ? await SustainabilityRecord.findOne({ _id: recordId, businessId }).lean()
    : await SustainabilityRecord.findOne({ businessId })
        .sort({ reportingYear: -1, reportingMonth: -1 })
        .lean();
  if (!record) return null;
  const assessment = await SustainabilityAssessment.findOne({
    businessId,
    sustainabilityRecordId: record._id,
    reportingYear:  record.reportingYear,
    reportingMonth: record.reportingMonth
  }).sort({ updatedAt: -1, _id: -1 }).lean();
  const mcdm = assessment
    ? await McdmAssessment.findOne({ businessId, sustainabilityAssessmentId: assessment._id }).lean()
    : null;
  const recommendations = mcdm
    ? await RecommendationResult.findOne({ businessId, mcdmAssessmentId: mcdm._id }).lean()
    : null;
  return { record, assessment, mcdm, recommendations };
}

module.exports = {
  evaluateSchemes,
  recommendSchemes,
  listEligibility,
  listSchemes,
  latestContext,
  syncSchemes,
  getMissingSchemeFields
};
