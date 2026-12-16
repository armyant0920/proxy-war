/**
 * Package the lobby server with the browser client built in as single executables
 * (Node's single-executable-application support), so a friend can host without
 * installing anything:
 *
 *   npm run package:host [-- --targets win-x64,linux-x64]
 *   npm run package:host -- --native      (this machine's OS with this Node; CI builds Windows, macOS and Linux this way)
 *
 * Steps: build the single-file client → bundle src/server/host.ts with esbuild
 * (client HTML inlined) → make a SEA blob with this Node → inject it into a Node
 * binary of the same version for each target (fetched from the npm packages
 * node-<os>-<arch>, cached in .cache/node-bin), or into this Node with --native.
 * Windows binaries get their (now invalid) signature removed first; macOS ones are
 * re-signed ad hoc, which only works on a Mac (so macOS is built with --native there).
 *
 * Output: dist-host/proxy-war-host-<target>[.exe]
 */
import { execFileSync, execSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const TARGETS: Record<string, { pkg: string; bin: string; exe: string }> = {
  'win-x64': { pkg: 'node-win-x64', bin: 'bin/node.exe', exe: '.exe' },
  'linux-x64': { pkg: 'node-linux-x64', bin: 'bin/node', exe: '' },
};
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
const require = createRequire(import.meta.url);

const native = process.argv.includes('--native');
const OS: Record<string, string> = { win32: 'win', darwin: 'mac', linux: 'linux' };
const nativeName = `${OS[process.platform] ?? process.platform}-${process.arch}`;
const argTargets = native
  ? [nativeName]
  : (() => {
      const i = process.argv.indexOf('--targets');
      return i >= 0 ? process.argv[i + 1]!.split(',') : Object.keys(TARGETS);
    })();
if (!native) for (const t of argTargets) if (!TARGETS[t]) throw new Error(`unknown target ${t} (${Object.keys(TARGETS).join(', ')})`);

const root = resolve('.');
const out = join(root, 'dist-host');
const work = join(out, 'work');
const cache = join(root, '.cache', 'node-bin');
const nodeVersion = process.version.slice(1);
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

rmSync(out, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync(cache, { recursive: true });

console.log('1/4 single-file client');
execSync('npm run -s build:single', { stdio: 'inherit' });
const html = readFileSync(join(root, 'dist-single', 'index.html'), 'utf8');

console.log('2/4 bundle the host');
await build({
  entryPoints: [join(root, 'src/server/host.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: join(work, 'host.cjs'),
  define: { __CLIENT_HTML__: JSON.stringify(html) },
  // ws tries these optional native add-ons and falls back without them.
  external: ['bufferutil', 'utf-8-validate'],
  logLevel: 'warning',
  legalComments: 'none',
});

console.log(`3/4 SEA blob (Node ${nodeVersion})`);
const seaConfig = join(work, 'sea-config.json');
writeFileSync(seaConfig, JSON.stringify({ main: join(work, 'host.cjs'), output: join(work, 'sea-prep.blob'), disableExperimentalSEAWarning: true }));
execFileSync(process.execPath, ['--experimental-sea-config', seaConfig], { stdio: 'inherit' });

console.log('4/4 executables');
for (const t of argTargets) {
  const exe = native ? (process.platform === 'win32' ? '.exe' : '') : TARGETS[t]!.exe;
  const base = native ? process.execPath : nodeBinary(TARGETS[t]!.pkg, TARGETS[t]!.bin);
  const mac = native && process.platform === 'darwin';
  const dest = join(out, `proxy-war-host-${t}${exe}`);
  copyFileSync(base, dest);
  chmodSync(dest, 0o755);
  if (exe === '.exe') writeFileSync(dest, unsignPE(readFileSync(dest)));
  if (mac) execFileSync('codesign', ['--remove-signature', dest]);
  execFileSync(
    process.execPath,
    [require.resolve('postject/dist/cli.js'), dest, 'NODE_SEA_BLOB', join(work, 'sea-prep.blob'), '--sentinel-fuse', FUSE, ...(mac ? ['--macho-segment-name', 'NODE_SEA'] : [])],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  if (mac) execFileSync('codesign', ['--sign', '-', dest]);
  console.log(`   ${dest}  (${(statSync(dest).size / 1e6).toFixed(0)} MB)`);
}
rmSync(work, { recursive: true, force: true });

/** The Node binary of this version for a target, from the npm package node-<os>-<arch> (cached). */
function nodeBinary(pkg: string, bin: string): string {
  const dir = join(cache, `${pkg}-${nodeVersion}`);
  const file = join(dir, 'package', bin);
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  console.log(`   downloading ${pkg}@${nodeVersion} from npm`);
  try {
    execFileSync(npm, ['pack', `${pkg}@${nodeVersion}`, '--pack-destination', dir, '--silent'], { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
  } catch {
    throw new Error(`could not fetch ${pkg}@${nodeVersion} from npm; the SEA blob must match the Node version, so build with a Node version that ${pkg} publishes`);
  }
  const tgz = readdirSync(dir).find((f) => f.endsWith('.tgz'))!;
  execFileSync('tar', ['xzf', join(dir, tgz), '-C', dir]);
  rmSync(join(dir, tgz));
  return file;
}

/**
 * Remove the Authenticode signature of a PE file (what `signtool remove /s` does):
 * injecting the blob invalidates it, and Windows treats a broken signature worse
 * than none. Clears the security data directory and cuts the certificate table.
 */
function unsignPE(buf: Buffer): Buffer {
  const pe = buf.readUInt32LE(0x3c);
  if (buf.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('not a PE file');
  const opt = pe + 24;
  const dirs = opt + (buf.readUInt16LE(opt) === 0x20b ? 112 : 96);
  const sec = dirs + 4 * 8; // IMAGE_DIRECTORY_ENTRY_SECURITY
  const off = buf.readUInt32LE(sec);
  const size = buf.readUInt32LE(sec + 4);
  if (!off) return buf;
  buf.writeUInt32LE(0, sec);
  buf.writeUInt32LE(0, sec + 4);
  buf.writeUInt32LE(0, opt + 64); // checksum (not checked for executables)
  return off + size === buf.length ? buf.subarray(0, off) : buf;
}
