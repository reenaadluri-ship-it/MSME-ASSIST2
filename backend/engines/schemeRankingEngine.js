/**
 * schemeRankingEngine.js
 *
 * Ranks evaluated schemes for a business profile using a transparent,
 * multi-factor relevance score (0–100).
 *
 * Eligibility evaluation is kept STRICTLY SEPARATE from relevance ranking:
 *  - evaluateScheme()  → determines status + eligibilityScore
 *  - rankSchemes()     → orders results by relevance after eligibility filter
 *
 * Ranking formula (documented):
 *   relevanceScore = (
 *     eligibilityWeight   * eligibilityScore    // how well profile matches rules
 *   + intentWeight        * intentScore         // does intended support align?
 *   + industryWeight      * industryScore       // industry alignment
 *   + categoryWeight      * categoryScore       // MSME category match
 *   + stageWeight         * stageScore          // business stage match
 *   + evidenceWeight      * evidenceScore       // evidence quality/completeness
 *   ) normalised to 0–100
 *
 * Weights (sum = 1.0):
 *   eligibility  0.40
 *   intent       0.20
 *   industry     0.15
 *   category     0.10
 *   stage        0.10
 *   evidence     0.05
 *
 * Schemes with status NOT_ELIGIBLE are excluded from ranked results.
 * Scores are clearly labelled as "relevance scores" — never presented
 * as official government eligibility percentages.
 */

