const test = require('node:test');
const assert = require('node:assert/strict');

const { buildDashboardSummary } = require('../backend/controllers/integrationController');

test('dashboard summary selects the latest business period and compares it against the previous assessment', () => {
  const business = { _id: 'business-1', businessName: 'Sri Lakshmi Textiles' };
  const records = [
    { _id: 'rec-aug', businessId: 'business-1', reportingMonth: 8, reportingYear: 2026 },
    { _id: 'rec-sep', businessId: 'business-1', reportingMonth: 9, reportingYear: 2026 },
    { _id: 'rec-other', businessId: 'business-2', reportingMonth: 9, reportingYear: 2026 }
  ];
  const assessments = [
    { businessId: 'business-1', sustainabilityRecordId: 'rec-aug', reportingMonth: 8, reportingYear: 2026, scores: { overall: 54.32 }, energy: { energyIntensity: 22.5, renewablePercentage: 30 }, water: { reuseRate: 42.8 }, waste: { recyclingRate: 55 }, carbon: { totalEmissions: 1200 } },
    { businessId: 'business-1', sustainabilityRecordId: 'rec-sep', reportingMonth: 9, reportingYear: 2026, scores: { overall: 61.12 }, energy: { energyIntensity: 18.3, renewablePercentage: 35 }, water: { reuseRate: 51.9 }, waste: { recyclingRate: 61.1 }, carbon: { totalEmissions: 1100 } },
    { businessId: 'business-2', sustainabilityRecordId: 'rec-other', reportingMonth: 9, reportingYear: 2026, scores: { overall: 75 }, energy: { energyIntensity: 15 }, water: { reuseRate: 80 }, waste: { recyclingRate: 80 }, carbon: { totalEmissions: 500 } }
  ];
  const recommendationResults = [{
    businessId: 'business-1',
    reportingMonth: 9,
    reportingYear: 2026,
    recommendations: [
      { title: 'Reduce water intensity', priority: 'High', priorityScore: 90, reason: 'Water reuse is below target.', action: 'Increase recycling loop.', expectedImprovement: 'Water reuse +6%', sourceType: 'RuleBased', ruleId: 'WATER_HIGH_INTENSITY', triggeredBy: {}, priorityReason: 'High priority on current weakness' },
      { title: 'Improve waste segregation', priority: 'Medium', priorityScore: 70, reason: 'Waste recycling rate is below target.', action: 'Improve segregation.', expectedImprovement: 'Recycling +4%', sourceType: 'RuleBased', ruleId: 'WASTE_LOW_RECYCLING', triggeredBy: {}, priorityReason: 'Secondary improvement' }
    ]
  }];
  const schemeEligibility = [
    { businessId: 'business-1', status: 'VERIFY' },
    { businessId: 'business-1', status: 'VERIFY' },
    { businessId: 'business-2', status: 'VERIFY' }
  ];

  const summary = buildDashboardSummary({ business, records, assessments, recommendationResults, schemeEligibility });

  assert.equal(summary.latestPeriod.label, 'September 2026');
  assert.equal(summary.sustainability.score, 61.12);
  assert.equal(summary.sustainability.previousScore, 54.32);
  assert.equal(summary.sustainability.scoreChange, 6.8);
  assert.equal(summary.sustainability.previousPeriodLabel, 'August 2026');
  assert.equal(summary.topAction.title, 'Reduce water intensity');
  assert.equal(summary.governmentSupport.pendingEligibilityCount, 2);
  assert.equal(summary.changes.energy.changeValue, -4.2);
  assert.equal(summary.changes.energy.interpretation, 'Improved');
  assert.equal(summary.changes.carbon.changeValue, -100);
  assert.equal(summary.metrics.energyIntensity.value, 18.3);
});

test('dashboard summary keeps first-recorded assessments honest and does not fabricate a previous comparison', () => {
  const business = { _id: 'business-3', businessName: 'First Record Co.' };
  const records = [{ _id: 'rec-one', businessId: 'business-3', reportingMonth: 12, reportingYear: 2026 }];
  const assessments = [{ businessId: 'business-3', sustainabilityRecordId: 'rec-one', reportingMonth: 12, reportingYear: 2026, scores: { overall: 61.12 }, energy: { energyIntensity: 18.3, renewablePercentage: 35 }, water: { reuseRate: 51.9 }, waste: { recyclingRate: 61.1 }, carbon: { totalEmissions: 1100 } }];

  const summary = buildDashboardSummary({ business, records, assessments, recommendationResults: [], schemeEligibility: [] });

  assert.equal(summary.sustainability.score, 61.12);
  assert.equal(summary.sustainability.previousScore, null);
  assert.equal(summary.sustainability.scoreChange, null);
  assert.equal(summary.sustainability.message, 'First recorded assessment');
  assert.equal(summary.changes.energy.changeValue, null);
  assert.equal(summary.metrics.carbon.value, 1100);
  assert.equal(summary.governmentSupport.pendingEligibilityCount, 0);
});
