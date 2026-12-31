#!/usr/bin/env node
// Never prints private text, except for the one entry you ask to reveal.
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = process.env.RECOLLECTION_DIR || join(HERE, '..');
const DRAND = (process.env.RECOLLECTION_DRAND || 'https://api.drand.sh,https://drand.cloudflare.com').split(',');
const RPC = process.env.RECOLLECTION_RPC || 'https://api.devnet.solana.com';
const [command, ...args] = process.argv.slice(2);
const yes = args.includes('--yes');
const CHOSEN = '2026-03-10';

const priv = (f) => join(DIR, 'private', f);
const pub = (f) => join(DIR, 'public', f);
const read = (f) => readFileSync(f, 'utf8');
const json = (f) => JSON.parse(read(f));
const show = (o) => JSON.stringify(o, null, 2) + '\n';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function need(file, hint) { if (!existsSync(file)) throw new Error(hint); return file; }
function create(file, text, mode = 0o644) {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) throw new Error(`${file} already exists, and I never overwrite it.`);
  writeFileSync(file, text, { flag: 'wx', mode });
}
const when = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC (${new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} on this computer)`;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}.`);
  return res.json();
}
async function rpc(method, params) {
  const res = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body = await res.json().catch(() => ({ error: { message: `HTTP ${res.status}` } }));
  if (body.error) throw new Error(`Solana test network: ${body.error.message}`);
  return body.result;
}

function memory() {
  const entries = L.parseStatement(read(need(priv('memory.md'), 'Run "start" first.')));
  const count = (p) => entries.filter((e) => e.id.startsWith(p)).length;
  const problems = [];
  if (!count('P')) problems.push('"My page" is empty.');
  if (!count('S')) problems.push('"Already seen" is empty. Write "Nothing" if that is true.');
  if (count('C') < 12) problems.push(`Only ${count('C')} claims are filled in. You need at least 12.`);
  return { entries, problems, summary: `${count('S')} notes on what you had seen, ${count('P')} page paragraphs, ${count('C')} claims` };
}

function finish(n, entries, extra) {
  need(pub('rules.md'), 'Run "start" first.');
  if (existsSync(pub(`lock${n}.json`))) throw new Error(`Lock ${n} already exists, and I never overwrite it.`);
  const { secrets, hashes } = L.lockEntries(entries);
  const text = L.buildManifest({ lock: n, entries: hashes, now: new Date(), ...extra });
  create(priv(`lock${n}.secret.json`), show({ lock: n, secrets }), 0o600);
  create(pub(`lock${n}.json`), text);
  console.log(`Lock ${n} is made: ${hashes.length} entries.\nFingerprint: ${L.fingerprint(text)}`);
  console.log(`Back up private/lock${n}.secret.json in two private places now. Without it nothing can be proved later.`);
}

