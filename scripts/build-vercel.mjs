// Produces .vercel/output (Vercel Build Output API v3):
//   static/            -> the Vite build (app + preview sandbox)
//   functions/api.func -> the Express API bundled into one file
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const out = '.vercel/output';
const fn = `${out}/functions/api.func`;
if (!existsSync('dist/index.html')) throw new Error('run `vite build` first');
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });

cpSync('dist', `${out}/static`, { recursive: true });

await build({
  entryPoints: ['server/vercel.ts'],
  outfile: `${fn}/index.cjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  logLevel: 'warning',
  // Vercel's Node launcher expects the handler as module.exports.
  footer: { js: 'module.exports = module.exports.default || module.exports;' },
});
writeFileSync(`${fn}/package.json`, JSON.stringify({ type: 'commonjs' }));
cpSync('server/templates', `${fn}/server/templates`, { recursive: true });

writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.cjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      maxDuration: 300,
    },
    null,
    2,
  ),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Preview iframe runs in an opaque origin -> its module scripts are CORS requests.
        { src: '/(assets/.*|sandbox\\.html)', headers: { 'access-control-allow-origin': '*' }, continue: true },
        { src: '/assets/(.*)', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
        { src: '/api/(.*)', dest: '/api?__path=$1' },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log('✓ .vercel/output ready');
