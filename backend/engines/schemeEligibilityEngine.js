/**
 * schemeEligibilityEngine.js  — v2.0
 *
 * Evaluates a business profile against a scheme's eligibility rules.
 *
 * Supported operators:
 *   IN              — field value must be in allowedValues[]
 *   PRESENT         — field must be non-null / non-empty
 *   EQUALS          — field must equal rule.value (case-insensitive string)
 *   GTE             — field (numeric) must be >= rule.min
 *   LTE             — field (numeric) must be <= rule.max
 *   BETWEEN         — field (numeric) must be >= rule.min AND <= rule.max
 *   LOCATION_MATCH  — business state/district must be in rule.allowedValues[]
 *   INDUSTRY_MATCH  — business industry must contain / match one of rule.allowedValues[]
 *   UNKNOWN         — condition requires manual verification; never blocks eligibility
 *
 * Status semantics (per task spec):
 *   ELIGIBLE          — all mandatory conditions PASS, scheme is verified
 *   POTENTIAL_MATCH   — profile suggests match but some mandatory conditions UNRESOLVABLE
 *   NEEDS_INFORMATION — required profile fields are missing (null/undefined)
 *   NOT_ELIGIBLE      — at least one mandatory verified condition FAILed
 *   VERIFY            — kept for backward compat; emitted when scheme is unverified
 *
 * A high eligibilityScore NEVER overrides a NOT_ELIGIBLE determination.
 * Missing information NEVER causes automatic rejection.
 */

// ── Helpers ──────────────────────────────────────────────────────────────────

