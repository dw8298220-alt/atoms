// Local / Docker entry: API + built frontend from one Node process.
import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app.ts';

const app = createApp();

const dist = resolve('dist');
if (existsSync(dist)) {
  // The preview iframe has an opaque ("null") origin, so its module scripts
  // are cross-origin requests and need CORS.
  app.use((req, res, next) => {
    if (req.path.startsWith('/assets/') || req.path === '/sandbox.html') res.setHeader('access-control-allow-origin', '*');
    next();
  });
  // HTML must always revalidate: after a redeploy a cached sandbox.html would
  // reference hashed assets that no longer exist and the preview goes blank.
  // Hashed files under /assets never change, so they can be cached forever.
  app.use(
    express.static(dist, {
      index: false,
      setHeaders(res, path) {
        res.setHeader('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  );
  // A missing hashed asset must 404, not fall back to index.html (which the
  // browser would reject as a module script with a confusing MIME error).
  app.get(/^\/assets\//, (_req, res) => res.status(404).end());
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log(`Atoms Demo server on http://localhost:${port}`));
