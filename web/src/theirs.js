// The visitor's own year. It is made and kept in their browser, and never sent anywhere.
import { YEAR, indexOf, wallGrid, wallSpot } from './year.js';

export const oneLine = (text) => text.replace(/\s+/g, ' ').trim();
const written = (year) => Object.entries(year).filter(([, text]) => oneLine(text)).sort(([a], [b]) => (a < b ? -1 : 1));
export const countNamed = (year) => written(year).length;
export const yearFile = (year, when) => `My 2026, from memory\nLocked ${when}\n\n${written(year).map(([date, text]) => `${date}  ${oneLine(text)}\n`).join('')}`;

export function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// Shows which days were named, not what was written on them.
export function picture(year) {
  const W = 1600, H = 1000, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d');
  const named = new Set(written(year).map(([d]) => indexOf(d))), grid = wallGrid({ x: 80, y: 270, w: W - 160, h: H - 350 });
  g.fillStyle = '#1d3380'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.font = '600 84px Vollkorn, serif'; g.fillText('My 2026, from memory', 76, 138);
  g.font = '400 34px "Hanken Grotesk", sans-serif';
  g.fillText(`I could name ${named.size} of 365 days.`, 80, 204);
  g.textAlign = 'center';
  for (const day of YEAR) {
    const s = wallSpot(day, grid), on = named.has(day.i);
    g.fillStyle = on ? '#fbfcfe' : '#5e6ca3';
    g.fillRect(s.x - grid.sheetW / 2, s.y - grid.sheetH / 2, grid.sheetW, grid.sheetH);
    if (on) { g.fillStyle = '#1d3380'; g.font = `600 ${grid.sheetH * 0.52}px Vollkorn, serif`; g.fillText(String(day.day), s.x, s.y + grid.sheetH * 0.17); }
  }
  return new Promise((r) => c.toBlob(r, 'image/png'));
}
