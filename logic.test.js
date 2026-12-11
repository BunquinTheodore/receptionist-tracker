import { mergeEdits as merge } from './logic.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nextAction, newLead, computeStats, csvCell, toCsv, LEAD_FIELDS, validateBackup, toBackup, emptyData,
  parseAmount, filterLeads, upsertById, removeById, leadsLoggedOn, parseListText, inRange,
} from './logic.js';
import { createLocalStore } from './store.js';

const lead = (over = {}) => newLead({ date: '2026-12-01', brand: 'Brand A', ...over });

test('next action: missing required fields comes first', () => {
  const a = nextAction(lead({ brand: '', status: '', collected: 500 }));
  assert.equal(a.code, 'missing');
  assert.equal(a.text, 'Fill in brand and inquiry status');
});

test('next action: paid with no collected amount', () => {
  assert.equal(nextAction(lead({ payment: 'Paid' })).text, 'Add collected sales');
  assert.equal(nextAction(lead({ payment: 'Partial', collected: 0 })).text, 'Add collected sales');
});

test('next action: collected without Meta order', () => {
  assert.equal(nextAction(lead({ payment: 'Paid', collected: 1500, metaOrder: 'No' })).text, 'Create Meta order');
  assert.equal(nextAction(lead({ collected: 200, metaOrder: '' })).code, 'meta');
});

test('next action: Meta order without amount', () => {
  assert.equal(nextAction(lead({ metaOrder: 'Yes', orderAmount: null })).code, 'amount');
});

test('next action: not converted without reason, then OK', () => {
  assert.equal(nextAction(lead({ status: 'Not converted' })).code, 'reason');
  assert.equal(nextAction(lead({ status: 'Not converted', reason: 'Price' })).code, 'ok');
  assert.equal(nextAction(lead({ payment: 'Paid', collected: 1000, metaOrder: 'Yes', orderAmount: 1000 })).text, 'OK');
});

test('stats: totals, bookings, missing Meta, sources and reasons', () => {
  const leads = [
    lead({ status: 'Converted', booking: 'Booked', metaOrder: 'Yes', orderAmount: 1000, payment: 'Paid', collected: 1000 }),
    lead({ status: 'Converted', booking: 'Showed up', payment: 'Paid', collected: 500, source: 'Instagram ad' }),
    lead({ status: 'Not converted', reason: 'Price', booking: 'No show' }),
    lead({ status: 'Not converted', booking: 'Confirmed' }),
    lead({ date: '2026-11-01', status: 'Converted' }),
    lead({ brand: 'Brand B', status: 'Converted' }),
  ];
  const { totals, bySource, reasons } = computeStats(leads, { from: '2026-12-01', to: '2026-12-31', brand: 'Brand A' });
  assert.equal(totals.leads, 4);
  assert.equal(totals.converted, 2);
  assert.equal(totals.rate, 50);
  assert.equal(totals.bookings, 3);
  assert.equal(totals.metaOrders, 1);
  assert.equal(totals.orderValue, 1000);
  assert.equal(totals.collected, 1500);
  assert.equal(totals.missingMeta, 1);
  assert.deepEqual(bySource.map((r) => [r.source, r.leads]), [['Facebook ad', 3], ['Instagram ad', 1]]);
  assert.deepEqual(reasons, [{ reason: 'Price', count: 1 }, { reason: 'No reason given', count: 1 }]);
});

test('date range is inclusive and empty means all', () => {
  assert.ok(inRange('2026-12-01', '2026-12-01', '2026-12-01'));
  assert.ok(!inRange('2026-12-02', '', '2026-12-01'));
  assert.ok(inRange('2026-01-01', '', ''));
});

test('csv cells guard formulas and quote', () => {
  for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx']) assert.ok(csvCell(bad).replace(/^"/, '').startsWith("'"), bad);
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell(null), '');
  const csv = toCsv(LEAD_FIELDS.slice(0, 2), [{ date: '2026-12-01', brand: '=cmd' }]);
  assert.equal(csv, "Lead date,Brand\r\n2026-12-01,'=cmd");
});

test('parseAmount accepts peso formats and rejects junk', () => {
  assert.deepEqual(parseAmount('₱1,500.50'), { ok: true, value: 1500.5 });
  assert.deepEqual(parseAmount(''), { ok: true, value: null });
  assert.equal(parseAmount('abc').ok, false);
  assert.equal(parseAmount('-5').ok, false);
});

