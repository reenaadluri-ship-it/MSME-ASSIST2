const { RECOMMENDATION_CONFIG, RECOMMENDATION_RULES } = require('../config/recommendationConfig');

function readPath(value, path) {
  return path.split('.').reduce((current, key) => current == null ? undefined : current[key], value);
}

function isAvailable(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function matches(value, condition, threshold) {
  if (condition === 'greater_than') return value > threshold;
  if (condition === 'less_than') return value < threshold;
  if (condition === 'equals') return value === threshold;
  return false;
}

function weaknessScore(rule, value, threshold) {
  if (rule.condition === 'greater_than') return Math.min(1, Math.max(0, (value - threshold) / Math.max(Math.abs(threshold), 1)));
  if (rule.condition === 'less_than') return Math.min(1, Math.max(0, (threshold - value) / Math.max(Math.abs(threshold), 1)));
  return 0.5;
}

function ruleValue(rule, assessment) {
  if (rule.criterion === 'greenPractices') {
    const result = assessment.greenPractices?.practiceResults?.[rule.metric];
    if (!result || result.status === 'missing' || !isAvailable(result.value)) return null;
    return result.value;
  }
  const value = readPath(assessment, `${rule.criterion}.${rule.metric}`);
  return isAvailable(value) ? value : null;
}

function calculatePriority(rule, value, threshold, mcdmWeight = 0) {
  const severity = rule.condition === 'equals' ? 0.5 : Math.max(0.5, weaknessScore(rule, value, threshold));
  const score = Number((severity * (1 + Math.max(0, Math.min(1, Number(mcdmWeight) || 0)))).toFixed(6));
  const priority = score >= RECOMMENDATION_CONFIG.priority.high ? 'High' : score >= RECOMMENDATION_CONFIG.priority.medium ? 'Medium' : 'Low';
  return { score, priority };
}

function criterionEvidence(rule, mcdm) {
  const performance = Array.isArray(mcdm.criterionPerformance)
    ? mcdm.criterionPerformance.find((item) => item.criterion === rule.criterion)
    : null;
  const priorityDetail = Array.isArray(mcdm.priorityDetails)
    ? mcdm.priorityDetails.find((item) => item.criterion === rule.criterion)
    : null;
  const priorityScore = Number(priorityDetail?.priorityScore);
  const performanceGap = Number.isFinite(priorityScore) ? priorityScore : Math.max(0, 1 - Number(performance?.normalizedValue || 0));
  return {
    performance,
    priorityDetail,
    priorityScore: Number.isFinite(priorityScore) ? priorityScore : null,
    performanceGap: Number.isFinite(performanceGap) ? Math.max(0, Math.min(1, performanceGap)) : 0
  };
}

function generateRecommendations({ assessment, mcdm, record } = {}) {
  if (!assessment || !mcdm) return { status: 'insufficient_data', message: 'Module 2 and Module 3 results are required.' };
  if (assessment.status === 'validation_error') return { status: 'invalid', message: 'The sustainability assessment contains validation errors.' };
  if (mcdm.status && mcdm.status !== 'ready') return { status: 'insufficient_data', message: 'Decision Support assessment is not ready.' };

  const weights = mcdm.weights || {};
  const recommendations = [];
  const seen = new Set();

  for (const rule of RECOMMENDATION_RULES) {
    const value = ruleValue(rule, assessment);
    if (!isAvailable(value)) continue;
    const threshold = rule.thresholdKey ? RECOMMENDATION_CONFIG.thresholds[rule.thresholdKey] : rule.threshold;
    if (!isAvailable(threshold) || !matches(value, rule.condition, threshold)) continue;
    if (seen.has(rule.dedupeKey)) continue;
    seen.add(rule.dedupeKey);

    const mcdmPriorityWeight = Number(weights[rule.criterion] || 0);
    const evidence = criterionEvidence(rule, mcdm);
    const calculated = calculatePriority(rule, value, threshold, mcdmPriorityWeight);
    const priorityMultiplier = 1 + evidence.performanceGap;
    const priorityScore = Number((calculated.score * priorityMultiplier).toFixed(6));
    const priority = priorityScore >= RECOMMENDATION_CONFIG.priority.high ? 'High' : priorityScore >= RECOMMENDATION_CONFIG.priority.medium ? 'Medium' : 'Low';
    recommendations.push({
      recommendationId: rule.ruleId,
      category: rule.category,
      title: rule.title,
      priority,
      priorityScore,
      reason: rule.reason,
      action: rule.action,
      expectedImprovement: rule.expectedImprovement,
      sourceType: 'RuleBased',
      ruleId: rule.ruleId,
      triggeredBy: {
        metric: rule.metric,
        value,
        threshold,
        mcdmPriorityWeight,
        mcdmNormalizedValue: evidence.performance?.normalizedValue ?? null,
        mcdmPriorityScore: evidence.priorityScore,
        mcdmPriority: Boolean(evidence.priorityDetail),
        reportingMonth: assessment.reportingMonth ?? null,
        reportingYear: assessment.reportingYear ?? null,
        source: { model2: `assessment.${rule.criterion}.${rule.metric}`, model3: evidence.performance?.sourceMetric || null }
      },
      priorityReason: evidence.priorityDetail?.reason || 'Priority is based on the measured threshold gap and available MCDM criterion weight.'
    });
  }

  recommendations.sort((left, right) => right.priorityScore - left.priorityScore || left.title.localeCompare(right.title));
  return {
    status: 'ready',
    recommendationVersion: RECOMMENDATION_CONFIG.version,
    recommendations: recommendations.slice(0, 5),
    applicableRuleCount: recommendations.length,
    mcdmScore: mcdm.finalScore,
    priorityAreas: Array.isArray(mcdm.priorityAreas) ? mcdm.priorityAreas : [],
    reportingMonth: assessment.reportingMonth ?? record?.reportingMonth ?? null,
    reportingYear: assessment.reportingYear ?? record?.reportingYear ?? null
  };
}

module.exports = { generateRecommendations, calculatePriority };