function present(value) {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function safeNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function lower(value) {
  return String(value ?? '').toLowerCase().trim();
}

// Normalise industry string for partial matching
function industryTokens(value) {
  return lower(value).split(/[\s,/\-_]+/).filter(Boolean);
}

// ── Single-rule evaluator ─────────────────────────────────────────────────────

/**
 * @param {object} rule  — eligibilityRule from scheme catalog
 * @param {object} biz   — flat business profile object
 * @returns {{ status: 'PASS'|'FAIL'|'MISSING'|'VERIFY', message: string, value: * }}
 */
function evaluateRule(rule, biz) {
  const { field, operator, allowedValues, value: ruleValue, min, max } = rule;
  const fieldValue = biz[field];

  // ── UNKNOWN — always VERIFY, never blocks ─────────────────────────────────
  if (operator === 'UNKNOWN') {
    return {
      status: 'VERIFY',
      message: `${field}: requires current programme or document verification.`,
      value: fieldValue ?? null,
      requiredInformation: field
    };
  }

  // ── PRESENT ────────────────────────────────────────────────────────────────
  if (operator === 'PRESENT') {
    if (fieldValue === undefined || fieldValue === null) {
      return { status: 'MISSING', message: `${field} is required but not provided.`, value: null, requiredInformation: field };
    }
    return present(fieldValue)
      ? { status: 'PASS', message: `${field} is present.`, value: present(fieldValue) ? 'present' : 'empty' }
      : { status: 'VERIFY', message: `${field} was not provided; verify the current requirement.`, value: 'missing', requiredInformation: field };
  }

  // ── For all remaining operators, missing field → MISSING (not FAIL) ────────
  if (fieldValue === undefined || fieldValue === null) {
    return { status: 'MISSING', message: `${field} is missing from the business profile.`, value: null, requiredInformation: field };
  }

  // ── IN ─────────────────────────────────────────────────────────────────────
  if (operator === 'IN') {
    const vals = Array.isArray(allowedValues) ? allowedValues : [];
    if (!vals.length) {
      return { status: 'VERIFY', message: `${field}: no allowed values configured — requires verification.`, value: fieldValue };
    }
    const passed = vals.map(lower).includes(lower(fieldValue));
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `${field} "${fieldValue}" matches the scheme requirement.`
        : `${field} "${fieldValue}" does not match the required values: ${vals.join(', ')}.`,
      value: fieldValue
    };
  }

  // ── EQUALS ─────────────────────────────────────────────────────────────────
  if (operator === 'EQUALS') {
    const passed = lower(fieldValue) === lower(ruleValue);
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `${field} matches the required value.`
        : `${field} "${fieldValue}" does not match required "${ruleValue}".`,
      value: fieldValue
    };
  }

  // ── GTE ────────────────────────────────────────────────────────────────────
  if (operator === 'GTE') {
    const num = safeNum(fieldValue);
    const threshold = safeNum(min);
    if (num === null) {
      return { status: 'MISSING', message: `${field} must be a number but "${fieldValue}" is invalid.`, value: fieldValue, requiredInformation: field };
    }
    if (threshold === null) {
      return { status: 'VERIFY', message: `${field}: GTE threshold not configured — requires verification.`, value: num };
    }
    const passed = num >= threshold;
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `${field} ${num} meets the minimum requirement of ${threshold}.`
        : `${field} ${num} is below the minimum requirement of ${threshold}.`,
      value: num
    };
  }

  // ── LTE ────────────────────────────────────────────────────────────────────
  if (operator === 'LTE') {
    const num = safeNum(fieldValue);
    const threshold = safeNum(max);
    if (num === null) {
      return { status: 'MISSING', message: `${field} must be a number but "${fieldValue}" is invalid.`, value: fieldValue, requiredInformation: field };
    }
    if (threshold === null) {
      return { status: 'VERIFY', message: `${field}: LTE threshold not configured — requires verification.`, value: num };
    }
    const passed = num <= threshold;
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `${field} ${num} is within the maximum limit of ${threshold}.`
        : `${field} ${num} exceeds the maximum limit of ${threshold}.`,
      value: num
    };
  }

  // ── BETWEEN ────────────────────────────────────────────────────────────────
  if (operator === 'BETWEEN') {
    const num = safeNum(fieldValue);
    const lo = safeNum(min);
    const hi = safeNum(max);
    if (num === null) {
      return { status: 'MISSING', message: `${field} must be a number but "${fieldValue}" is invalid.`, value: fieldValue, requiredInformation: field };
    }
    if (lo === null || hi === null) {
      return { status: 'VERIFY', message: `${field}: BETWEEN range not fully configured — requires verification.`, value: num };
    }
    const passed = num >= lo && num <= hi;
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `${field} ${num} is within the required range ${lo}–${hi}.`
        : `${field} ${num} is outside the required range ${lo}–${hi}.`,
      value: num
    };
  }

  // ── LOCATION_MATCH ─────────────────────────────────────────────────────────
  if (operator === 'LOCATION_MATCH') {
    const vals = Array.isArray(allowedValues) ? allowedValues : (ruleValue ? [ruleValue] : []);
    if (!vals.length) {
      // No geo restriction — all locations pass
      return { status: 'PASS', message: 'No geographic restriction — all locations are eligible.', value: fieldValue };
    }
    // Check state, district, and location fields
    const bizState    = lower(biz.state    || '');
    const bizDistrict = lower(biz.district || '');
    const bizLocation = lower(biz.location || '');
    const passed = vals.some((v) => {
      const lv = lower(v);
      return bizState === lv || bizDistrict === lv || bizLocation.includes(lv);
    });
    if (!bizState && !bizDistrict) {
      return { status: 'MISSING', message: 'State / district not provided — cannot verify geographic eligibility.', value: null, requiredInformation: 'state' };
    }
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `Location matches the required geographic area.`
        : `Location "${biz.state || biz.location}" does not match required areas: ${vals.join(', ')}.`,
      value: { state: biz.state, district: biz.district }
    };
  }

  // ── INDUSTRY_MATCH ─────────────────────────────────────────────────────────
  if (operator === 'INDUSTRY_MATCH') {
    const vals = Array.isArray(allowedValues) ? allowedValues : (ruleValue ? [ruleValue] : []);
    if (!vals.length) {
      return { status: 'PASS', message: 'No industry restriction — all industries are eligible.', value: fieldValue };
    }
    const bizTokens = industryTokens(fieldValue);
    const passed = vals.some((v) => {
      const ruleTokens = industryTokens(v);
      return ruleTokens.some((rt) => bizTokens.includes(rt));
    });
    return {
      status: passed ? 'PASS' : 'FAIL',
      message: passed
        ? `Industry "${fieldValue}" matches the scheme's eligible industries.`
        : `Industry "${fieldValue}" does not match eligible industries: ${vals.join(', ')}.`,
      value: fieldValue
    };
  }

  // ── Fallback for any unrecognised operator ─────────────────────────────────
  return {
    status: 'VERIFY',
    message: `Operator "${operator}" is not supported — requires manual verification.`,
    value: fieldValue
  };
}

// ── Scheme-level evaluator ───────────────────────────────────────────────────

/**
 * Evaluate a single scheme against a business profile.
 *
 * @param {object} scheme   — Mongoose Scheme document (or plain catalog entry)
 * @param {object} business — Business document (flat)
 * @returns {object}        — structured eligibility result
 */
