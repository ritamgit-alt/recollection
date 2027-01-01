import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));

// The picture shown when someone shares the link. Its address must stay the same, so it gets no hash in its name.
const sharePicture = { name: 'share-picture', generateBundle() { this.emitFile({ type: 'asset', fileName: 'share.jpg', source: readFileSync(at('./docs/share.jpg')) }); } };

export default defineConfig({
  root: at('./web'),
  base: './',
  publicDir: false,
  plugins: [sharePicture],
  build: { outDir: at('./dist'), emptyOutDir: true, chunkSizeWarningLimit: 900 },
  // Only these folders can be served. private/ must never be reachable, even on this Mac.
  server: { host: '127.0.0.1', port: 5173, strictPort: true, fs: { strict: true, allow: ['./web', './site', './public', './node_modules'].map(at) } },
});
