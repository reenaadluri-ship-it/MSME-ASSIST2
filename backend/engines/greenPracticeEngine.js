const { addWarning } = require('../utils/validation');

function calculateGreenPractices(record = {}) {
  const greenPractices = record.greenPractices || {};
  const warnings = [];

  const practiceMap = [
    ['solarEnergy', 'Solar energy'],
    ['energyEfficientEquipment', 'Energy efficient equipment'],
    ['wasteSegregation', 'Waste segregation'],
    ['waterReuse', 'Water reuse'],
    ['environmentalMonitoring', 'Environmental monitoring'],
    ['greenCertification', 'Green certification']
  ];

  const practiceResults = {};
  let implementedCount = 0;
  let knownCount = 0;

  for (const [field, label] of practiceMap) {
    const value = greenPractices[field];
    if (value === true) {
      practiceResults[field] = { label, value: 1, status: 'implemented' };
      implementedCount += 1;
      knownCount += 1;
    } else if (value === false) {
      practiceResults[field] = { label, value: 0, status: 'not_implemented' };
      knownCount += 1;
    } else {
      practiceResults[field] = { label, value: null, status: 'not_provided' };
      warnings.push(`${label} was not provided.`);
    }
  }

  const categoryScore = knownCount > 0 ? (implementedCount / knownCount) * 100 : null;

  return {
    categoryScore,
    practiceResults,
    status: warnings.length > 0 ? 'partial' : 'complete',
    warnings: [...new Set(warnings)]
  };
}

module.exports = { calculateGreenPractices };
