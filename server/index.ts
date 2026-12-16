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
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log(`Atoms Demo server on http://localhost:${port}`));
