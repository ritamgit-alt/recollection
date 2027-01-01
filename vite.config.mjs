import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: at('./web'),
  base: './',
  publicDir: false,
  build: { outDir: at('./dist'), emptyOutDir: true, chunkSizeWarningLimit: 900 },
  // Only these folders can be served. private/ must never be reachable, even on this Mac.
  server: { host: '127.0.0.1', port: 5173, strictPort: true, fs: { strict: true, allow: ['./web', './site', './public', './node_modules'].map(at) } },
});
