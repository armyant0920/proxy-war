/**
 * Bundle the MCP bridge into dist-mcp/proxy-war-mcp.mjs: one file, no node_modules,
 * with the single-file browser client built in (so the bridge can host a game by itself).
 *   npm run build:mcp
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const root = resolve('.');
if (!process.argv.includes('--no-client')) execSync('npm run -s build:single', { stdio: 'inherit' });
const html = readFileSync(join(root, 'dist-single', 'index.html'), 'utf8');
await build({
  entryPoints: [join(root, 'src/mcp/main.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  outfile: join(root, 'dist-mcp', 'proxy-war-mcp.mjs'),
  define: { __CLIENT_HTML__: JSON.stringify(html) },
  external: ['bufferutil', 'utf-8-validate'],
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
  legalComments: 'none',
});
console.log('dist-mcp/proxy-war-mcp.mjs');
