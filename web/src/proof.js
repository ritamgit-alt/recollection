import { beaconIsSound, drawDates, entryCode, memoFrom, readSolana, sha256Hex } from '../../site/verify.js';

const bytes = (s) => new TextEncoder().encode(s);

// The lock's fingerprint if this entry had said something else.
export async function fingerprintWith(raw, entry, text) {
  const locked = JSON.parse(raw).entries.find((e) => e.id === entry.id).hash;
  return sha256Hex(bytes(raw.replace(locked, await entryCode({ ...entry, text }))));
}

const time = (s) => new Date(s * 1000).toISOString().slice(11, 16);
const seeIt = (r) => `https://explorer.solana.com/tx/${r.signature}?cluster=devnet`;

async function chain({ raw, receipts }, i, what) {
  const code = await sha256Hex(bytes(raw[i])), r = receipts[i], tx = await readSolana(r.signature);
  if (!tx) return { ok: false, text: 'Solana no longer has this record. The test network is sometimes wiped.' };
  const ok = Boolean(memoFrom(tx)?.endsWith(`sha256:${code}`)) && tx.blockTime === r.blockTime;
  return { ok, link: seeIt(r), text: ok ? `${what} locked at ${time(tx.blockTime)} UTC on 31 December 2026, and the code still matches.` : 'The code on Solana is different.' };
}

export const STEPS = [
  ['Matching every entry on this page to its code', async ({ shown, raw }) => {
    const locks = raw.map((r) => JSON.parse(r));
    for (const e of shown) {
      if (await entryCode(e) !== locks[e.lock - 1].entries.find((x) => x.id === e.id)?.hash) return { ok: false, text: `${e.id} does not match its code.` };
    }
    return { ok: true, text: `All ${shown.length} entries on this page match their codes, letter for letter.` };
  }],
  ['Reading the first lock on Solana', (f) => chain(f, 0, 'My year was')],
  ['Drawing the days again', async ({ dice, receipts }) => {
    const drawn = await drawDates(dice.randomness), kept = dice.dates.filter((d) => d.how === 'dice').map((d) => d.date);
    const ok = await beaconIsSound(dice) && drawn.join() === kept.join() && Date.parse(dice.time) > receipts[0].blockTime * 1000;
    return { ok, text: ok ? `The public number from ${dice.time.slice(11, 16)} UTC picks the same eleven days. It came out after my year was locked.` : 'The public number picks different days.' };
  }],
  ['Reading the second lock on Solana', (f) => chain(f, 1, 'My twelve days were')],
];