test('backup validation rejects bad input and sanitizes records', () => {
  assert.equal(validateBackup(null).ok, false);
  assert.equal(validateBackup({ app: 'other', leads: [], feedback: [] }).ok, false);
  assert.equal(validateBackup({ app: 'receptionist-tracker', leads: {} , feedback: [] }).ok, false);
  const res = validateBackup({
    app: 'receptionist-tracker',
    leads: [{ id: 'bad id <x>', date: 'not a date', brand: 42, source: 'Hacker', status: 'Converted', collected: 'abc', notes: { x: 1 } }, 'junk'],
    feedback: [{ date: '2026-12-01', brand: 'Brand A' }],
    settings: { brands: ['Brand A', 'Brand A', 7, ' '], receptionists: 'x' },
  });
  assert.equal(res.ok, true);
  const [l] = res.data.leads;
  assert.equal(res.data.leads.length, 1);
  assert.notEqual(l.id, 'bad id <x>');
  assert.equal(l.date, '');
  assert.equal(l.brand, '42');
  assert.equal(l.source, '');
  assert.equal(l.collected, null);
  assert.equal(l.notes, '');
  assert.deepEqual(res.data.settings, { brands: ['Brand A'], receptionists: [] });
  const round = validateBackup(JSON.parse(JSON.stringify(toBackup(res.data))));
  assert.deepEqual(round.data, res.data);
});

test('filters, immutable helpers, counts and list parsing', () => {
  const a = lead({ id: 'a', name: 'Sample Lead', payment: 'Paid' });
  const b = lead({ id: 'b', name: 'Other', brand: 'Brand B', status: 'Converted' });
  const list = [a, b];
  assert.deepEqual(filterLeads(list, { query: 'sample' }).map((x) => x.id), ['a']);
  assert.deepEqual(filterLeads(list, { fixOnly: true }).map((x) => x.id), ['a']);
  assert.deepEqual(filterLeads(list, { brand: 'Brand B', status: 'Converted' }).map((x) => x.id), ['b']);
  const updated = upsertById(list, { ...a, name: 'Changed' });
  assert.equal(list[0].name, 'Sample Lead');
  assert.equal(updated[0].name, 'Changed');
  assert.equal(removeById(list, 'a').length, 1);
  assert.equal(list.length, 2);
  assert.equal(leadsLoggedOn(list, { date: '2026-12-01', brand: 'Brand A' }), 1);
  assert.deepEqual(parseListText('One\n\n Two \nOne'), ['One', 'Two']);
});

function memoryStorage({ failWrites = false } = {}) {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      map.set(k, v);
    },
  };
}

test('local store saves, deletes and notifies through the async interface', async () => {
  const store = createLocalStore(memoryStorage());
  const seen = [];
  store.subscribe((d) => seen.push(d.leads.length));
  const data = await store.load();
  assert.deepEqual(data, emptyData());
  await store.saveLead(lead({ id: 'x' }));
  await store.saveFeedback({ id: 'f', date: '2026-12-01', brand: 'Brand A' });
  await store.saveLists({ brands: ['Brand C'], receptionists: [] });
  const reloaded = await store.load();
  assert.equal(reloaded.leads.length, 1);
  assert.equal(reloaded.feedback.length, 1);
  assert.deepEqual(reloaded.settings.brands, ['Brand C']);
  await store.deleteLead('x');
  assert.equal((await store.load()).leads.length, 0);
  assert.deepEqual(seen, [1, 1, 1, 0]);
});

test('local store reports storage errors with a readable message', async () => {
  const store = createLocalStore(memoryStorage({ failWrites: true }));
  await store.load();
  await assert.rejects(store.saveLead(lead()), /storage is full/);
});

test('mergeEdits keeps a colleague change and applies only edited fields', () => {
  const base = { id: 'a', notes: '', payment: 'Unpaid', collected: null };
  const latest = { id: 'a', notes: '', payment: 'Paid', collected: 1500 };
  const out = merge(base, latest, { notes: 'call back', payment: 'Unpaid', collected: null });
  assert.deepEqual(out, { id: 'a', notes: 'call back', payment: 'Paid', collected: 1500 });
});

test('refunded money is not collected and needs no Meta order', () => {
  const lead = newLead({ brand: 'A', payment: 'Refunded', collected: 1500 });
  assert.equal(nextAction(lead).code, 'ok');
  assert.equal(computeStats([lead]).totals.collected, 0);
});
