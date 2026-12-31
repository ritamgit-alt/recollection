// Runs the real command against a small local stand-in for drand and Solana.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../tool/lock.mjs', import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const claims = (n) => Array.from({ length: n }, (_, i) => `## ${i + 1}\nWhat: made-up event ${i + 1} zebra\nWhen: around May\nWhere:\nSure: 50\n`).join('');
const statement = (n = 12) => `# Already seen\nNothing.\n\n# My page\nA made-up zebra year.\n\n# Claims\n${claims(n)}`;

async function world(t, { genesis = Math.floor(Date.now() / 1000) - 3000, period = 1, disagree = false } = {}) {
  const sent = [];
  const server = createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
      const reply = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.endsWith('/info')) return reply({ genesis_time: genesis, period, hash: 'x' });
      const m = req.url.match(/^\/(a|b)\/public\/(\d+)$/);
      if (m) {
        if (genesis + (m[2] - 1) * period > Date.now() / 1000) return reply({}, 404);
        const signature = sha(m[2] + (disagree && m[1] === 'b' ? 'other' : ''));
        return reply({ round: Number(m[2]), signature, randomness: sha(Buffer.from(signature, 'hex')) });
      }
      const q = JSON.parse(body);
      const result = { getLatestBlockhash: { value: { blockhash: '1'.repeat(32) } }, getBalance: { value: 1e9 },
        getTransaction: { slot: 5, blockTime: Math.floor(Date.now() / 1000) } }[q.method];
      if (q.method === 'sendTransaction') { sent.push(Buffer.from(q.params[0], 'base64')); return reply({ id: 1, result: 'SIG' }); }
      reply({ id: 1, result });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const dir = mkdtempSync(join(tmpdir(), 'recollection-'));
  const run = (...args) => new Promise((done) => {
    const p = spawn(process.execPath, [TOOL, ...args], { env: { ...process.env, RECOLLECTION_DIR: dir, RECOLLECTION_DRAND: `${base}/a,${base}/b`, RECOLLECTION_RPC: `${base}/rpc` } });
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => done({ code, out }));
  });
  const put = (n, t) => writeFileSync(join(dir, 'private', n), t);
  const read = (...p) => readFileSync(join(dir, ...p), 'utf8');
  return { run, put, read, dir, sent };
}

describe('command', { concurrency: 4, timeout: 40000 }, () => {
test('start makes the writing file and never overwrites it', async (t) => {
  const w = await world(t);
  assert.equal((await w.run('start')).code, 0);
  assert.match(w.read('private', 'memory.md'), /# Claims/);
  w.put('memory.md', 'mine');
  assert.notEqual((await w.run('start')).code, 0);
  assert.equal(w.read('private', 'memory.md'), 'mine');
});
test('the untouched template cannot be locked', async (t) => {
  const w = await world(t); await w.run('start');
  assert.notEqual((await w.run('lock1')).code, 0);
  assert.ok(!existsSync(join(w.dir, 'public', 'lock1.json')));
});
test('eleven claims are refused, twelve are accepted', async (t) => {
  const w = await world(t); await w.run('start');
  w.put('memory.md', statement(11));
  assert.match((await w.run('lock1')).out, /11 claims/);
  w.put('memory.md', statement(12));
  assert.equal((await w.run('lock1')).code, 0);
});
test('nothing public or printed contains the private text or a salt', async (t) => {
  const w = await world(t); await w.run('start'); w.put('memory.md', statement());
  const a = await w.run('check'), b = await w.run('lock1');
  const shown = a.out + b.out + readdirSync(join(w.dir, 'public')).map((f) => w.read('public', f)).join('');
  assert.ok(!/zebra/.test(shown));
  for (const s of JSON.parse(w.read('private', 'lock1.secret.json')).secrets) assert.ok(!shown.includes(s.salt));
  assert.equal(statSync(join(w.dir, 'private', 'lock1.secret.json')).mode & 0o077, 0);
});
test('a finished lock cannot be made again', async (t) => {
  const w = await world(t); await w.run('start'); w.put('memory.md', statement()); await w.run('lock1');
  const before = w.read('public', 'lock1.json');
  assert.notEqual((await w.run('lock1')).code, 0);
  assert.equal(w.read('public', 'lock1.json'), before);
});
test('dice cannot be read before their time', async (t) => {
  const w = await world(t); await w.run('start'); w.put('memory.md', statement()); await w.run('lock1', '--dice-in', '30');
  const r = await w.run('dice');
  assert.notEqual(r.code, 0); assert.match(r.out, /not yet/i);
});
test('dice are refused when the two servers disagree', async (t) => {
  const w = await world(t, { disagree: true }); await w.run('start'); w.put('memory.md', statement());
  await w.run('lock1', '--dice-in', '0');
  await new Promise((r) => setTimeout(r, 1500));
  const r = await w.run('dice');
  assert.notEqual(r.code, 0); assert.match(r.out, /disagree/);
});
test('full run: lock, publish, dice, lock again, publish, reveal', async (t) => {
  const w = await world(t); await w.run('start'); w.put('memory.md', statement());
  await w.run('lock1', '--dice-in', '0.08');
  assert.notEqual((await w.run('publish', '1')).code, 0, 'publishing needs --yes');
  assert.equal(w.sent.length, 0);
  assert.equal((await w.run('key', '--yes')).code, 0);
  assert.equal((await w.run('publish', '1', '--yes')).code, 0);
  assert.ok(w.sent[0].includes(Buffer.from(sha(w.read('public', 'lock1.json')))));
  await new Promise((r) => setTimeout(r, 6500));
  const d = await w.run('dice'); assert.equal(d.code, 0, d.out);
  const dates = JSON.parse(w.read('public', 'dice.json')).dates;
  assert.equal(dates.length, 12);
  assert.deepEqual(dates.filter((x) => x.how === 'chosen').map((x) => x.date), ['2026-03-10']);
  assert.notEqual((await w.run('lock2')).code, 0, 'empty answers are refused');
  w.put('days.md', dates.map((x) => `## ${x.date}\nI do not remember, zebra.\n`).join(''));
  const l2 = await w.run('lock2'); assert.equal(l2.code, 0, l2.out);
  const m2 = JSON.parse(w.read('public', 'lock2.json'));
  assert.equal(m2.previousLock, sha(w.read('public', 'lock1.json')));
  assert.equal((await w.run('publish', '2', '--yes')).code, 0);
  const rev = await w.run('reveal', 'C01'); assert.equal(rev.code, 0, rev.out);
  assert.match(rev.out, /matches/); assert.match(rev.out, /zebra/);
});
test('dice.json says whether the first lock was on chain before the dice', async (t) => {
  const w = await world(t); await w.run('start'); w.put('memory.md', statement()); await w.run('lock1', '--dice-in', '0');
  await new Promise((r) => setTimeout(r, 1500));
  const d = await w.run('dice'); assert.equal(d.code, 0, d.out);
  assert.equal(JSON.parse(w.read('public', 'dice.json')).firstLockOnChainBeforeDice, false);
  assert.match(d.out, /WARNING/);
});
});
