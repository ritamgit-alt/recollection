import { beaconIsSound, drawDates, entryCode, memoFrom, readSolana, sha256Hex } from './verify.js';

const $ = (id) => document.getElementById(id);
const get = async (f) => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };
const site = await (await get('data.json')).json();
const by = Object.fromEntries(site.shown.map((e) => [e.id, e]));
const WORDS = { right: 'Right', date: 'Wrong date', wrong: 'Wrong', none: 'No record' };

// Builds elements from text only, so nothing in the data can become HTML.
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
}
const claim = (e) => Object.fromEntries(e.text.split('\n').map((l) => l.match(/^(What|When|Where|Sure): ?(.*)$/)?.slice(1)).filter(Boolean));
const plain = (what) => what.replace(/ \(seen recently\)$/, '');
const verdict = (e) => el('span', { className: `verdict ${e.verdict}` }, WORDS[e.verdict]);

function corrected(text, strike) {
  if (!strike) return [text];
  const [a, b] = text.split(strike[0]);
  return [a, el('span', { className: 'fix' }, el('s', {}, strike[0]), ' ', el('ins', {}, strike[1])), b];
}

// ---------- opening ----------
$('march').textContent = by['D-2026-03-10'].text;
const KEY = 'my-10-march';
let mine = null;
try { mine = localStorage.getItem(KEY); } catch { /* storage is off: the answer lasts until the page closes */ }
function keep(text) {
  mine = text;
  try { localStorage.setItem(KEY, text); } catch { /* same as above */ }
  showMine();
}
function showMine() {
  if (mine != null) $('yours').value = mine;
  $('kept').textContent = mine == null ? '' : mine ? 'Kept. You’ll need it at the end.' : 'That’s an honest answer. Neither did I.';
  const turn = $('turn');
  if (mine) turn.replaceChildren('You wrote: ', el('span', { className: 'ink' }, `“${mine}”`), ' Open your photos and go to 10 March 2026. Then look at what you left out.');
  else turn.textContent = 'Write down what you did on 10 March 2026. Then open your photos, go to that day, and look at what you left out.';
}
$('ask').addEventListener('submit', (ev) => { ev.preventDefault(); keep($('yours').value.trim()); $('mine').scrollIntoView(); });
$('blank').addEventListener('click', () => { keep(''); $('mine').scrollIntoView(); });
showMine();

// ---------- my page ----------
const PAGES = ['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08', 'P09'];
const corrections = [];
for (const id of PAGES) {
  const e = by[id];
  if (!e) { $('page').append(el('p', { className: 'para secret' }, 'I kept this paragraph private.')); continue; }
  const p = el('p', { className: 'ink' });
  const spots = [];
  const notes = el('ul', { className: 'notes' });
  let rest = e.text;
  for (const m of e.marks) {
    const at = rest.indexOf(m.find);
    const phrase = el('mark', { className: m.verdict }, m.find);
    p.append(rest.slice(0, at), phrase);
    if (m.add) p.append(el('span', { className: 'add' }, ` ${m.add}`));
    if (m.note) { const li = el('li', { className: m.verdict }, m.note); notes.append(li); spots.push([phrase, li]); }
    rest = rest.slice(at + m.find.length);
  }
  p.append(rest);
  const waiting = e.marks.filter((m) => m.verdict === 'unchecked').length;
  if (waiting) notes.append(el('li', { className: 'none' }, waiting === 1 ? 'One sentence here is still to be checked.' : `${waiting === 2 ? 'Two' : waiting} sentences here are still to be checked.`));
  $('page').append(el('div', { className: 'para' }, p, notes));
  corrections.push(spots);
}
// Each note sits in the margin on the line it is about, or just below the note before it.
const wide = matchMedia('(min-width: 75rem)');
function settle() {
  for (const spots of corrections) {
    let free = 0;
    for (const [phrase, li] of spots) {
      const top = Math.max(phrase.offsetTop, free), gap = top - free;
      li.style.marginTop = wide.matches && gap > 0 ? `${Math.round(gap / 32) * 32}px` : '';
      free = top + li.offsetHeight;
    }
  }
}
document.querySelectorAll('[name=view]').forEach((r) => r.addEventListener('change', () => { $('page').dataset.view = r.value; settle(); }));
addEventListener('resize', settle);
document.fonts.ready.then(settle);

