import { readFile, readdir, mkdir, rm, copyFile, utimes, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
execFileSync(process.execPath, [resolve(root, 'scripts/check.mjs')], { stdio: 'inherit' });
const source = resolve(root, 'extension');
const dist = resolve(root, 'dist');
const target = resolve(dist, 'arc-shortcuts');
const manifest = JSON.parse(await readFile(resolve(source, 'manifest.json'), 'utf8'));
const archive = resolve(dist, `arc-shortcuts-${manifest.version}.zip`);
await mkdir(dist, { recursive: true });
await rm(target, { recursive: true, force: true });
await rm(archive, { force: true });
await mkdir(target);
const files = (await readdir(source)).sort();
const fixedTime = new Date('2020-01-01T00:00:00Z');
const hashes = [];
for (const name of files) {
  await copyFile(resolve(source, name), resolve(target, name));
  await utimes(resolve(target, name), fixedTime, fixedTime);
  const original = await readFile(resolve(source, name));
  const copied = await readFile(resolve(target, name));
  if (!original.equals(copied)) throw new Error(`Bundle mismatch: ${name}`);
  hashes.push(`${createHash('sha256').update(copied).digest('hex')}  arc-shortcuts/${name}`);
}
execFileSync('/usr/bin/zip', ['-X', '-q', archive, ...files], { cwd: target, env: { ...process.env, TZ: 'UTC' } });
execFileSync('/usr/bin/unzip', ['-t', archive], { stdio: 'pipe' });
for (const name of files) {
  const archived = execFileSync('/usr/bin/unzip', ['-p', archive, name]);
  if (!archived.equals(await readFile(resolve(source, name)))) throw new Error(`ZIP mismatch: ${name}`);
}
hashes.push(`${createHash('sha256').update(await readFile(archive)).digest('hex')}  arc-shortcuts-${manifest.version}.zip`);
await writeFile(resolve(dist, 'SHA256SUMS'), `${hashes.join('\n')}\n`);
console.log(`Packaged ${files.length} source files; unpacked and ZIP contents verified.`);
