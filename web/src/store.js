import { useState } from 'react';

// Kept on the visitor's own device. If storage is off, it lasts until the page closes.
export function useKept(name) {
  const [value, set] = useState(() => { try { return localStorage.getItem(name); } catch { return null; } });
  const keep = (v) => { set(v); try { v == null ? localStorage.removeItem(name) : localStorage.setItem(name, v); } catch { /* storage is off */ } };
  return [value, keep];
}
