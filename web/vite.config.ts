import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

const BASE = '/MAST-web/';

/**
 * Genera dist/sw.js tras el build con la lista exacta de artefactos
 * (JS/CSS con hash, wasm, ejemplos, iconos) para que la aplicación
 * funcione sin conexión tras la primera carga.
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'mast-web-service-worker',
    apply: 'build',
    closeBundle() {
      const outDir = resolve(__dirname, 'dist');
      if (!existsSync(outDir)) return;
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else {
            const rel = relative(outDir, full).split(sep).join('/');
            if (rel !== 'sw.js') files.push(rel);
          }
        }
      };
      walk(outDir);
      files.sort();

      const hash = createHash('sha256');
      for (const file of files) {
        hash.update(file);
        hash.update(String(statSync(join(outDir, file)).size));
      }
      const version = hash.digest('hex').slice(0, 12);

      const precache = [
        './',
        ...files.map((file) => `./${file}`),
      ];
      const source = `/* Generado automaticamente por vite.config.ts. No editar. */
const VERSION = ${JSON.stringify(version)};
const CACHE_NAME = 'mast-web-' + VERSION;
const PRECACHE = ${JSON.stringify(precache)};
const BASE = ${JSON.stringify(BASE)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('mast-web-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match(BASE + 'index.html'))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
`;
      writeFileSync(join(outDir, 'sw.js'), source);
      console.log(`[service-worker] sw.js generado (${files.length} recursos, version ${version})`);
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [react(), serviceWorkerPlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
