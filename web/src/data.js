import site from '../../site/data.json';
import lock1 from '../../public/lock1.json?raw';
import lock2 from '../../public/lock2.json?raw';
import receipt1 from '../../public/lock1.receipt.json';
import receipt2 from '../../public/lock2.receipt.json';
import dice from '../../public/dice.json';
import { claim } from './claim.js';
import { BLUE, PENCIL, RED } from './ink.js';

export { claim, site };
export const by = Object.fromEntries(site.shown.map((e) => [e.id, e]));
export const proof = { shown: site.shown, raw: [lock1, lock2], receipts: [receipt1, receipt2], dice };
export const WORDS = { right: 'Right', date: 'Wrong date', wrong: 'Wrong', none: 'No record' };
export const days = site.shown.filter((e) => e.id.startsWith('D-')).map((e) => ({ ...e, date: e.id.slice(2) }));

export const say = (date, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(new Date(`${date}T12:00:00Z`));

const { named, found, sheets } = site.year;
const whenIs = (date) => say(date, { day: 'numeric', month: 'long' });
export const frontOf = Object.fromEntries(named.map((date) => [date, claim(site.shown.find((e) => e.id[0] === 'C' && claim(e).When === whenIs(date))).What]));
export const backOf = sheets;

// Everything written on the 3D sheets.
export const words = [
  ...named.map((date) => ({ date, side: 'front', text: frontOf[date], colour: BLUE })),
  ...days.filter((d) => !frontOf[d.date]).map((d) => ({ date: d.date, side: 'front', text: d.text, colour: BLUE })),
  ...[...named, ...found].map((date) => ({ date, side: 'back', text: sheets[date], colour: date === '2026-08-25' ? PENCIL : RED })),
];