function evaluateScheme(scheme, business) {
  const rules = Array.isArray(scheme.eligibilityRules) ? scheme.eligibilityRules : [];

  const checks = rules.map((rule) => ({
    ruleId:    rule.ruleId,
    mandatory: rule.mandatory !== false,   // default true
    result:    evaluateRule(rule, business),
    rule
  }));

  // Partition results
  const mandatory = checks.filter((c) => c.mandatory);
  const optional  = checks.filter((c) => !c.mandatory);

  const failedMandatory       = mandatory.filter((c) => c.result.status === 'FAIL');
  const missingMandatory      = mandatory.filter((c) => c.result.status === 'MISSING');
  const verifyMandatory       = mandatory.filter((c) => c.result.status === 'VERIFY');
  const passedMandatory       = mandatory.filter((c) => c.result.status === 'PASS');

  // Collect output arrays
  const matchedRules       = checks.filter((c) => c.result.status === 'PASS').map((c) => c.result.message);
  const failedRules        = failedMandatory.map((c) => c.result.message);
  const unresolvableRules  = [...verifyMandatory, ...checks.filter((c) => c.result.status === 'VERIFY' && !c.mandatory)].map((c) => c.result.message);
  const verificationReqs   = [...verifyMandatory, ...missingMandatory].map((c) => c.result.message);
  const requiredInfo       = [...new Set(
    [...missingMandatory, ...verifyMandatory]
      .map((c) => c.result.requiredInformation)
      .filter(Boolean)
  )];

  const matchedCriteria   = checks.filter((c) => c.result.status === 'PASS').map((c) => ({
    ruleId: c.ruleId, field: c.rule.field, value: c.result.value,
    sourceDocument: c.rule.sourceDocument, pageNumber: c.rule.pageNumber
  }));
  const failedCriteria    = failedMandatory.map((c) => ({
    ruleId: c.ruleId, field: c.rule.field, value: c.result.value,
    sourceDocument: c.rule.sourceDocument, pageNumber: c.rule.pageNumber
  }));
  const unresolvableCriteria = [...verifyMandatory, ...missingMandatory].map((c) => ({
    ruleId: c.ruleId, field: c.rule.field, value: c.result.value,
    reason: c.result.message,
    sourceDocument: c.rule.sourceDocument, pageNumber: c.rule.pageNumber
  }));
  const evaluatedRules = checks.map((c) => ({
    ruleId: c.ruleId, field: c.rule.field, operator: c.rule.operator,
    mandatory: c.mandatory, status: c.result.status, message: c.result.message
  }));

  // ── Eligibility score (0–100) ──────────────────────────────────────────────
  // Based only on mandatory rules.
  // PASS=1 point, VERIFY=0.5 points, FAIL=0, MISSING=0
  // Score is purely informational — it NEVER overrides a FAIL determination.
  let eligibilityScore = null;
  if (mandatory.length > 0) {
    const earned = passedMandatory.length * 1 + verifyMandatory.length * 0.5;
    eligibilityScore = Math.round((earned / mandatory.length) * 100);
  }

  // ── Status determination ───────────────────────────────────────────────────
  let status;

  if (failedMandatory.length > 0) {
    status = 'NOT_ELIGIBLE';
  } else if (missingMandatory.length > 0) {
    status = 'NEEDS_INFORMATION';
  } else if (verifyMandatory.length > 0 || scheme.verificationStatus === 'unverified') {
    // Profile doesn't contradict any rule but some conditions are unresolved
    status = 'POTENTIAL_MATCH';
  } else if (passedMandatory.length === mandatory.length && scheme.verificationStatus === 'verified') {
    status = 'ELIGIBLE';
  } else {
    // Fallback for backward compat (legacy scheme records without verificationStatus)
    status = 'VERIFY';
  }

  // ── Match reasons (human-readable positives) ───────────────────────────────
  const matchReasons = matchedCriteria.map(
    (c) => `${c.field} satisfies the scheme condition${c.sourceDocument ? ` (source: ${c.sourceDocument}${c.pageNumber ? ` p.${c.pageNumber}` : ''})` : ''}.`
  );

  // ── Explanation ────────────────────────────────────────────────────────────
  const explanation = (
    status === 'ELIGIBLE'          ? 'All known mandatory eligibility conditions are satisfied.' :
    status === 'POTENTIAL_MATCH'   ? 'Your profile appears to match this scheme, but some conditions require verification before applying.' :
    status === 'NEEDS_INFORMATION' ? `Your profile is missing information needed to fully evaluate this scheme: ${requiredInfo.join(', ')}.` :
    status === 'NOT_ELIGIBLE'      ? `One or more mandatory eligibility conditions were not met: ${failedRules[0] || ''}` :
                                     'Some eligibility conditions require current programme or document verification.'
  );

  return {
    status,
    eligibilityScore,
    matchedRules,
    failedRules,
    unresolvableRules,
    verificationRequirements: verificationReqs,
    requiredInformation: requiredInfo,
    matchedCriteria,
    failedCriteria,
    unresolvableCriteria,
    evaluatedRules,
    matchReasons,
    explanation,
    conflictNotes: Array.isArray(scheme.conflictNotes) ? scheme.conflictNotes : []
  };
}

module.exports = { evaluateScheme, evaluateRule };