const commands = {
  start() {
    if (existsSync(priv('memory.md'))) throw new Error('private/memory.md already exists, and I never overwrite it.');
    create(priv('memory.md'), read(join(HERE, 'templates/memory.md')), 0o600);
    chmodSync(join(DIR, 'private'), 0o700);
    if (!existsSync(pub('rules.md'))) create(pub('rules.md'), read(join(HERE, 'templates/rules.md')));
    console.log('Ready. Write in private/memory.md.');
  },
  check() {
    const { problems, summary } = memory();
    console.log(`Found ${summary}.`);
    if (problems.length) throw new Error(problems.join('\n'));
    console.log('It can be locked.');
  },
  async lock1() {
    const { entries, problems, summary } = memory();
    if (problems.length) throw new Error(problems.join('\n'));
    const i = args.indexOf('--dice-in');
    const minutes = i < 0 ? 60 : Number(args[i + 1]);
    if (!(minutes >= 0)) throw new Error('--dice-in needs a number of minutes.');
    const info = await getJson(`${DRAND[0]}/info`);
    const round = L.roundAt(info, Date.now() + minutes * 60000);
    const at = L.roundTime(info, round);
    finish(1, entries, {
      rules: L.canonical(read(pub('rules.md'))),
      dice: { source: 'drand', chain: info.hash, round, time: new Date(at).toISOString(),
        method: 'For each month except March: sha256(randomness + ":2026-MM") modulo the number of days, plus 1. December uses 30 days.', chosenDate: CHOSEN },
    });
    console.log(`Locked ${summary}.\nThe dice fall at ${when(at)}. Publish lock 1 before then.`);
  },
  async dice() {
    const { dice } = json(need(pub('lock1.json'), 'Make lock 1 first.'));
    const at = Date.parse(dice.time);
    if (Date.now() < at) throw new Error(`Not yet. The dice fall at ${when(at)}.`);
    const seen = await Promise.all(DRAND.map((d) => getJson(`${d}/public/${dice.round}`)));
    if (!seen.every((b) => L.checkBeacon(b, dice.round))) throw new Error('A dice result failed its own check. Try again later.');
    if (new Set(seen.map((b) => b.randomness)).size !== 1) throw new Error('The dice servers disagree. Do not use this result.');
    const receipt = existsSync(pub('lock1.receipt.json')) ? json(pub('lock1.receipt.json')) : null;
    const before = Boolean(receipt?.blockTime && receipt.blockTime * 1000 < at);
    const dates = [...L.drawDates(seen[0].randomness).map((date) => ({ date, how: 'dice' })), { date: CHOSEN, how: 'chosen' }]
      .sort((a, b) => a.date.localeCompare(b.date));
    create(pub('dice.json'), show({ round: dice.round, time: dice.time, randomness: seen[0].randomness, signature: seen[0].signature, firstLockOnChainBeforeDice: before, dates }));
    const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    create(priv('days.md'), '> What did you do on each day? From memory only. "I don\'t remember" is a good answer.\n\n'
      + dates.map((x) => `## ${x.date} ${day(x.date)} (${x.how})\n\n`).join(''), 0o600);
    if (!before) console.log('WARNING: lock 1 has no Solana record from before the dice. Say so in the post, or show another public time.');
    console.log(`The dates are drawn. Write your answers in private/days.md:\n${dates.map((x) => `  ${x.date} (${x.how})`).join('\n')}`);
  },
  lock2() {
    const { dates } = json(need(pub('dice.json'), 'Draw the dice first.'));
    const entries = L.parseDays(read(priv('days.md')), dates.map((d) => d.date));
    finish(2, entries, { previousLock: L.fingerprint(read(pub('lock1.json'))) });
  },
  async key() {
    if (!yes) throw new Error('This makes a throwaway test-network key. Add --yes to do it.');
    const { privateKey } = generateKeyPairSync('ed25519');
    const address = L.base58(L.publicBytes(privateKey));
    create(priv('devnet-key.json'), show({ network: 'devnet', address, pkcs8: privateKey.export({ type: 'pkcs8', format: 'pem' }) }), 0o600);
    console.log(`Test-network address: ${address}\nIt needs free test SOL before it can publish.`);
  },
  async publish() {
    const n = args[0];
    if (!['1', '2'].includes(n)) throw new Error('Use "publish 1" or "publish 2".');
    const print = L.fingerprint(read(need(pub(`lock${n}.json`), `Make lock ${n} first.`)));
    if (existsSync(pub(`lock${n}.receipt.json`))) throw new Error(`Lock ${n} is already published.`);
    const memo = `To the Best of My Recollection, lock ${n}, sha256:${print}`;
    if (!yes) throw new Error(`This would publish the line below on Solana's public test network. Add --yes to do it.\n${memo}`);
    const key = json(need(priv('devnet-key.json'), 'Make a key first.'));
    if (!(await rpc('getBalance', [key.address, { commitment: 'confirmed' }])).value) throw new Error(`${key.address} has no test SOL yet.`);
    const { value } = await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]);
    const tx = L.memoTransaction({ privateKey: createPrivateKey(key.pkcs8), blockhash: value.blockhash, memo });
    const signature = await rpc('sendTransaction', [tx.toString('base64'), { encoding: 'base64', preflightCommitment: 'confirmed' }]);
    console.log(`Sent: ${signature}`);
    for (let i = 0; i < 30; i++) {
      const got = await rpc('getTransaction', [signature, { commitment: 'confirmed', encoding: 'json', maxSupportedTransactionVersion: 0 }]);
      if (got) {
        create(pub(`lock${n}.receipt.json`), show({ network: 'devnet', account: key.address, signature, slot: got.slot, blockTime: got.blockTime, memo }));
        return console.log(`Published. Solana's time: ${when(got.blockTime * 1000)}\nhttps://explorer.solana.com/tx/${signature}?cluster=devnet`);
      }
      await wait(1000);
    }
    throw new Error('Sent but not confirmed after 30 seconds. Check the signature above before sending again.');
  },
  reveal() {
    for (const n of [1, 2]) {
      if (!existsSync(priv(`lock${n}.secret.json`))) continue;
      const secret = json(priv(`lock${n}.secret.json`)).secrets.find((s) => s.id === args[0]);
      if (!secret) continue;
      if (!L.checkReveal(json(pub(`lock${n}.json`)), secret)) throw new Error('This entry does NOT match the lock.');
      return console.log(`${show({ lock: n, ...secret })}It matches lock ${n}.`);
    }
    throw new Error('No locked entry has that ID.');
  },
};

try {
  if (!Object.hasOwn(commands, command ?? '')) throw new Error(`Use one of: ${Object.keys(commands).join(', ')}`);
  await commands[command]();
} catch (e) { console.error(e.message); process.exitCode = 1; }
