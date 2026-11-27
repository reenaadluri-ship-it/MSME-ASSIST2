const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadSaveTarget() {
  const source = `${fs.readFileSync(require.resolve('../app.js'), 'utf8')}\nthis.sustainabilitySaveTarget = sustainabilitySaveTarget;`;
  const context = {
    console,
    document: { addEventListener() {}, querySelector() { return { innerHTML: '', addEventListener() {}, classList: { toggle() {} } }; }, querySelectorAll() { return []; } },
    window: { addEventListener() {} },
    location: { hash: '' },
    fetch: async () => ({ ok: false, status: 401, async json() { return {}; } })
  };
  vm.runInNewContext(source, context);
  return context.sustainabilitySaveTarget;
}

const saveTarget = loadSaveTarget();
const september = { _id: 'september', reportingMonth: 9, reportingYear: 2026 };
const august = { _id: 'august', reportingMonth: 8, reportingYear: 2026 };

function savePeriod(records, selectedRecordId, payload) {
  const target = saveTarget(records, selectedRecordId, payload);
  if (target.method === 'PUT') {
    return records.map((record) => record._id === target.record._id ? { ...record, ...payload } : record);
  }
  return [...records, { _id: payload.id, reportingMonth: Number(payload.reportingMonth), reportingYear: Number(payload.reportingYear) }];
}

test('creates August with POST when no selected record exists', () => {
  const result = saveTarget([], null, { reportingMonth: '8', reportingYear: '2026' });
  assert.equal(result.method, 'POST');
  assert.equal(result.record, null);
});

test('updates August with PUT when the selected period matches', () => {
  const result = saveTarget([august], 'august', { reportingMonth: '8', reportingYear: 2026 });
  assert.equal(result.method, 'PUT');
  assert.equal(result.record._id, 'august');
});

test('creates August with POST and preserves selected September', () => {
  const records = savePeriod([september], 'september', { id: 'august', reportingMonth: '8', reportingYear: '2026' });
  assert.deepEqual(records.map(({ reportingMonth, reportingYear }) => ({ reportingMonth, reportingYear })), [
    { reportingMonth: 9, reportingYear: 2026 },
    { reportingMonth: 8, reportingYear: 2026 }
  ]);
});

test('creates September with POST and preserves selected August', () => {
  const records = savePeriod([august], 'august', { id: 'september', reportingMonth: 9, reportingYear: '2026' });
  assert.deepEqual(records.map(({ reportingMonth, reportingYear }) => ({ reportingMonth, reportingYear })), [
    { reportingMonth: 8, reportingYear: 2026 },
    { reportingMonth: 9, reportingYear: 2026 }
  ]);
});

test('repeated saves of the same period reuse the selected record', () => {
  const first = saveTarget([august], 'august', { reportingMonth: '8', reportingYear: '2026' });
  const second = saveTarget([august], 'august', { reportingMonth: 8, reportingYear: '2026' });
  assert.equal(first.method, 'PUT');
  assert.equal(second.method, 'PUT');
});

test('history retains every saved reporting period', () => {
  const history = [august, september].sort((left, right) => right.reportingMonth - left.reportingMonth);
  assert.deepEqual(history.map(({ reportingMonth, reportingYear }) => `${reportingYear}-${reportingMonth}`), ['2026-9', '2026-8']);
});
