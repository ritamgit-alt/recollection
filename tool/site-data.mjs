// Builds site/data.json from the locks and the verdicts. Refuses to write anything private.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReveal } from './lib.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// "When: 6 May" names a day. "early May" or "around 14-15 May" does not.
function dayNamed(text) {
  const m = text.match(/^When: (\d{1,2}) ([A-Z][a-z]+)$/m);
  return m && MONTHS.includes(m[2]) ? `2026-${String(MONTHS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}
const isDay = (d) => /^2026-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

const VERDICTS = ['right', 'date', 'wrong', 'none', 'record'];

export function buildSite({ manifests, secrets, marks, never }) {
  const hidden = new Set([...marks.private, ...marks.unchecked]);
  const all = manifests.flatMap((m, i) => m.entries.map((e) => ({ id: e.id, lock: i + 1 })));
  const secretOf = new Map(secrets.flat().map((s) => [s.id, s]));
  const count = { right: 0, date: 0, wrong: 0, none: 0, private: 0, unchecked: 0, total: 0 };
  const shown = [];

  for (const id of [...marks.private, ...marks.unchecked, ...Object.keys(marks.entries), ...Object.keys(marks.page)]) {
    if (!secretOf.has(id)) throw new Error(`${id} is not in the locks.`);
  }
  for (const { id, lock } of all) {
    const judged = /^[CD]/.test(id), mark = marks.entries[id];
    if (hidden.has(id) && (mark || marks.page[id])) throw new Error(`${id} is hidden but has text for the site.`);
    if (judged) {
      count.total++;
      if (marks.private.includes(id)) count.private++;
      else if (marks.unchecked.includes(id)) count.unchecked++;
      else if (!mark || !VERDICTS.includes(mark.verdict)) throw new Error(`${id} has no verdict.`);
      else count[mark.verdict]++;
    }
    if (hidden.has(id)) continue;
    const { salt, text } = secretOf.get(id);
    if (!checkReveal(manifests[lock - 1], { id, salt, text })) throw new Error(`${id} does not match its lock.`);
    const phrases = [...(mark?.strike ? [mark.strike[0]] : []), ...(marks.page[id]?.marks ?? []).map((m) => m.find)];
    for (const p of phrases) if (text.split(p).length !== 2) throw new Error(`${id}: "${p}" must appear exactly once.`);
    shown.push({ id, lock, salt, text, ...mark, ...marks.page[id] });
  }
  for (const id of marks.game) if (!marks.entries[id]) throw new Error(`${id} is in the game but has no verdict.`);

  const named = [...new Set(shown.filter((e) => e.id.startsWith('C')).map((e) => dayNamed(e.text)).filter(Boolean))].sort();
  for (const d of marks.found) if (!isDay(d) || named.includes(d)) throw new Error(`${d} cannot be a found day.`);
  for (const d of [...named, ...marks.found]) if (!marks.sheets[d]) throw new Error(`${d} has no words for its sheet.`);

  const out = { count, year: { named, found: [...marks.found].sort(), sheets: marks.sheets }, privatePages: marks.private.filter((id) => id.startsWith('P')), game: marks.game, shown };
  const raw = JSON.stringify(out);
  for (const word of never) {
    const safe = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?<!\\p{L})${safe}(?!\\p{L})`, 'u').test(raw)) throw new Error(`On the never-publish list: "${word}".`);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = (...p) => join(dirname(fileURLToPath(import.meta.url)), '..', ...p);
  const json = (...p) => JSON.parse(readFileSync(at(...p), 'utf8'));
  const out = buildSite({
    manifests: [json('public', 'lock1.json'), json('public', 'lock2.json')],
    secrets: [json('private', 'lock1.secret.json').secrets, json('private', 'lock2.secret.json').secrets],
    marks: json('site', 'marks.json'),
    never: readFileSync(at('private', 'never-publish.txt'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean),
  });
  mkdirSync(at('site', 'proof'), { recursive: true });
  for (const f of ['lock1.json', 'lock2.json', 'lock1.receipt.json', 'lock2.receipt.json', 'dice.json']) copyFileSync(at('public', f), at('site', 'proof', f));
  writeFileSync(at('site', 'data.json'), JSON.stringify(out, null, 1));
  console.log(out.count, `${out.shown.length} entries shown`);
}