// ── Weight configuration (sum must equal 1.0) ─────────────────────────────────
const WEIGHTS = {
  eligibility: 0.40,
  intent:      0.20,
  industry:    0.15,
  category:    0.10,
  stage:       0.10,
  evidence:    0.05
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function lower(v) { return String(v ?? '').toLowerCase().trim(); }

function industryTokens(v) {
  return lower(v).split(/[\s,/\-_]+/).filter(Boolean);
}

/**
 * Score whether the business's intendedSupport aligns with the scheme's supportTypes.
 * Returns 0–100.
 */
function scoreIntent(business, scheme) {
  const bizIntents   = Array.isArray(business.intendedSupport) ? business.intendedSupport.map(lower) : [];
  const schemeTypes  = Array.isArray(scheme.supportTypes)      ? scheme.supportTypes.map(lower)      : [];
  if (!bizIntents.length || !schemeTypes.length) return 50; // neutral when unknown
  const matches = bizIntents.filter((i) => schemeTypes.includes(i));
  return Math.round((matches.length / Math.max(bizIntents.length, schemeTypes.length)) * 100);
}

/**
 * Score industry alignment between business.industry and scheme.industries.
 * Returns 0–100. 100 if scheme accepts all industries or tokens overlap.
 */
function scoreIndustry(business, scheme) {
  const schemeIndustries = Array.isArray(scheme.industries) ? scheme.industries : [];
  if (!schemeIndustries.length) return 100; // all industries eligible
  if (!business.industry) return 50;        // unknown industry — neutral
  const bizTokens = industryTokens(business.industry);
  const matched = schemeIndustries.some((si) => {
    const ruleTokens = industryTokens(si);
    return ruleTokens.some((rt) => bizTokens.includes(rt));
  });
  return matched ? 100 : 0;
}

/**
 * Score MSME category match.
 * Returns 100 if scheme covers the business's category, 0 otherwise.
 */
function scoreCategory(business, scheme) {
  const schemeCategories = Array.isArray(scheme.categories) ? scheme.categories.map(lower) : [];
  if (!schemeCategories.length) return 100;
  if (!business.msmeCategory) return 50;
  return schemeCategories.includes(lower(business.msmeCategory)) ? 100 : 0;
}

/**
 * Score business-stage alignment.
 * Returns 100 if scheme covers the business's stage, 0 if it explicitly excludes it.
 */
function scoreStage(business, scheme) {
  const schemeStages = Array.isArray(scheme.businessStages) ? scheme.businessStages.map(lower) : [];
  if (!schemeStages.length) return 100;   // no stage restriction
  if (!business.businessStage) return 60; // missing info — lean positive
  const bizStage = lower(business.businessStage);
  if (schemeStages.includes('both') || schemeStages.includes('new and existing')) return 100;
  return schemeStages.includes(bizStage) ? 100 : 0;
}

/**
 * Score evidence quality (how many rules have verified sources).
 * Returns 0–100.
 */
function scoreEvidence(scheme) {
  const rules = Array.isArray(scheme.eligibilityRules) ? scheme.eligibilityRules : [];
  if (!rules.length) return 50;
  const verified = rules.filter((r) => r.verificationStatus === 'verified').length;
  const hasSource = rules.filter((r) => r.sourceDocument && r.sourceDocument !== '').length;
  return Math.round(((verified * 2 + hasSource) / (rules.length * 3)) * 100);
}

// ── Main ranking function ─────────────────────────────────────────────────────

/**
 * @param {Array<{scheme, evalResult}>} evaluated — output of schemeController evaluation
 * @param {object} business — business profile
 * @returns {Array} — sorted array of ranked results, NOT_ELIGIBLE excluded
 */
function rankSchemes(evaluated, business) {
  const candidates = evaluated.filter((item) => item.evalResult.status !== 'NOT_ELIGIBLE');

  const scored = candidates.map(({ scheme, evalResult }) => {
    const eligibilityScore = evalResult.eligibilityScore ?? 50;
    const intentScore      = scoreIntent(business, scheme);
    const industryScore    = scoreIndustry(business, scheme);
    const categoryScore    = scoreCategory(business, scheme);
    const stageScore       = scoreStage(business, scheme);
    const evidenceScore    = scoreEvidence(scheme);

    const relevanceScore = Math.round(
      WEIGHTS.eligibility * eligibilityScore +
      WEIGHTS.intent      * intentScore      +
      WEIGHTS.industry    * industryScore    +
      WEIGHTS.category    * categoryScore    +
      WEIGHTS.stage       * stageScore       +
      WEIGHTS.evidence    * evidenceScore
    );

    // Combined score favours ELIGIBLE > POTENTIAL_MATCH > NEEDS_INFORMATION > VERIFY
    const statusBonus = (
      evalResult.status === 'ELIGIBLE'         ? 10 :
      evalResult.status === 'POTENTIAL_MATCH'  ?  5 :
      evalResult.status === 'NEEDS_INFORMATION'?  2 : 0
    );
    const combinedScore = Math.min(100, relevanceScore + statusBonus);

    return {
      scheme,
      evalResult: {
        ...evalResult,
        eligibilityScore,
        relevanceScore,
        combinedScore
      },
      // Flatten for convenience in the controller / response
      schemeId:       scheme.schemeId,
      schemeName:     scheme.name,
      status:         evalResult.status,
      combinedScore,
      relevanceScore,
      eligibilityScore,
      scoringBreakdown: {
        note: 'Relevance score is for internal ranking only — not an official eligibility percentage.',
        weights:  WEIGHTS,
        components: {
          eligibility: eligibilityScore,
          intent:      intentScore,
          industry:    industryScore,
          category:    categoryScore,
          stage:       stageScore,
          evidence:    evidenceScore
        }
      }
    };
  });

  // Sort: highest combinedScore first; tie-break by status priority
  const statusOrder = { ELIGIBLE: 0, POTENTIAL_MATCH: 1, NEEDS_INFORMATION: 2, VERIFY: 3 };
  scored.sort((a, b) =>
    b.combinedScore - a.combinedScore ||
    (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9)
  );

  return scored;
}

/**
 * Filter out outdated / archived schemes before ranking.
 */
function filterActiveSchemes(schemes) {
  return schemes.filter((scheme) => {
    if (scheme.verificationStatus === 'outdated') return false;
    if (scheme.expiryDate && new Date(scheme.expiryDate) < new Date()) return false;
    return true;
  });
}

module.exports = { rankSchemes, filterActiveSchemes, scoreIntent, scoreIndustry, scoreCategory, scoreStage, scoreEvidence, WEIGHTS };
