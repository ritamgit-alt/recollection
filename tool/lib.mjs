// Core of the lock: pure functions, no network, no dependencies.
import { createHash, createPublicKey, randomBytes, sign } from 'node:crypto';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// ---------- reading the two memory files ----------

export function canonical(text) {
  return text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trim();
}

const clean = (src) => canonical(src).split('\n').filter((l) => !l.startsWith('>'));

function split(lines, prefix) {
  const parts = [];
  for (const line of lines) {
    if (line.startsWith(prefix)) parts.push({ title: line.slice(prefix.length).trim(), lines: [] });
    else if (parts.length) parts.at(-1).lines.push(line);
    else if (line.trim()) throw new Error(`There is text before the first "${prefix.trim()}" heading.`);
  }
  return parts;
}

const pad = (n) => String(n).padStart(2, '0');
const paragraphs = (lines) => canonical(lines.join('\n')).split(/\n\s*\n/).map(canonical).filter(Boolean);

function parseClaim({ title, lines }) {
  const field = { What: '', When: '', Where: '', Sure: '' };
  let key = null;
  for (const line of lines) {
    const m = line.match(/^(What|When|Where|Sure):\s*(.*)$/i);
    if (m) { key = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); field[key] = m[2]; }
    else if (line.trim()) {
      if (!key) throw new Error(`Claim ${title}: write after "What:", not above it.`);
      field[key] += `\n${line}`;
    }
  }
  for (const k in field) field[k] = canonical(field[k]);
  if (Object.values(field).every((v) => !v)) return null;
  if (!/^\d+$/.test(title)) throw new Error(`Claim headings must be numbers, like "## 7".`);
  for (const k of ['What', 'When']) if (!field[k]) throw new Error(`Claim ${title}: "${k}:" is empty.`);
  const sure = field.Sure.match(/^(\d{1,3})\s*%?$/);
  if (!sure || Number(sure[1]) > 100) throw new Error(`Claim ${title}: "Sure:" needs a number from 0 to 100.`);
  field.Sure = String(Number(sure[1]));
  return { id: `C${pad(Number(title))}`, text: Object.entries(field).map(([k, v]) => `${k}: ${v}`).join('\n') };
}

export function parseStatement(src) {
  const entries = [];
  for (const { title, lines } of split(clean(src), '# ')) {
    if (/^already seen$/i.test(title)) paragraphs(lines).forEach((text, i) => entries.push({ id: `S${pad(i + 1)}`, text }));
    else if (/^my page$/i.test(title)) paragraphs(lines).forEach((text, i) => entries.push({ id: `P${pad(i + 1)}`, text }));
    else if (/^claims$/i.test(title)) entries.push(...split(lines, '## ').map(parseClaim).filter(Boolean));
    else throw new Error(`Unknown heading "# ${title}". Use only: Already seen, My page, Claims.`);
  }
  const seen = new Set();
  for (const { id } of entries) {
    if (seen.has(id)) throw new Error(`${id.replace(/^C0*/, 'Claim ')} appears twice.`);
    seen.add(id);
  }
  return entries;
}

export function parseDays(src, dates) {
  const found = new Map();
  for (const { title, lines } of split(clean(src), '## ')) {
    const date = title.slice(0, 10);
    if (!dates.includes(date)) throw new Error(`${date} is not one of the chosen dates.`);
    if (found.has(date)) throw new Error(`${date} appears twice.`);
    found.set(date, canonical(lines.join('\n')));
  }
  return dates.map((date) => {
    if (!found.get(date)) throw new Error(`${date} has no answer. "I don't remember" is fine.`);
    return { id: `D-${date}`, text: found.get(date) };
  });
}

// ---------- locking ----------

const entryHash = ({ id, salt, text }) => sha256(Buffer.concat([Buffer.from(salt, 'hex'), Buffer.from(`${id}\n${text}`, 'utf8')]));

export function lockEntries(entries) {
  const secrets = entries.map(({ id, text }) => ({ id, salt: randomBytes(32).toString('hex'), text }));
  return { secrets, hashes: secrets.map((s) => ({ id: s.id, hash: entryHash(s) })) };
}

export function checkReveal(manifest, secret) {
  return manifest.entries.some((e) => e.id === secret.id && e.hash === entryHash(secret));
}

export function buildManifest({ lock, entries, now, ...rest }) {
  return JSON.stringify({
    project: 'To the Best of My Recollection', lock, madeAt: now.toISOString(),
    howToCheck: 'hash = sha256(salt bytes + id + "\\n" + text), text in UTF-8',
    ...rest, entries,
  }, null, 2) + '\n';
}

export const fingerprint = (manifestText) => sha256(manifestText);

// ---------- dice (drand, https://drand.love) ----------

export const roundTime = (info, round) => (info.genesis_time + (round - 1) * info.period) * 1000;
export const roundAt = (info, ms) => Math.ceil((ms / 1000 - info.genesis_time) / info.period) + 1;

// Checks internal consistency only; the caller also compares two independent servers.
export function checkBeacon(beacon, round) {
  return beacon.round === round && sha256(Buffer.from(beacon.signature, 'hex')) === beacon.randomness;
}

// One date per month except March, whose date (the 10th) is chosen, not drawn.
// 31 December is left out because it is the day of writing.
export function drawDates(randomness) {
  return [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => {
    const days = month === 12 ? 30 : new Date(Date.UTC(2026, month, 0)).getUTCDate();
    const n = BigInt('0x' + sha256(`${randomness}:2026-${pad(month)}`));
    return `2026-${pad(month)}-${pad(Number(n % BigInt(days)) + 1)}`;
  });
}

// ---------- Solana memo ----------

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';

export function base58(bytes) {
  let n = BigInt('0x' + (Buffer.from(bytes).toString('hex') || '0')), out = '';
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b !== 0) break; out = '1' + out; }
  return out;
}

export function unbase58(text) {
  let n = 0n;
  for (const c of text) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error('Not base58.');
    n = n * 58n + BigInt(i);
  }
  const hex = n === 0n ? '' : n.toString(16);
  const body = Buffer.from(hex.length % 2 ? '0' + hex : hex, 'hex');
  return Buffer.concat([Buffer.alloc(text.match(/^1*/)[0].length), body]);
}

function shortLength(n) {
  const out = [];
  do { out.push((n & 0x7f) | (n > 0x7f ? 0x80 : 0)); n >>= 7; } while (n);
  return Buffer.from(out);
}

export const publicBytes = (privateKey) => createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).subarray(-32);

export function memoTransaction({ privateKey, blockhash, memo }) {
  const data = Buffer.from(memo, 'utf8');
  const message = Buffer.concat([
    Buffer.from([1, 0, 1, 2]), publicBytes(privateKey), unbase58(MEMO_PROGRAM), unbase58(blockhash),
    Buffer.from([1, 1, 1, 0]), shortLength(data.length), data,
  ]);
  return Buffer.concat([Buffer.from([1]), sign(null, message, privateKey), message]);
}
