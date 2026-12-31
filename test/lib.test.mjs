import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, createPublicKey, verify } from 'node:crypto';
import * as L from '../tool/lib.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const SRC = `# Already seen
> hint, ignored
A made-up recap screen.

# My page
First made-up paragraph.

Second made-up paragraph.

# Claims
## 1
What: I ate soup.
When: around 5 May
Where: home
Sure: 70
## 2
What:
When:
Where:
Sure:
## 3
What: I lost a glove.
When: February
Where: a bus
Sure: 40%
`;

test('canonical text ignores line endings, trailing spaces and accent encoding', () => {
  assert.equal(L.canonical('  cafe\u0301 \r\nb  \n\n'), 'caf\u00e9\nb');
});
test('statement splits into seen, paragraphs and filled-in claims', () => {
  assert.deepEqual(L.parseStatement(SRC).map((e) => e.id), ['S01', 'P01', 'P02', 'C01', 'C03']);
});
test('hint lines never reach the locked text', () => {
  assert.equal(L.parseStatement(SRC)[0].text, 'A made-up recap screen.');
});
test('a claim without a date is refused by number, without quoting it', () => {
  const bad = SRC.replace('When: February\n', 'When:\n');
  assert.throws(() => L.parseStatement(bad), (e) => /Claim 3.*When/.test(e.message) && !/glove/.test(e.message));
});
test('a claim needs a confidence from 0 to 100', () => {
  assert.throws(() => L.parseStatement(SRC.replace('Sure: 70', 'Sure: 170')), /Claim 1.*Sure/);
});
test('two claims with the same number are refused', () => {
  assert.throws(() => L.parseStatement(SRC.replace('## 3', '## 1')), /Claim 1.*twice/);
});
test('text under an unknown heading is refused instead of silently dropped', () => {
  assert.throws(() => L.parseStatement(SRC + '\n# Extra\nhello\n'), /Extra/);
});
test('days need an answer for every drawn date', () => {
  const src = '## 2026-01-04\nI do not remember.\n## 2026-02-09\n> hint\n';
  assert.throws(() => L.parseDays(src, ['2026-01-04', '2026-02-09']), /2026-02-09/);
});
test('days become one entry per date', () => {
  const src = '## 2026-01-04\nI do not remember.\n## 2026-02-09\nSnow.\n';
  assert.deepEqual(L.parseDays(src, ['2026-01-04', '2026-02-09']),
    [{ id: 'D-2026-01-04', text: 'I do not remember.' }, { id: 'D-2026-02-09', text: 'Snow.' }]);
});
test('a date that was not drawn is refused', () => {
  assert.throws(() => L.parseDays('## 2026-01-05\nx\n', ['2026-01-04']), /2026-01-05/);
});
test('identical entries get different hashes and 32-byte salts', () => {
  const { hashes, secrets } = L.lockEntries([{ id: 'C01', text: 'same' }, { id: 'C02', text: 'same' }]);
  assert.notEqual(hashes[0].hash, hashes[1].hash);
  assert.match(secrets[0].salt, /^[0-9a-f]{64}$/);
  assert.notEqual(secrets[0].salt, secrets[1].salt);
});
test('hash is sha256 of salt bytes, id, newline, text', () => {
  const { hashes, secrets } = L.lockEntries([{ id: 'C01', text: 'soup' }]);
  assert.equal(hashes[0].hash, sha(Buffer.concat([Buffer.from(secrets[0].salt, 'hex'), Buffer.from('C01\nsoup')])));
});
test('a true reveal passes; changed text, salt or id fails', () => {
  const { hashes, secrets: [s] } = L.lockEntries([{ id: 'C01', text: 'soup' }, { id: 'C02', text: 'tea' }]);
  const m = { entries: hashes };
  assert.equal(L.checkReveal(m, s), true);
  assert.equal(L.checkReveal(m, { ...s, text: 'stew' }), false);
  assert.equal(L.checkReveal(m, { ...s, salt: '00'.repeat(32) }), false);
  assert.equal(L.checkReveal(m, { ...s, id: 'C02' }), false);
});
test('manifest holds hashes and rules but no salt or private text', () => {
  const { hashes, secrets } = L.lockEntries([{ id: 'C01', text: 'secret soup' }]);
  const m = L.buildManifest({ lock: 1, entries: hashes, rules: 'Rules.', now: new Date('2026-12-31T10:00:00Z') });
  assert.ok(!m.includes('secret soup') && !m.includes(secrets[0].salt));
  assert.equal(JSON.parse(m).rules, 'Rules.');
  assert.equal(L.fingerprint(m), sha(m));
});
const info = { genesis_time: 1595431050, period: 30 };
test('round numbers match the real round seen on 30 December', () => {
  assert.equal(L.roundTime(info, 6774151), (1595431050 + 6774150 * 30) * 1000);
  assert.equal(L.roundAt(info, L.roundTime(info, 6774151)), 6774151);
});
test('a time between rounds gives the next round, never an earlier one', () => {
  assert.equal(L.roundAt(info, L.roundTime(info, 100) + 1), 101);
});
const beacon = { round: 6774151, randomness: '49519adabf7569c8c8c11b9954f6f403bdb0bc2e152291143674ffb6dfc7cb91', signature: 'b4066a664c7611d378ff4db9d9792bde046a732c473eb15373a67c2edd28f3788fce38084f4beeb8551c57b4c2f13d2303fda97a564530411e0424d0f0f4949b30ddf965c575890e01536f561043e0b8e32e0fc5ce72ef23595e4c624fe1d489' };
test('real dice result passes; wrong round or altered number fails', () => {
  assert.equal(L.checkBeacon(beacon, 6774151), true);
  assert.equal(L.checkBeacon(beacon, 6774152), false);
  assert.equal(L.checkBeacon({ ...beacon, randomness: '00'.repeat(32) }, 6774151), false);
});
test('dice give 11 valid dates, one per month, none in March', () => {
  for (let i = 0; i < 300; i++) {
    const d = L.drawDates(sha(String(i)));
    assert.equal(d.length, 11);
    assert.deepEqual(d.map((x) => x.slice(5, 7)), ['01', '02', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
    for (const x of d) assert.equal(new Date(x + 'T00:00:00Z').toISOString().slice(0, 10), x);
    assert.notEqual(d[10], '2026-12-31');
  }
});
test('the same dice number always gives the same dates', () => {
  assert.deepEqual(L.drawDates(beacon.randomness), L.drawDates(beacon.randomness));
});
test('every day of January can come up', () => {
  const s = new Set(); for (let i = 0; i < 2000; i++) s.add(L.drawDates(sha('j' + i))[0]);
  assert.equal(s.size, 31);
});
test('base58 matches known Solana addresses both ways', () => {
  assert.equal(L.base58(Buffer.alloc(32)), '1'.repeat(32));
  const memo = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
  assert.equal(L.unbase58(memo).length, 32);
  assert.equal(L.base58(L.unbase58(memo)), memo);
});
test('memo transaction carries the memo and a valid signature', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const tx = L.memoTransaction({ privateKey, blockhash: '1'.repeat(32), memo: 'recollection test' });
  assert.equal(tx[0], 1);
  const sig = tx.subarray(1, 65), msg = tx.subarray(65);
  assert.ok(verify(null, msg, publicKey, sig));
  assert.ok(msg.includes(Buffer.from('recollection test')));
  assert.ok(msg.includes(createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(-32)));
});