// ---------- believe me ----------
let turnNo = 0, agreed = 0, judged = 0;
function ask() {
  const e = by[site.game[turnNo]], c = claim(e);
  const row = el('div', { className: 'row' }, el('p', { className: 'ink' }, `${plain(c.What)}, ${c.When}.`), el('p', { className: 'print sure' }, `I was ${c.Sure}% sure.`));
  const choose = (believed) => answer(e, c, believed);
  const yes = el('button', { type: 'button', onclick: () => choose(true) }, 'I believe it');
  const no = el('button', { type: 'button', className: 'quiet', onclick: () => choose(false) }, 'I doubt it');
  $('card').replaceChildren(row, el('div', { className: 'buttons' }, yes, no));
}
function answer(e, c, believed) {
  const right = e.verdict === 'right';
  let line = 'Nobody can tell. ';
  if (e.verdict !== 'none') {
    judged++;
    if (believed === right) agreed++;
    line = right ? (believed ? 'You were right to. ' : 'I had this one. ') : (believed ? 'I fooled us both. ' : 'Good call. ');
  }
  turnNo++;
  const more = turnNo < site.game.length;
  const next = el('button', { type: 'button', onclick: more ? () => { ask(); $('card').querySelector('button').focus(); } : finish }, more ? 'Next sentence' : 'See how you did');
  $('card').replaceChildren(
    el('div', { className: 'row' }, verdict(e), el('p', { className: 'ink' }, ...corrected(`${plain(c.What)}, ${c.When}.`, e.strike)), el('p', { className: 'print' }, line, el('span', { className: `record ${e.verdict}` }, e.record))),
    el('div', { className: 'buttons' }, next));
  next.focus({ preventScroll: true });
}
function finish() {
  $('card').replaceChildren(
    el('p', { className: 'ink' }, `You called ${agreed} of ${judged}.`),
    el('p', { className: 'print' }, `The other ${site.game.length - judged} have no record, so nobody can call those. Not even me.`),
    el('div', { className: 'buttons' }, el('button', { type: 'button', className: 'quiet', onclick: () => { turnNo = agreed = judged = 0; ask(); } }, 'Start again')));
}
ask();

