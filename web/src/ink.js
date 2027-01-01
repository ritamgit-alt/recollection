// Draws the writing on the sheets once, into one large picture that every sheet shares.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';
import { YEAR, indexOf } from './year.js';

export const BLUE = '#1d3380', RED = '#b80f2a', PENCIL = '#5b6577';
const COLS = 10, ROWS = 8;
export const THEIRS = 1000, THEIR_GRID = [12, 9]; // the visitor's sheets have a picture of their own

function wrap(g, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  return [...lines, line];
}

function write(g, x, y, w, h, day, text, colour) {
  const u = w / 384;
  g.save();
  g.beginPath(); g.rect(x + 4 * u, y + 4 * u, w - 8 * u, h - 8 * u); g.clip();
  g.fillStyle = colour;
  g.textBaseline = 'alphabetic';
  g.font = `600 ${148 * u}px Vollkorn, serif`;
  g.fillText(String(day.day), x + 74 * u, y + 128 * u);
  g.font = `600 ${40 * u}px "Hanken Grotesk", sans-serif`;
  g.fillText(day.monthName, x + 78 * u, y + 200 * u);
  let size = 38;
  const set = () => { g.font = `400 ${size * u}px Vollkorn, serif`; return wrap(g, text, (384 - 78 - 24) * u); };
  let lines = set();
  while (lines.length * size * 1.18 > 262 && size > 20) { size -= 2; lines = set(); }
  lines.forEach((l, n) => g.fillText(l, x + 78 * u, y + (256 + n * size * 1.18) * u));
  g.restore();
}

const ready = (canvas, renderer) => {
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace; t.premultiplyAlpha = true;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
};
const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// words: [{ date, side: 'front' | 'back', text, colour }]
export function makeInk(words, renderer, small) {
  const w = small ? 192 : 384, h = w * 4 / 3, canvas = canvasOf(w * COLS, h * ROWS), g = canvas.getContext('2d');
  const cells = { front: new Map(), back: new Map() };
  words.forEach(({ date, side, text, colour }, n) => {
    write(g, (n % COLS) * w, Math.floor(n / COLS) * h, w, h, YEAR[indexOf(date)], text, colour);
    cells[side].set(date, n);
  });
  if (words.length > COLS * ROWS) throw new Error('Too many written sheets.');
  const [tc, tr] = THEIR_GRID, tw = small ? 128 : 256, th = Math.floor(tw * 4 / 3), own = canvasOf(tw * tc, th * tr), og = own.getContext('2d'), theirs = ready(own, renderer);
  // Blank sheets get their date only while they are lifted. Four places, so the last few can still be falling back.
  const spare = canvasOf(256 * 4, 341), sg = spare.getContext('2d'), blanks = ready(spare, renderer), lifted = [-1, -1, -1, -1];
  const held = new Map(); // date -> { cell, text }
  return {
    cells, atlas: ready(canvas, renderer), theirs, blanks, grid: [COLS, ROWS],
    blankCell: (i) => lifted.indexOf(i),
    dropBlank(i) { const at = lifted.indexOf(i); if (at >= 0) lifted[at] = -1; },
    liftBlank(i, text) {
      let at = lifted.indexOf(i);
      if (at < 0) { at = lifted.indexOf(-1); if (at < 0) at = this.next = ((this.next ?? -1) + 1) % 4; lifted[at] = i; }
      sg.clearRect(at * 256, 0, 256, 341); write(sg, at * 256, 0, 256, 341, YEAR[i], text, PENCIL); blanks.needsUpdate = true;
    },
    // Gives back which picture belongs to which day. Past 108 days a sheet still lights up, only without its tiny writing.
    setTheirs(year) {
      let changed = false;
      for (const date of held.keys()) if (!(date in year)) { held.delete(date); changed = true; }
      for (const [date, text] of Object.entries(year)) {
        if (held.get(date)?.text === text) continue;
        const used = new Set([...held.values()].map((h) => h.cell));
        let cell = held.get(date)?.cell ?? 0;
        if (!held.has(date)) while (used.has(cell)) cell++;
        held.set(date, { cell, text });
        if (cell < tc * tr) { const x = (cell % tc) * tw, y = Math.floor(cell / tc) * th; og.clearRect(x, y, tw, th); write(og, x, y, tw, th, YEAR[indexOf(date)], text, BLUE); }
        changed = true;
      }
      if (changed) theirs.needsUpdate = true;
      return new Map([...held].map(([date, { cell }]) => [indexOf(date), cell < tc * tr ? THEIRS + cell : -1]));
    },
  };
}
