const test = require('node:test');
const assert = require('node:assert/strict');

const { requireAuth } = require('../middleware/auth');
const {
  buildProgressAnalytics,
  calculateMonthChange,
  buildInsights,
  filterHistoryByRange,
  filterAssessmentPeriods,
  selectLatestAndPrevious,
  formatReportingPeriod
} = require('../backend/controllers/analyticsController');

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    clearCookie() {}
  };
}

test('analytics endpoint requires an authenticated business cookie', () => {
  const req = { cookies: {} };
  const res = response();
  let nextCalled = false;

  requireAuth(req, res, () => { nextCalled = true; });

  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('analytics history stays isolated to the authenticated business', () => {
  const result = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 8, hasAssessment: true, overallScore: 60, carbonEmissions: 100, energyIntensity: 30, waterReuse: 45, wasteRecycling: 40, renewableEnergy: 25 },
    { businessId: 'biz-2', reportingYear: 2026, reportingMonth: 8, hasAssessment: true, overallScore: 90, carbonEmissions: 50, energyIntensity: 12, waterReuse: 70, wasteRecycling: 65, renewableEnergy: 55 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 9, hasAssessment: true, overallScore: 68, carbonEmissions: 90, energyIntensity: 27, waterReuse: 50, wasteRecycling: 42, renewableEnergy: 30 },
    { businessId: 'biz-2', reportingYear: 2026, reportingMonth: 9, hasAssessment: true, overallScore: 95, carbonEmissions: 40, energyIntensity: 10, waterReuse: 75, wasteRecycling: 70, renewableEnergy: 60 }
  ], { businessId: 'biz-1' });

  assert.equal(result.length, 2);
  assert.ok(result.every((item) => String(item.businessId) === 'biz-1'));
  assert.equal(result[0].reportingMonth, 8);
  assert.equal(result[1].reportingMonth, 9);
});

test('analytics chronology sorts by year and month, including December to January rollover', () => {
  const result = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2027, reportingMonth: 1, hasAssessment: true, overallScore: 62 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 12, hasAssessment: true, overallScore: 58 },
    { businessId: 'biz-1', reportingYear: 2027, reportingMonth: 2, hasAssessment: true, overallScore: 70 }
  ], { businessId: 'biz-1' });

  assert.deepEqual(result.map((item) => `${item.reportingYear}-${String(item.reportingMonth).padStart(2, '0')}`), ['2026-12', '2027-01', '2027-02']);
});

test('reporting period labels use persisted month and year and never synthesize Now', () => {
  const periods = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2027, reportingMonth: 1, hasAssessment: true, assessmentId: 'jan-id' },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 12, hasAssessment: true, assessmentId: 'dec-id' }
  ], { businessId: 'biz-1' });

  assert.deepEqual(periods.map((item) => item.periodLabel), ['Dec 2026', 'Jan 2027']);
  assert.ok(periods.every((item) => item.periodLabel !== 'Now'));
  assert.equal(formatReportingPeriod(2026, 8), 'Aug 2026');
  assert.deepEqual(periods.map((item) => item.assessmentId), ['dec-id', 'jan-id']);
});

test('six-month filtering selects the last six monthly periods', () => {
  const items = Array.from({ length: 10 }, (_, index) => ({
    businessId: 'biz-1',
    reportingYear: 2026,
    reportingMonth: index + 1,
    hasAssessment: true,
    overallScore: 50 + index
  }));

  const result = filterHistoryByRange(items, '6');
  assert.equal(result.length, 6);
  assert.equal(result[0].reportingMonth, 5);
  assert.equal(result[result.length - 1].reportingMonth, 10);
});

test('six-month range with two actual assessments returns only those two periods', () => {
  const savedPeriods = [
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 8, hasAssessment: true, assessmentId: 'aug-id', periodLabel: 'Aug 2026', overallScore: 45 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 9, hasAssessment: true, assessmentId: 'sep-id', periodLabel: 'Sep 2026', overallScore: 53 }
  ];

  const result = filterHistoryByRange(filterAssessmentPeriods(savedPeriods), '6');
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((item) => item.periodLabel), ['Aug 2026', 'Sep 2026']);
  assert.deepEqual(result.map((item) => item.overallScore), [45, 53]);
});

test('periods without persisted assessments are excluded rather than plotted as zeros', () => {
  const result = filterAssessmentPeriods([
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 8, hasAssessment: false, overallScore: null },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 9, hasAssessment: true, overallScore: 53 }
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].reportingMonth, 9);
  assert.equal(result[0].overallScore, 53);
});

test('latest and previous select the two latest actual reporting periods across year rollover', () => {
  const periods = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2027, reportingMonth: 1, hasAssessment: true, overallScore: 77 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 12, hasAssessment: true, overallScore: 71 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 11, hasAssessment: true, overallScore: 68 }
  ], { businessId: 'biz-1' });
  const { summary, previous } = selectLatestAndPrevious(periods);

  assert.equal(summary.periodLabel, 'Jan 2027');
  assert.equal(previous.periodLabel, 'Dec 2026');
  assert.equal(summary.overallScore - previous.overallScore, 6);
});

