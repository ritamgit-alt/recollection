import test from 'node:test';
import assert from 'node:assert/strict';
import { lockEntries } from '../tool/lib.mjs';
import { buildSite } from '../tool/site-data.mjs';
import { entryCode, sha256Hex, drawDates, memoFrom } from '../site/verify.js';

const texts = [
  { id: 'P01', text: 'I was home. I went out on 1 June.' }, { id: 'P02', text: 'A quiet secret.' },
  { id: 'C01', text: 'What: I went out\nWhen: 1 June\nWhere: \nSure: 90' }, { id: 'C02', text: 'What: a secret\nWhen: May\nWhere: \nSure: 50' },
  { id: 'C03', text: 'What: later\nWhen: May\nWhere: \nSure: 50' },
];
const { secrets, hashes } = lockEntries(texts);
const day = lockEntries([{ id: 'D-2026-03-10', text: 'No idea.' }]);
const marks = () => ({
  private: ['C02', 'P02'], unchecked: ['C03'],
  entries: { C01: { verdict: 'date', record: 'It was 11 June.', strike: ['1 June', '11 June'] }, 'D-2026-03-10': { verdict: 'none', record: 'Nothing.' } },
  page: { P01: { marks: [{ find: '1 June', verdict: 'right' }] } }, game: ['C01'], found: ['2026-06-11'], sheets: { '2026-06-01': 'Not this day.', '2026-06-11': 'It went in.' },
});
const run = (m = marks(), never = []) => buildSite({ manifests: [{ entries: hashes }, { entries: day.hashes }], secrets: [secrets, day.secrets], marks: m, never });

test('shows checked entries with their salt and leaves private and unchecked text out', () => {
  const out = run(), raw = JSON.stringify(out);
  assert.deepEqual(out.shown.map((e) => e.id).sort(), ['C01', 'D-2026-03-10', 'P01']);
  assert.ok(!raw.includes('secret') && !raw.includes('later'));
  for (const s of secrets.filter((x) => ['C02', 'C03', 'P02'].includes(x.id))) assert.ok(!raw.includes(s.salt));
  assert.deepEqual(out.count, { right: 0, date: 1, wrong: 0, none: 1, private: 1, unchecked: 1, total: 4 });
});
test('stops when an entry has no verdict', () => { const m = marks(); m.unchecked = []; assert.throws(() => run(m), /C03/); });
test('stops when a private entry is given a verdict', () => { const m = marks(); m.entries.C02 = { verdict: 'right', record: 'x' }; assert.throws(() => run(m), /C02/); });
test('stops when a marked phrase is not in the locked text', () => { const m = marks(); m.page.P01.marks[0].find = '2 June'; assert.throws(() => run(m), /2 June/); });
test('stops when a never-publish word appears', () => assert.throws(() => run(marks(), ['11 June']), /never/));
test('stops when a text no longer matches its lock', () => {
  const bad = secrets.map((s) => (s.id === 'C01' ? { ...s, text: s.text + '!' } : s));
  assert.throws(() => buildSite({ manifests: [{ entries: hashes }, { entries: day.hashes }], secrets: [bad, day.secrets], marks: marks(), never: [] }), /C01/);
});
test('collects the days I named myself and the days the records gave back', () => {
  assert.deepEqual(run().year, { named: ['2026-06-01'], found: ['2026-06-11'], sheets: { '2026-06-01': 'Not this day.', '2026-06-11': 'It went in.' } });
});
test('stops when a found day is not a real day of 2026, or was already named', () => {
  for (const bad of ['2026-06-31', '2025-06-11', '2026-06-01']) { const m = marks(); m.found = [bad]; assert.throws(() => run(m), new RegExp(bad)); }
});
test('stops when a named or found day has no words for its sheet', () => {
  const m = marks(); delete m.sheets['2026-06-11'];
  assert.throws(() => run(m), /2026-06-11/);
});
test('browser code gives the same entry code as the lock tool', async () => {
  for (const [i, s] of secrets.entries()) assert.equal(await entryCode(s), hashes[i].hash);
  assert.notEqual(await entryCode({ ...secrets[0], text: 'changed' }), hashes[0].hash);
});
test('browser code draws the same dates as the lock tool', async () => {
  const { drawDates: node } = await import('../tool/lib.mjs');
  const r = await sha256Hex(new TextEncoder().encode('x'));
  assert.deepEqual(await drawDates(r), node(r));
});
test('finds the memo in a Solana answer', () => {
  const tx = { transaction: { message: { instructions: [{ program: 'spl-memo', parsed: 'hello' }] } }, meta: { err: null } };
  assert.equal(memoFrom(tx), 'hello');
  assert.equal(memoFrom({ ...tx, meta: { err: {} } }), null);
  assert.equal(memoFrom(null), null);
});
