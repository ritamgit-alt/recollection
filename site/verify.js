// Proof check. Runs in the visitor's browser, and in Node for the tests.
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const bytes = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
const utf8 = (s) => new TextEncoder().encode(s);
const pad = (n) => String(n).padStart(2, '0');

export const sha256Hex = async (data) => hex(await crypto.subtle.digest('SHA-256', data));

export async function entryCode({ id, salt, text }) {
  const a = bytes(salt), b = utf8(`${id}\n${text}`), all = new Uint8Array(a.length + b.length);
  all.set(a); all.set(b, a.length);
  return sha256Hex(all);
}

export async function drawDates(randomness) {
  return Promise.all([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(async (month) => {
    const days = month === 12 ? 30 : new Date(Date.UTC(2026, month, 0)).getUTCDate();
    const n = BigInt('0x' + await sha256Hex(utf8(`${randomness}:2026-${pad(month)}`)));
    return `2026-${pad(month)}-${pad(Number(n % BigInt(days)) + 1)}`;
  }));
}

export const beaconIsSound = async (d) => await sha256Hex(bytes(d.signature)) === d.randomness;

export const drandUrl = (round) => `https://api.drand.sh/public/${round}`;
export async function readDrand(round) {
  const res = await fetch(drandUrl(round));
  if (!res.ok) throw new Error(`drand answered ${res.status}`);
  return (await res.json()).randomness;
}

export function memoFrom(tx) {
  if (!tx || tx.meta?.err) return null;
  return tx.transaction.message.instructions.find((i) => i.program === 'spl-memo')?.parsed ?? null;
}

export async function readSolana(signature) {
  const res = await fetch('https://api.devnet.solana.com', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction',
      params: [signature, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 }] }),
  });
  if (!res.ok) throw new Error(`Solana answered ${res.status}`);
  const { result, error } = await res.json();
  if (error) throw new Error(error.message);
  return result;
}
