// Vercel serverless entry (bundled by scripts/build-vercel.mjs).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app.ts';

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // Routes rewrite /api/<path> -> /api?__path=<path>; restore the original URL
  // for Express in case the platform passes the rewritten one.
  const url = new URL(req.url || '/', 'http://local');
  const path = url.searchParams.get('__path');
  url.searchParams.delete('__path');
  if (path !== null && !url.pathname.startsWith('/api/')) req.url = `/api/${path}${url.search}`;
  else if (path !== null) req.url = `${url.pathname}${url.search}`;
  return (app as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
}
