const SustainabilityRecord = require('../../models/SustainabilityRecord');
const SustainabilityAssessment = require('../models/SustainabilityAssessment');

function monthKey(year, month) {
  return (Number(year) || 0) * 12 + (Number(month) || 0);
}

function safeNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function formatReportingPeriod(year, month) {
  return new Date(Number(year), Number(month) - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function calculateMonthChange(currentValue, previousValue) {
  const currentNumber = safeNumber(currentValue);
  const previousNumber = safeNumber(previousValue);
  if (currentNumber === null || previousNumber === null) {
    return { absoluteChange: null, percentageChange: null };
  }

  const current = currentNumber;
  const previous = previousNumber;
  const absoluteChange = current - previous; 
  let percentageChange = 0;

  if (previous !== 0 && Number.isFinite(previous)) {
    percentageChange = ((current - previous) / previous) * 100;
  }

  if (!Number.isFinite(percentageChange)) percentageChange = 0;

  return {
    absoluteChange,
    percentageChange: Number(percentageChange.toFixed(2))
  };
}

function buildProgressAnalytics(entries = [], options = {}) {
  const businessId = options.businessId;
  const normalized = (entries || [])
    .filter((entry) => !businessId || String(entry.businessId) === String(businessId))
    .map((entry) => {
      const reportingYear = Number(entry.reportingYear);
      const reportingMonth = Number(entry.reportingMonth);
      const hasAssessment = Boolean(entry.hasAssessment);
      const overallScore = hasAssessment ? safeNumber(entry.overallScore) : null;
      const carbonEmissions = hasAssessment ? safeNumber(entry.carbonEmissions) : null;
      const energyIntensity = hasAssessment ? safeNumber(entry.energyIntensity) : null;
      const waterReuse = hasAssessment ? safeNumber(entry.waterReuse) : null;
      const wasteRecycling = hasAssessment ? safeNumber(entry.wasteRecycling) : null;
      const renewableEnergy = hasAssessment ? safeNumber(entry.renewableEnergy) : null;

      return {
        businessId: entry.businessId,
        reportingYear,
        reportingMonth,
        monthLabel: new Date(reportingYear, reportingMonth - 1, 1).toLocaleString('en-US', { month: 'short' }),
        periodLabel: formatReportingPeriod(reportingYear, reportingMonth),
        hasAssessment,
        overallScore,
        carbonEmissions,
        energyIntensity,
        waterReuse,
        wasteRecycling,
        renewableEnergy,
        assessmentId: entry.assessmentId || null,
        recordId: entry.recordId || null
      };
    })
    .filter((entry) => Number.isInteger(entry.reportingYear) && Number.isInteger(entry.reportingMonth))
    .sort((left, right) => monthKey(left.reportingYear, left.reportingMonth) - monthKey(right.reportingYear, right.reportingMonth));

  return normalized;
}

function filterHistoryByRange(entries = [], range = '6') {
  const sorted = [...(entries || [])].sort((left, right) => monthKey(left.reportingYear, left.reportingMonth) - monthKey(right.reportingYear, right.reportingMonth));
  const requested = String(range || '6').toLowerCase();

  if (requested === 'all') return sorted;
  const length = Number(requested) || 6;
  return sorted.slice(-Math.max(length, 0));
}

function filterAssessmentPeriods(entries = []) {
  return (entries || []).filter((entry) => entry.hasAssessment);
}

function selectLatestAndPrevious(entries = []) {
  const sorted = [...(entries || [])].sort((left, right) => monthKey(left.reportingYear, left.reportingMonth) - monthKey(right.reportingYear, right.reportingMonth));
  return {
    summary: sorted[sorted.length - 1] || null,
    previous: sorted.length > 1 ? sorted[sorted.length - 2] : null
  };
}

function buildInsights(series = []) {
  if (!series.length) return [];

  const latest = series[series.length - 1];
  const previous = series.length > 1 ? series[series.length - 2] : latest;
  const metricChecks = [
    {
      when: latest.overallScore != null && previous.overallScore != null,
      label: 'Overall Sustainability Score',
      current: latest.overallScore,
      previous: previous.overallScore,
      direction: 'higher',
      good: true,
      unit: 'points'
    },
    {
      when: latest.carbonEmissions != null && previous.carbonEmissions != null,
      label: 'Carbon Emissions',
      current: latest.carbonEmissions,
      previous: previous.carbonEmissions,
      direction: 'lower',
      good: false,
      unit: 'tCO₂e'
    },
    {
      when: latest.energyIntensity != null && previous.energyIntensity != null,
      label: 'Energy Intensity',
      current: latest.energyIntensity,
      previous: previous.energyIntensity,
      direction: 'lower',
      good: false,
      unit: 'kWh/unit'
    },
    {
      when: latest.waterReuse != null && previous.waterReuse != null,
      label: 'Water Reuse',
      current: latest.waterReuse,
      previous: previous.waterReuse,
      direction: 'higher',
      good: true,
      unit: '%'
    },
    {
      when: latest.wasteRecycling != null && previous.wasteRecycling != null,
      label: 'Waste Recycling',
      current: latest.wasteRecycling,
      previous: previous.wasteRecycling,
      direction: 'higher',
      good: true,
      unit: '%'
    },
    {
      when: latest.renewableEnergy != null && previous.renewableEnergy != null,
      label: 'Renewable Energy',
      current: latest.renewableEnergy,
      previous: previous.renewableEnergy,
      direction: 'higher',
      good: true,
      unit: '%'
    }
  ];

  return metricChecks
    .filter((item) => item.when)
    .map((item) => {
      const change = calculateMonthChange(item.current, item.previous);
      if (change.absoluteChange === 0) return `${item.label} remained unchanged from the previous period.`;
      const isImproved = item.direction === 'higher' ? change.absoluteChange >= 0 : change.absoluteChange <= 0;
      const changeValue = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Math.abs(change.absoluteChange));
      const comparisonText = `${item.label} ${isImproved ? 'improved' : 'declined'} by ${changeValue} ${item.unit}.`;
      return comparisonText;
    });
}

function toSummaryEntry(record) {
  const assessment = record.assessment || null;
  const hasAssessment = Boolean(assessment);

  return {
    businessId: record.businessId,
    reportingYear: Number(record.reportingYear),
    reportingMonth: Number(record.reportingMonth),
    monthLabel: new Date(record.reportingYear, record.reportingMonth - 1, 1).toLocaleString('en-US', { month: 'short' }),
    periodLabel: formatReportingPeriod(record.reportingYear, record.reportingMonth),
    hasAssessment,
    overallScore: hasAssessment && assessment.scores && assessment.scores.overall != null ? Number(assessment.scores.overall) : null,
    carbonEmissions: hasAssessment && assessment.carbon && assessment.carbon.totalEmissions != null ? Number(assessment.carbon.totalEmissions) : null,
    energyIntensity: hasAssessment && assessment.energy && assessment.energy.energyIntensity != null ? Number(assessment.energy.energyIntensity) : null,
    waterReuse: hasAssessment && assessment.water && assessment.water.reuseRate != null ? Number(assessment.water.reuseRate) : null,
    wasteRecycling: hasAssessment && assessment.waste && assessment.waste.recyclingRate != null ? Number(assessment.waste.recyclingRate) : null,
    renewableEnergy: hasAssessment && assessment.energy && assessment.energy.renewablePercentage != null ? Number(assessment.energy.renewablePercentage) : null,
    assessmentId: assessment ? assessment._id : null,
    recordId: record.recordId || record._id || null
  };
}

async function getProgressAnalytics(req, res, next) {
  try {
    const range = String(req.query.range || '6').toLowerCase();
    const acceptedRange = ['6', '12', 'all'].includes(range) ? range : '6';

    const [records, assessments] = await Promise.all([
      SustainabilityRecord.find({ businessId: req.businessId }).sort({ reportingYear: 1, reportingMonth: 1 }).lean(),
      SustainabilityAssessment.find({ businessId: req.businessId }).sort({ reportingYear: 1, reportingMonth: 1 }).lean()
    ]);

    const assessmentMap = new Map();
    for (const assessment of assessments) {
      const key = String(assessment.sustainabilityRecordId || `${assessment.reportingYear}-${assessment.reportingMonth}`);
      assessmentMap.set(key, assessment);
    }

    const merged = records.map((record) => {
      const key = String(record._id);
      return toSummaryEntry({
        ...record,
        assessment: assessmentMap.get(key) || null,
        recordId: record._id
      });
    });

    const orphanAssessments = assessments
      .filter((assessment) => !records.some((record) => String(record._id) === String(assessment.sustainabilityRecordId)))
      .map((assessment) => toSummaryEntry({
        _id: assessment._id,
        businessId: assessment.businessId,
        reportingYear: assessment.reportingYear,
        reportingMonth: assessment.reportingMonth,
        assessment,
        recordId: assessment.sustainabilityRecordId
      }));

    const analytics = filterAssessmentPeriods(buildProgressAnalytics([...merged, ...orphanAssessments], { businessId: req.businessId }));
    const filtered = filterHistoryByRange(analytics, acceptedRange);

    const { summary, previous } = selectLatestAndPrevious(filtered);
    const latestComparison = summary && previous ? {
      overall: calculateMonthChange(summary.overallScore, previous.overallScore),
      carbon: calculateMonthChange(summary.carbonEmissions, previous.carbonEmissions),
      energy: calculateMonthChange(summary.energyIntensity, previous.energyIntensity),
      water: calculateMonthChange(summary.waterReuse, previous.waterReuse),
      waste: calculateMonthChange(summary.wasteRecycling, previous.wasteRecycling),
      renewable: calculateMonthChange(summary.renewableEnergy, previous.renewableEnergy)
    } : null;

    return res.json({
      success: true,
      range: acceptedRange,
      analytics: filtered,
      summary,
      previous,
      insights: buildInsights(filtered),
      comparison: latestComparison,
      message: filtered.length ? 'Business analytics history loaded.' : 'No sustainability assessment history is available yet. Calculate an assessment to start tracking progress.'
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  calculateMonthChange,
  buildProgressAnalytics,
  filterHistoryByRange,
  filterAssessmentPeriods,
  selectLatestAndPrevious,
  buildInsights,
  formatReportingPeriod,
  getProgressAnalytics
};
