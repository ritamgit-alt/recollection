// Where the 365 sheets go. Plain numbers in screen pixels, so it can be tested without a browser.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const YEAR = Array.from({ length: 365 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 0, 1 + i));
  return { i, date: d.toISOString().slice(0, 10), month: d.getUTCMonth(), day: d.getUTCDate(), monthName: MONTHS[d.getUTCMonth()] };
});
export const indexOf = (date) => Math.round((Date.parse(date) - Date.UTC(2026, 0, 1)) / 864e5);
export const sayDay = (date) => { const d = YEAR[indexOf(date)]; return `${d.day} ${d.monthName}`; };

const SHAPE = 4 / 3; // sheet height over width

// Wide screens get a calendar: a row for each month. Narrow ones get the days packed in order.
export function wallGrid({ x, y, w, h }) {
  const byMonth = w / h > 1.25;
  let cols = 31, rows = 12;
  if (!byMonth) {
    let best = 0;
    for (let c = 8; c <= 40; c++) {
      const r = Math.ceil(365 / c), size = Math.min(w / c, h / r / SHAPE);
      if (size > best) { best = size; cols = c; rows = r; }
    }
  }
  const pitch = Math.min(w / cols, h / rows / SHAPE), stepX = Math.min(w / cols, pitch * 1.35), stepY = pitch * SHAPE;
  return { byMonth, cols, rows, stepX, stepY, sheetW: pitch * 0.84, sheetH: pitch * 0.84 * SHAPE,
    left: x + (w - stepX * cols) / 2, top: y + (h - stepY * rows) / 2 };
}
export function wallSpot(day, g) {
  const col = g.byMonth ? day.day - 1 : day.i % g.cols, row = g.byMonth ? day.month : Math.floor(day.i / g.cols);
  return { x: g.left + (col + 0.5) * g.stepX, y: g.top + (row + 0.5) * g.stepY, across: g.cols > 1 ? col / (g.cols - 1) : 0 };
}

export const clamp = (v) => Math.min(1, Math.max(0, v));
export const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };

// A wave: sheets on the left start first, and each one takes a third of the whole turn.
export const turnAt = (across, p) => (p >= 1 ? 1 : smooth((p - across * 0.67) / 0.33));
export const fallAt = (luck, p) => { if (p >= 1) return 1; const t = clamp((p - luck * 0.55) / 0.45); return t * t; };

// A ring that spreads from a click at 900 pixels a second and fades behind itself.
export function rippleAt(distance, age) {
  const behind = age - distance / 900;
  return behind <= 0 ? 0 : Math.sin(behind * 15) * Math.exp(-behind * 4.2) * Math.exp(-distance / 900);
}
