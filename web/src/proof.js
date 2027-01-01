import { beaconIsSound, drandUrl, drawDates, entryCode, memoFrom, readDrand, readSolana, sha256Hex } from '../../site/verify.js';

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

// C and D are the entries I marked. P is my page, a paragraph at a time. S is the note about what I had seen.
export function sortOfEntries(shown) {
  const marked = shown.filter((e) => e.verdict).length, page = shown.filter((e) => e.id[0] === 'P').length;
  return `${marked} entries, ${page} ${page === 1 ? 'paragraph' : 'paragraphs'} of my page, and my note about what I’d already seen`;
}

export const STEPS = [
  ['Matching every entry on this page to its code', async ({ shown, raw }) => {
    const locks = raw.map((r) => JSON.parse(r));
    for (const e of shown) {
      if (await entryCode(e) !== locks[e.lock - 1].entries.find((x) => x.id === e.id)?.hash) return { ok: false, text: `${e.id} does not match its code.` };
    }
    return { ok: true, text: `All ${shown.length} pieces of writing on this page match their codes, letter for letter: ${sortOfEntries(shown)}.` };
  }],
  ['Reading the first lock on Solana', (f) => chain(f, 0, 'My year was')],
  ['Drawing the days again', async ({ dice, receipts }) => {
    const live = await readDrand(dice.round).catch(() => null);
    if (live && live !== dice.randomness) return { ok: false, text: 'drand has a different number for that round.' };
    const drawn = await drawDates(live ?? dice.randomness), kept = dice.dates.filter((d) => d.how === 'dice').map((d) => d.date);
    const ok = await beaconIsSound(dice) && drawn.join() === kept.join() && Date.parse(dice.time) > receipts[0].blockTime * 1000;
    const from = live ? 'I just asked drand for its public number' : 'drand didn’t answer, so I used my copy of its public number';
    return { ok, link: drandUrl(dice.round), see: 'See it on drand', text: ok ? `${from} from ${dice.time.slice(11, 16)} UTC. It picks the same eleven days, and it came out after my year was locked.` : 'The public number picks different days.' };
  }],
  ['Reading the second lock on Solana', (f) => chain(f, 1, 'My twelve days were')],
];