test('twelve-month filtering includes the latest twelve periods', () => {
  const items = Array.from({ length: 18 }, (_, index) => ({
    businessId: 'biz-1',
    reportingYear: 2025 + Math.floor(index / 12),
    reportingMonth: (index % 12) + 1,
    hasAssessment: true,
    overallScore: 50 + index
  }));

  const result = filterHistoryByRange(items, '12');
  assert.equal(result.length, 12);
  assert.equal(result[0].reportingYear, 2025);
  assert.equal(result[0].reportingMonth, 7);
  assert.equal(result[result.length - 1].reportingYear, 2026);
  assert.equal(result[result.length - 1].reportingMonth, 6);
});

test('all-history filtering preserves full chronological history', () => {
  const items = [
    { businessId: 'biz-1', reportingYear: 2025, reportingMonth: 10, hasAssessment: true, overallScore: 40 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 1, hasAssessment: true, overallScore: 45 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 4, hasAssessment: true, overallScore: 50 }
  ];

  const result = filterHistoryByRange(items, 'all');
  assert.equal(result.length, 3);
  assert.equal(result[2].reportingYear, 2026);
  assert.equal(result[2].reportingMonth, 4);
});

test('month-over-month change uses the expected absolute and percentage differences', () => {
  const result = calculateMonthChange(80, 60);
  assert.equal(result.absoluteChange, 20);
  assert.equal(Math.round(result.percentageChange), 33);
});

test('previous value of zero is handled safely without Infinity or NaN', () => {
  const result = calculateMonthChange(20, 0);
  assert.equal(result.absoluteChange, 20);
  assert.equal(result.percentageChange, 0);
});

test('missing comparison values remain unavailable instead of becoming fabricated zero changes', () => {
  assert.deepEqual(calculateMonthChange(null, 10), { absoluteChange: null, percentageChange: null });
  assert.deepEqual(calculateMonthChange(10, null), { absoluteChange: null, percentageChange: null });
});

test('small stored comparison differences retain enough precision for display', () => {
  const change = calculateMonthChange(53.15, 53.2);
  const insight = buildInsights([
    { overallScore: 53.2 },
    { overallScore: 53.15 }
  ]);

  assert.ok(Math.abs(change.absoluteChange) > 0.049 && Math.abs(change.absoluteChange) < 0.051);
  assert.ok(insight[0].includes('0.05 points'));
});

test('unchanged metrics are not described as improved or declined by zero', () => {
  const insights = buildInsights([
    { overallScore: 53.2, carbonEmissions: 100 },
    { overallScore: 53.2, carbonEmissions: 100 }
  ]);

  assert.ok(insights.every((item) => item.includes('remained unchanged')));
  assert.ok(insights.every((item) => !/improved by 0|declined by 0/.test(item)));
});

test('missing assessment period is preserved without fabricating a score', () => {
  const result = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 8, hasAssessment: false, overallScore: null },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 9, hasAssessment: true, overallScore: 70 }
  ], { businessId: 'biz-1' });

  assert.equal(result[0].hasAssessment, false);
  assert.equal(result[0].overallScore, null);
  assert.equal(result[1].overallScore, 70);
});

test('empty business history returns an empty result set and no fake values', () => {
  const result = buildProgressAnalytics([], { businessId: 'biz-1' });
  assert.deepEqual(result, []);
});

test('insight direction clearly distinguishes improvement from deterioration', () => {
  const improved = buildInsights([{ overallScore: 78, carbonEmissions: 100, energyIntensity: 18, waterReuse: 60, wasteRecycling: 58, renewableEnergy: 40 }, { overallScore: 82, carbonEmissions: 80, energyIntensity: 15, waterReuse: 64, wasteRecycling: 62, renewableEnergy: 46 }]);
  const worsened = buildInsights([{ overallScore: 82, carbonEmissions: 80, energyIntensity: 15, waterReuse: 64, wasteRecycling: 62, renewableEnergy: 46 }, { overallScore: 78, carbonEmissions: 100, energyIntensity: 18, waterReuse: 60, wasteRecycling: 58, renewableEnergy: 40 }]);

  assert.ok(improved.some((item) => /improved|decreased|reduced|higher/i.test(item)));
  assert.ok(worsened.some((item) => /declined|increased|needs attention|lower/i.test(item)));
});

test('August to September comparison and December to January comparison use the correct period ordering', () => {
  const augustToSeptember = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 8, hasAssessment: true, overallScore: 68 },
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 9, hasAssessment: true, overallScore: 74 }
  ], { businessId: 'biz-1' });
  const decemberToJanuary = buildProgressAnalytics([
    { businessId: 'biz-1', reportingYear: 2026, reportingMonth: 12, hasAssessment: true, overallScore: 71 },
    { businessId: 'biz-1', reportingYear: 2027, reportingMonth: 1, hasAssessment: true, overallScore: 77 }
  ], { businessId: 'biz-1' });

  assert.equal(augustToSeptember[0].reportingMonth, 8);
  assert.equal(augustToSeptember[1].reportingMonth, 9);
  assert.equal(decemberToJanuary[0].reportingMonth, 12);
  assert.equal(decemberToJanuary[1].reportingMonth, 1);
});
