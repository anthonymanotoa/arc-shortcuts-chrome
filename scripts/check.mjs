import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = resolve(root, 'extension');
const files = (await readdir(directory)).sort();
assert.deepEqual(files, ['background.js', 'controller.js', 'manifest.json', 'mru.js', 'options.css', 'options.html', 'options.js', 'setup.js']);
const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
assert.equal(manifest.manifest_version, 3);
assert.deepEqual(manifest.permissions, ['storage']);
assert.equal(manifest.incognito, 'not_allowed');
assert.equal(manifest.background.type, 'module');
assert.equal(manifest.background.service_worker, 'background.js');
assert.equal(manifest.commands['toggle-last-tab'].suggested_key.mac, 'MacCtrl+Q');
for (const key of ['host_permissions', 'optional_permissions', 'optional_host_permissions', 'content_scripts',
  'externally_connectable', 'web_accessible_resources', 'update_url', 'oauth2']) {
  assert.equal(manifest[key], undefined, `Unexpected access surface: ${key}`);
}
const csp = manifest.content_security_policy.extension_pages;
for (const directive of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "connect-src 'none'"]) {
  assert.ok(csp.includes(directive), `Missing CSP directive: ${directive}`);
}
assert.ok(!/unsafe|https?:|\*/.test(csp));
for (const file of files.filter(name => name.endsWith('.js'))) {
  const path = resolve(directory, file);
  const source = await readFile(path, 'utf8');
  execFileSync(process.execPath, ['--check', path], { stdio: 'pipe' });
  assert.ok(!/\b(fetch|XMLHttpRequest|WebSocket|EventSource|eval)\s*\(|new\s+Function\b/.test(source), `Network/eval surface in ${file}`);
  assert.ok(!/chrome\.(history|bookmarks|scripting)|storage\.(local|sync)|\.setAccessLevel\(/.test(source), `Privacy surface in ${file}`);
  assert.ok(!/\btab\.(url|title|pendingUrl|favIconUrl)\b|\btabs\.(remove|move|reload|group|discard)\(/.test(source), `Tab access/mutation in ${file}`);
  assert.ok(!/https?:\/\//.test(source), `Remote endpoint in ${file}`);
  if (file !== 'setup.js') assert.ok(!source.includes('developerPrivate'), `Privileged API execution in ${file}`);
}
const html = await readFile(resolve(directory, 'options.html'), 'utf8');
assert.ok(!/<script[^>]*>(?!\s*<\/script>)[\s\S]*?<\/script>/.test(html), 'Inline script');
assert.ok(!/\son[a-z]+\s*=|https?:\/\//i.test(html), 'Inline handler or remote resource');
console.log('Manifest, syntax, CSP and privacy boundaries passed.');
