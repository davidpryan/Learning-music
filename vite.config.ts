import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Offline: the service worker (public/sw.js) stores every file of the build when it installs, so screens and
 * modes fetched later (lazy chunks, synth mode, the library, VexFlow) work offline too. This writes the list of
 * built files into the copy of sw.js in the output folder; the source copy keeps an empty list (development).
 */
function precacheList(): Plugin {
  let files: string[] = [], outDir = 'dist', pub = 'public';
  return {
    name: 'lm-precache-list', apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); pub = c.publicDir; },
    generateBundle(_o, bundle) {
      // the built files, plus the top-level public files (manifest, icon); piano samples are cached as they are first played
      const extra = pub && existsSync(pub) ? readdirSync(pub).filter((f) => f !== 'sw.js' && statSync(resolve(pub, f)).isFile()) : [];
      files = [...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map')).sort(), ...extra];
    },
    closeBundle() {
      const p = resolve(outDir, 'sw.js'); if (!existsSync(p)) return;
      const src = readFileSync(p, 'utf8'), marker = 'const ASSETS = [];';
      if (!src.includes(marker)) throw new Error('sw.js: precache marker not found');
      writeFileSync(p, src.replace(marker, `const ASSETS = ${JSON.stringify(files.map((f) => './' + f))};`));
    },
  };
}

// base './' so the build works from any path (GitHub Pages, a file server, an embedded frame).
export default defineConfig({
  base: './', plugins: [react(), precacheList()],
  build: {
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        // Libraries in chunks of their own, so they stay cached across releases. VexFlow is loaded by notation.tsx
        // as the app starts, after the first screen; React is part of the first load.
        manualChunks(id) {
          if (/node_modules\/vexflow\//.test(id)) return 'vexflow';
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
        },
      },
    },
  },
});