// ---------- twelve days ----------
const days = site.shown.filter((e) => e.id.startsWith('D-'));
const opened = new Set();
const dateOf = (e) => new Date(`${e.id.slice(2)}T12:00:00Z`);
const say = (e, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(dateOf(e));
let today = 0;
days.forEach((e, i) => $('tabs').append(el('button', { type: 'button', onclick: () => showDay(i) }, say(e, { day: 'numeric', month: 'short' }))));
function showDay(i) {
  today = i;
  [...$('tabs').children].forEach((b, n) => (n === i ? b.setAttribute('aria-current', 'date') : b.removeAttribute('aria-current')));
  const e = days[i], open = opened.has(i);
  const found = el('div', { className: `found ${e.verdict}` });
  if (!open) found.append(el('div', { className: 'buttons', style: 'min-height:4rem' }, el('button', { type: 'button', onclick: () => { opened.add(i); showDay(i); $('next').focus({ preventScroll: true }); } }, 'Open the records')));
  else {
    found.append(el('p', { className: e.verdict === 'none' ? 'pencil' : '' }, e.record));
    if (e.missing) found.append(el('p', { className: 'left' }, e.verdict === 'none' ? 'What I found instead' : 'What I left out'), el('ul', {}, ...e.missing.map((m) => el('li', {}, m))));
    if (e.after) found.append(el('p', { className: 'after' }, 'What I said when I saw it: ', el('span', { className: 'ink', style: 'font-size:inherit' }, `“${e.after}”`)));
    if (!e.missing && e.verdict === 'none') found.append(el('div', { className: 'blank' }));
  }
  const chosen = e.id === 'D-2026-03-10';
  $('day').replaceChildren(
    el('div', { className: 'spread row' }, open && verdict(e),
      el('p', { className: 'date' }, `${say(e, { weekday: 'long', day: 'numeric', month: 'long' })}${chosen ? ', the day I chose' : ''}`),
      el('p', { className: 'ink' }, ...corrected(e.text, open && e.strike)), found),
    el('div', { className: 'turn' },
      el('button', { type: 'button', className: 'quiet', disabled: i === 0, onclick: () => showDay(i - 1) }, 'Day before'),
      el('button', { type: 'button', className: 'quiet', id: 'next', disabled: i === days.length - 1, onclick: () => showDay(i + 1) }, 'Next day')));
}
showDay(0);

// ---------- 365 lines ----------
const { named, found } = site.year;
for (let m = 0; m < 12; m++) {
  const month = el('div', { className: 'month' }, el('span', {}, new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(Date.UTC(2026, m, 1))));
  for (let d = 1; d <= new Date(Date.UTC(2026, m + 1, 0)).getUTCDate(); d++) {
    const day = `2026-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    month.append(el('i', { className: named.includes(day) ? 'mine' : found.includes(day) ? 'theirs' : '' }));
  }
  $('months').append(month);
}
$('lines').append('This is 2026, one line for each day. ', el('span', { className: 'mineword' }, `I named ${named.length} days myself.`), ' ', el('span', { className: 'red' }, `The records gave me back ${found.length} more.`), ` This page has nothing for the other ${365 - named.length - found.length}.`);

// ---------- every entry ----------
const n = site.count;
$('tally').textContent = `The records back ${n.right} of the ${n.total} entries I locked. ${n.date} have the wrong date, ${n.wrong} is plainly wrong, and ${n.none} have no record at all. I kept ${n.private} private. ${n.unchecked ? `${n.unchecked} are still to be checked.` : ''}`;
for (const e of site.shown.filter((x) => x.verdict)) {
  const c = e.id[0] === 'C' ? claim(e) : null;
  const text = c ? `${plain(c.What)}, ${c.When}.` : `${say(e, { day: 'numeric', month: 'long' })}: ${e.text}`;
  $('all').append(el('li', { className: 'row' }, verdict(e), el('p', { className: 'ink' }, ...corrected(text, e.strike)), el('p', { className: `print record ${e.verdict}`, style: 'margin-top:0' }, e.record)));
}
$('seen').textContent = by.S01.text;

// ---------- proof ----------
const time = (s) => new Date(s * 1000).toISOString().slice(11, 16);
const STEPS = [
  ['Matching every entry on this page to its code', async (f) => {
    for (const e of site.shown) {
      const locked = f.locks[e.lock - 1].entries.find((x) => x.id === e.id)?.hash;
      if (await entryCode(e) !== locked) return [false, `${e.id} does not match its code.`];
    }
    return [true, `All ${site.shown.length} entries on this page match their codes, letter for letter.`];
  }],
  ['Reading the first lock on Solana', (f) => chain(f, 0, 'My year was')],
  ['Drawing the dice again', async (f) => {
    const drawn = await drawDates(f.dice.randomness), kept = f.dice.dates.filter((d) => d.how === 'dice').map((d) => d.date);
    const ok = await beaconIsSound(f.dice) && drawn.join() === kept.join() && Date.parse(f.dice.time) > f.receipts[0].blockTime * 1000;
    return [ok, ok ? `The public dice number from ${f.dice.time.slice(11, 16)} UTC gives the same eleven days. It came out after my year was locked.` : 'The dice give different days.'];
  }],
  ['Reading the second lock on Solana', (f) => chain(f, 1, 'My twelve days were')],
];
async function chain(f, i, what) {
  const code = await sha256Hex(f.raw[i]), r = f.receipts[i];
  const tx = await readSolana(r.signature);
  if (!tx) return [false, 'Solana no longer has this record. The test network is sometimes wiped.'];
  const ok = memoFrom(tx)?.endsWith(`sha256:${code}`) && tx.blockTime === r.blockTime;
  const link = el('a', { href: `https://explorer.solana.com/tx/${r.signature}?cluster=devnet`, target: '_blank', rel: 'noopener' }, 'See it on Solana');
  return [ok, ok ? `${what} locked at ${time(tx.blockTime)} UTC on 31 December 2026, and the code still matches. ` : 'The code on Solana is different. ', link];
}
$('check').addEventListener('click', async () => {
  $('check').disabled = true;
  $('steps').replaceChildren();
  try {
    const raw = await Promise.all([1, 2].map(async (k) => (await get(`proof/lock${k}.json`)).arrayBuffer()));
    const f = { raw, locks: raw.map((b) => JSON.parse(new TextDecoder().decode(b))),
      receipts: await Promise.all([1, 2].map(async (k) => (await get(`proof/lock${k}.receipt.json`)).json())), dice: await (await get('proof/dice.json')).json() };
    for (const [label, run] of STEPS) {
      const li = el('li', {}, label);
      $('steps').append(li);
      try { const [ok, ...text] = await run(f); li.className = ok ? 'ok' : 'bad'; li.replaceChildren(...text); }
      catch { li.textContent = `${label}: no answer. Check your connection and try again.`; }
    }
  } catch { $('steps').append(el('li', {}, 'The lock files did not load. Reload the page and try again.')); }
  $('check').disabled = false;
  $('check').textContent = 'Check again';
});
