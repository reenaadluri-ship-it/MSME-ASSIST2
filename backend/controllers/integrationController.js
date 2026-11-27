const Business = require('../../models/Business');
const SchemeEligibilityResult = require('../models/SchemeEligibilityResult');
const { latestContext } = require('./schemeController');
const { runAssessmentWorkflow } = require('../services/assessmentWorkflow');

// ── Pure computation helper ───────────────────────────────────────────────────
// buildDashboardSummary takes pre-loaded data objects and returns a structured
// summary object. Keeping it pure (no DB calls) makes it unit-testable and
// lets getDashboardSummary stay thin.

function safeNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function periodKey(year, month) {
  return (Number(year) || 0) * 12 + (Number(month) || 0);
}

function periodLabel(year, month) {
  return new Date(Number(year), Number(month) - 1, 1)
    .toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

function numChange(current, previous) {
  const c = safeNum(current);
  const p = safeNum(previous);
  if (c === null || p === null) return { changeValue: null, interpretation: null };
  const diff = Number((c - p).toFixed(2));
  return { changeValue: diff, interpretation: diff === 0 ? 'Unchanged' : diff < 0 ? 'Improved' : 'Declined' };
}

// For metrics where lower is better (energy intensity, carbon, water intensity, waste intensity)
function lowerIsBetterChange(current, previous) {
  const { changeValue, interpretation } = numChange(current, previous);
  if (interpretation === null || interpretation === 'Unchanged') return { changeValue, interpretation };
  return { changeValue, interpretation: changeValue < 0 ? 'Improved' : 'Declined' };
}

// For metrics where higher is better (score, renewable %, reuse rate, recycling rate)
function higherIsBetterChange(current, previous) {
  const { changeValue, interpretation } = numChange(current, previous);
  if (interpretation === null || interpretation === 'Unchanged') return { changeValue, interpretation };
  return { changeValue, interpretation: changeValue > 0 ? 'Improved' : 'Declined' };
}

/**
 * Build a structured dashboard summary from pre-loaded data.
 *
 * @param {object} opts
 * @param {object}   opts.business
 * @param {Array}    opts.records              — all SustainabilityRecords for this business
 * @param {Array}    opts.assessments          — all SustainabilityAssessments for this business
 * @param {Array}    opts.recommendationResults — RecommendationResult documents
 * @param {Array}    opts.schemeEligibility    — SchemeEligibilityResult documents
 * @returns {object}
 */
function buildDashboardSummary({ business, records = [], assessments = [], recommendationResults = [], schemeEligibility = [] }) {
  const bizId = String(business._id || business.id || '');

  // Filter to this business only
  const bizRecords     = records.filter((r) => String(r.businessId) === bizId);
  const bizAssessments = assessments.filter((a) => String(a.businessId) === bizId);
  const bizSchemes     = schemeEligibility.filter((s) => String(s.businessId) === bizId);

  // Sort assessments chronologically
  const sorted = [...bizAssessments].sort(
    (a, b) => periodKey(a.reportingYear, a.reportingMonth) - periodKey(b.reportingYear, b.reportingMonth)
  );

  const latest   = sorted[sorted.length - 1] || null;
  const previous = sorted.length > 1 ? sorted[sorted.length - 2] : null;

  // Latest record (for raw data)
  const latestRecord = latest
    ? bizRecords.find(
        (r) => Number(r.reportingMonth) === Number(latest.reportingMonth) &&
               Number(r.reportingYear)  === Number(latest.reportingYear)
      ) || null
    : null;

  // Recommendations — find latest matching period
  const recs = [...recommendationResults]
    .filter((r) => String(r.businessId) === bizId)
    .sort((a, b) => periodKey(b.reportingYear, b.reportingMonth) - periodKey(a.reportingYear, a.reportingMonth));
  const topRec = recs[0]?.recommendations?.[0] || null;

  // Scores
  const latestScore   = safeNum(latest?.scores?.overall);
  const previousScore = previous ? safeNum(previous.scores?.overall) : null;
  const rawScoreChange = latestScore !== null && previousScore !== null
    ? Number((latestScore - previousScore).toFixed(2))
    : null;

  // Period labels
  const latestLabel   = latest   ? periodLabel(latest.reportingYear,   latest.reportingMonth)   : null;
  const previousLabel = previous ? periodLabel(previous.reportingYear, previous.reportingMonth) : null;

  // Metric changes (lower-is-better for intensity metrics)
  const changes = {
    energy: lowerIsBetterChange(
      latest?.energy?.energyIntensity,
      previous?.energy?.energyIntensity
    ),
    renewable: higherIsBetterChange(
      latest?.energy?.renewablePercentage,
      previous?.energy?.renewablePercentage
    ),
    water: higherIsBetterChange(
      latest?.water?.reuseRate,
      previous?.water?.reuseRate
    ),
    waste: higherIsBetterChange(
      latest?.waste?.recyclingRate,
      previous?.waste?.recyclingRate
    ),
    carbon: lowerIsBetterChange(
      latest?.carbon?.totalEmissions,
      previous?.carbon?.totalEmissions
    )
  };

  // Latest raw metric values
  const metrics = {
    energyIntensity:    { value: safeNum(latest?.energy?.energyIntensity),    unit: 'kWh/unit' },
    renewableEnergy:    { value: safeNum(latest?.energy?.renewablePercentage), unit: '%' },
    waterReuseRate:     { value: safeNum(latest?.water?.reuseRate),            unit: '%' },
    wasteRecyclingRate: { value: safeNum(latest?.waste?.recyclingRate),        unit: '%' },
    carbon:             { value: safeNum(latest?.carbon?.totalEmissions),      unit: 'kg CO₂e' }
  };

  // Government support summary
  const pendingStatuses = ['VERIFY', 'POTENTIAL_MATCH', 'NEEDS_INFORMATION'];
  const pendingCount = bizSchemes.filter((s) => pendingStatuses.includes(s.status)).length;

  return {
    business,
    latestPeriod: {
      label:       latestLabel,
      month:       latest?.reportingMonth  ?? null,
      year:        latest?.reportingYear   ?? null,
      recordId:    latestRecord?._id       ?? null,
      assessmentId: latest?._id            ?? null
    },
    sustainability: {
      score:               latestScore,
      previousScore,
      scoreChange:         rawScoreChange,
      previousPeriodLabel: previousLabel,
      message: !latest      ? 'No assessment yet' :
               !previous    ? 'First recorded assessment' :
               rawScoreChange === null ? 'Assessment available' :
               rawScoreChange > 0     ? 'Score improved' :
               rawScoreChange < 0     ? 'Score declined' : 'Score unchanged'
    },
    changes,
    metrics,
    topAction: topRec ? {
      title:               topRec.title,
      priority:            topRec.priority,
      reason:              topRec.reason,
      action:              topRec.action,
      expectedImprovement: topRec.expectedImprovement
    } : null,
    governmentSupport: {
      totalSchemes:           bizSchemes.length,
      pendingEligibilityCount: pendingCount,
      eligibleCount:          bizSchemes.filter((s) => s.status === 'ELIGIBLE').length,
      notEligibleCount:       bizSchemes.filter((s) => s.status === 'NOT_ELIGIBLE').length
    }
  };
}

async function runAssessment(req, res, next) {
  try {
    const sustainabilityRecordId = req.body?.sustainabilityRecordId || req.body?.recordId;
    if (!sustainabilityRecordId) return res.status(400).json({ success: false, error: { code: 'SUSTAINABILITY_RECORD_REQUIRED', message: 'sustainabilityRecordId is required.' } });
    const result = await runAssessmentWorkflow({ businessId: req.businessId, sustainabilityRecordId, mcdmOptions: req.body?.mcdm || {} });
    return res.json({
      success: true,
      workflow: { assessment: 'completed', mcdm: 'completed', recommendations: 'completed', schemeEligibility: 'not_run', rag: 'not_run' },
      business: result.business,
      record: result.record,
      assessment: result.assessment,
      mcdm: result.mcdm,
      recommendations: result.recommendations
    });
  } catch (error) {
    return next(error);
  }
}

async function getDashboardSummary(req, res, next) {
  try {
    const business = await Business.findById(req.businessId).lean();
    if (!business) return res.status(404).json({ success: false, error: { code: 'BUSINESS_NOT_FOUND', message: 'Business profile is required.' } });

    const context = await latestContext(req.businessId);

    // Scheme eligibility is best-effort — never crash the dashboard
    let schemeEligibility = [];
    try {
      schemeEligibility = await SchemeEligibilityResult.find({ businessId: req.businessId })
        .sort({ combinedScore: -1, updatedAt: -1 })
        .lean();
    } catch (schemeErr) {
      console.warn('[dashboard] schemeEligibility load failed:', schemeErr.message);
    }

    return res.json({
      success: true,
      business,
      sustainability: context?.record || null,
      assessment: context?.assessment || null,
      mcdm: context?.mcdm || null,
      recommendations: context?.recommendations?.recommendations || [],
      schemeEligibility
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { runAssessment, getDashboardSummary, buildDashboardSummary };
