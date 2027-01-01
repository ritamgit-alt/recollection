import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { YEAR, indexOf, wallGrid, wallSpot, turnAt, fallAt, rippleAt } from '../web/src/year.js';
import { yearFile, countNamed } from '../web/src/theirs.js';
import { claim } from '../web/src/claim.js';
import { readFileSync } from 'node:fs';
import { fingerprintWith, STEPS, sortOfEntries } from '../web/src/proof.js';
import { entryCode } from '../site/verify.js';

test('the year has 365 days in order, and finds each one again', () => {
  assert.equal(YEAR.length, 365);
  assert.equal(YEAR[0].date, '2026-01-01');
  assert.equal(YEAR[364].date, '2026-12-31');
  assert.equal(indexOf('2026-03-10'), 68);
});

for (const [name, space] of [['a wide screen', { x: 60, y: 250, w: 1300, h: 600 }], ['a phone', { x: 16, y: 260, w: 343, h: 500 }]]) {
  test(`every sheet fits inside the wall and none overlap on ${name}`, () => {
    const grid = wallGrid(space), seen = new Set();
    for (const day of YEAR) {
      const s = wallSpot(day, grid);
      assert.ok(s.x - grid.sheetW / 2 >= space.x - 0.01 && s.x + grid.sheetW / 2 <= space.x + space.w + 0.01, day.date);
      assert.ok(s.y - grid.sheetH / 2 >= space.y - 0.01 && s.y + grid.sheetH / 2 <= space.y + space.h + 0.01, day.date);
      seen.add(`${Math.round(s.x)},${Math.round(s.y)}`);
    }
    assert.equal(seen.size, 365);
    assert.ok(grid.stepX > grid.sheetW && grid.stepY > grid.sheetH);
  });
}
test('a wide wall has one row for each month', () => {
  const grid = wallGrid({ x: 0, y: 0, w: 1300, h: 600 });
  assert.equal(wallSpot(YEAR[indexOf('2026-03-01')], grid).y, wallSpot(YEAR[indexOf('2026-03-31')], grid).y);
  assert.equal(grid.byMonth, true);
});

test('the year turns completely, and in a wave from left to right', () => {
  for (const across of [0, 0.5, 1]) { assert.equal(turnAt(across, 0), 0); assert.equal(turnAt(across, 1), 1); }
  assert.ok(turnAt(0, 0.5) > turnAt(1, 0.5));
});
test('every sheet has fallen at the end and none at the start', () => {
  for (const luck of [0, 0.5, 1]) { assert.equal(fallAt(luck, 0), 0); assert.equal(fallAt(luck, 1), 1); }
});

test('the fingerprint holds for the locked words and breaks when one letter changes', async () => {
  const entry = { id: 'C01', salt: 'ab'.repeat(32), text: 'Stayed in.' };
  const raw = JSON.stringify({ entries: [{ id: 'C01', hash: await entryCode(entry) }, { id: 'C02', hash: 'ff' }] }, null, 2);
  const real = createHash('sha256').update(raw).digest('hex');
  assert.equal(await fingerprintWith(raw, entry, entry.text), real);
  assert.notEqual(await fingerprintWith(raw, entry, 'Stayed in,'), real);
});

test('a ripple reaches near sheets first and then dies away', () => {
  assert.equal(rippleAt(600, 0.1), 0);
  assert.notEqual(rippleAt(100, 0.25), 0);
  assert.ok(Math.abs(rippleAt(100, 4)) < 0.01);
});

test('the visitor\'s file lists their days in order, one line each', () => {
  const file = yearFile({ '2026-07-04': 'Beach.', '2026-03-10': 'Two\nlines', '2026-01-02': '' }, '2026-12-31T20:00:00.000Z');
  assert.equal(file, 'My 2026, from memory\nLocked 2026-12-31T20:00:00.000Z\n\n2026-03-10  Two lines\n2026-07-04  Beach.\n');
});
test('a day the visitor could not remember is not counted as named', () => {
  assert.equal(countNamed({ '2026-03-10': '', '2026-07-04': 'Beach.' }), 1);
});

test('a claim seen again before writing keeps that note, out of its sentence', () => {
  const c = claim({ text: 'What: I went out (seen recently)\nWhen: 1 June\nWhere: \nSure: 90' });
  assert.equal(c.What, 'I went out');
  assert.equal(c.seen, true);
  assert.equal(claim({ text: 'What: I went out\nWhen: 1 June\nWhere: \nSure: 90' }).seen, false);
});

const read = (p) => JSON.parse(readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8'));
const draw = async (answer) => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => { assert.match(String(url), /drand.*6776261/); return answer(); };
  try { return await STEPS[2][1]({ dice: read('dice.json'), receipts: [read('lock1.receipt.json')] }); } finally { globalThis.fetch = real; }
};
test('the dice check asks drand for the number', async () => {
  const { randomness } = read('dice.json');
  const out = await draw(() => Response.json({ round: 6776261, randomness }));
  assert.equal(out.ok, true);
  assert.match(out.text, /drand/);
});
test('the dice check fails when drand has a different number', async () => {
  assert.equal((await draw(() => Response.json({ round: 6776261, randomness: 'ab'.repeat(32) }))).ok, false);
});
test('the dice check says so when drand does not answer', async () => {
  const out = await draw(() => { throw new Error('offline'); });
  assert.equal(out.ok, true);
  assert.match(out.text, /didn’t answer.*my copy/);
});
test('the entries on the page are counted by kind', () => {
  assert.equal(sortOfEntries([{ id: 'C01', verdict: 'right' }, { id: 'D-2026-03-10', verdict: 'none' }, { id: 'P01' }, { id: 'S01' }]), '2 entries, 1 paragraph of my page, and my note about what I’d already seen');
});
