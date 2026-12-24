import test from 'node:test';
import assert from 'node:assert/strict';
import { createController } from '../extension/controller.js';
import { fakeChrome } from './fake-chrome.js';

const initialTabs = () => [
  { id: 1, windowId: 1, active: true, lastAccessed: 30 },
  { id: 2, windowId: 1, active: false, lastAccessed: 10 },
  { id: 3, windowId: 1, active: false, lastAccessed: 20 },
  { id: 4, windowId: 2, active: true, lastAccessed: 40 },
  { id: 5, windowId: 2, active: false, lastAccessed: 15 },
];

async function setup(tabs = initialTabs(), saved) {
  const fake = fakeChrome(tabs, saved);
  const controller = createController(fake.api);
  controller.start();
  await controller.idle();
  return { ...fake, controller };
}

test('alternates the two last-used, nonadjacent tabs, rather than tab order', async () => {
  const f = await setup();
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  await f.controller.toggle();
  assert.equal(f.active(1), 1);
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  assert.deepEqual(f.calls.map(call => call.id), [3, 1, 3]);
});

test('three manual visits retain only the latest pair', async () => {
  const f = await setup();
  f.activate(2); f.activate(3);
  await f.controller.idle();
  await f.controller.toggle();
  assert.equal(f.active(1), 2);
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  assert.deepEqual(f.session.mru.windows['1'], [3, 2]);
});

test('rapid repeated commands serialize while activation events are queued', async () => {
  const f = await setup();
  await Promise.all(Array.from({ length: 10 }, () => f.controller.toggle()));
  await f.controller.idle();
  assert.equal(f.active(1), 1);
  assert.deepEqual(f.calls.map(call => call.id), [3, 1, 3, 1, 3, 1, 3, 1, 3, 1]);
});

test('isolates MRU pairs in each normal window', async () => {
  const f = await setup();
  f.api.focusedWindow = 2;
  await f.controller.toggle();
  assert.equal(f.active(2), 5);
  assert.equal(f.active(1), 1);
  f.api.focusedWindow = 1;
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  assert.equal(f.active(2), 5);
});

test('preserves the latest pair across a service-worker restart', async () => {
  const f = await setup();
  f.activate(2); f.activate(3);
  await f.controller.idle();
  f.resetListeners();
  const restarted = createController(f.api);
  restarted.start();
  await restarted.idle();
  await restarted.toggle();
  assert.equal(f.active(1), 2);
});

test('drops a closed previous tab and falls back to live, recent tab metadata', async () => {
  const f = await setup();
  f.remove(3);
  await f.controller.idle();
  await f.controller.toggle();
  assert.equal(f.active(1), 2);
  assert.ok(!f.calls.some(call => call.id === 3));
});

test('does not follow a previous tab transferred to another window', async () => {
  const f = await setup();
  f.move(3, 2);
  await f.controller.idle();
  await f.controller.toggle();
  assert.equal(f.active(1), 2);
  assert.equal(f.active(2), 4);
});

test('preserves tab replacement without storing the discarded ID', async () => {
  const f = await setup();
  f.replace(3, 30);
  await f.controller.idle();
  await f.controller.toggle();
  assert.equal(f.active(1), 30);
  assert.ok(!JSON.stringify(f.session).includes('[1,3]'));
});

test('one-tab windows and missing timestamp metadata safely do nothing', async () => {
  for (const tabs of [
    [{ id: 1, windowId: 1, active: true }],
    [{ id: 1, windowId: 1, active: true }, { id: 2, windowId: 1, active: false }],
  ]) {
    const f = await setup(tabs);
    await f.controller.toggle();
    assert.equal(f.active(1), 1);
    assert.deepEqual(f.calls, []);
  }
});

test('malformed or cross-window stored state cannot activate foreign IDs', async () => {
  const f = await setup(initialTabs(), { mru: { version: 1, windows: { '1': [1, 4, 999], '-2': ['url'], '__proto__': [2] } } });
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  assert.equal(f.active(2), 4);
  assert.deepEqual(Object.keys(f.session.mru).sort(), ['version', 'windows']);
  for (const pair of Object.values(f.session.mru.windows)) {
    assert.ok(pair.length <= 2);
    assert.ok(pair.every(Number.isInteger));
  }
});

test('ignores incognito tabs and non-normal windows', async () => {
  const f = await setup([...initialTabs(), { id: 10, windowId: 1, active: false, incognito: true, lastAccessed: 999 }]);
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  f.api.windows.get = async id => ({ id, type: 'popup', incognito: false });
  f.calls.length = 0;
  await f.controller.toggle();
  assert.deepEqual(f.calls, []);
});

test('a target closing while activation starts fails safely and the next command recovers', async () => {
  const f = await setup();
  f.hookUpdate(async id => { f.hookUpdate(undefined); f.remove(id); });
  await f.controller.toggle();
  assert.equal(f.active(1), 1);
  await f.controller.toggle();
  assert.equal(f.active(1), 2);
});

test('a storage outage does not prevent in-memory A/B toggling or produce unhandled errors', async () => {
  const f = await setup();
  f.storageFails(true);
  await f.controller.toggle();
  await f.controller.toggle();
  assert.equal(f.active(1), 1);
  f.storageFails(false);
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
});

test('registers command listeners synchronously and uses the same action for the toolbar', async () => {
  const f = await setup();
  f.events.command.emit('unknown-command');
  await f.controller.idle();
  assert.equal(f.calls.length, 0);
  f.events.command.emit('toggle-last-tab');
  await f.controller.idle();
  assert.equal(f.active(1), 3);
  f.events.action.emit();
  await f.controller.idle();
  assert.equal(f.active(1), 1);
});

test('cleans up removed windows and does not create a fake previous tab', async () => {
  const f = await setup();
  f.events.windowRemoved.emit(2);
  await f.controller.idle();
  assert.equal(f.session.mru.windows['2'], undefined);
});

test('a manual activation during an in-flight command becomes the next previous tab', async () => {
  const f = await setup();
  f.hookUpdate(async () => { f.hookUpdate(undefined); f.activate(2); });
  await f.controller.toggle();
  await f.controller.idle();
  assert.equal(f.active(1), 3);
  await f.controller.toggle();
  assert.equal(f.active(1), 2);
});

test('an unknown saved schema rebuilds from live tabs', async () => {
  const f = await setup(initialTabs(), { mru: { version: 999, windows: { '1': [1, 4] } } });
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
  assert.equal(f.session.mru.version, 1);
});

test('a failed browser query can recover on the next command without restarting', async () => {
  const f = await setup();
  const query = f.api.tabs.query;
  f.api.tabs.query = async () => { throw new Error('Temporary browser error'); };
  await f.controller.toggle();
  assert.equal(f.calls.length, 0);
  f.api.tabs.query = query;
  await f.controller.toggle();
  assert.equal(f.active(1), 3);
});

test('manual visits establish a pair when startup has no access timestamps', async () => {
  const f = await setup([
    { id: 1, windowId: 1, active: true },
    { id: 2, windowId: 1, active: false },
    { id: 3, windowId: 1, active: false },
  ]);
  f.activate(2); f.activate(3);
  await f.controller.idle();
  await f.controller.toggle();
  assert.equal(f.active(1), 2);
});

test('an already delivered detach invalidates an awaited stale get reply', async () => {
  const f = await setup();
  const get = f.api.tabs.get;
  let moved = false;
  f.api.tabs.get = async id => {
    const snapshot = await get(id);
    if (id === 3 && !moved) { moved = true; f.move(3, 2); }
    return snapshot;
  };
  await f.controller.toggle();
  await f.controller.idle();
  assert.equal(f.active(1), 1);
  assert.equal(f.active(2), 4);
  assert.equal(f.calls.length, 0);
});

test('queued commands retain the invoking window after focus changes', async () => {
  const f = await setup();
  const write = f.api.storage.session.set;
  let release, entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  f.api.storage.session.set = async value => { entered(); await gate; return write(value); };
  f.activate(2);
  await started;
  f.events.command.emit('toggle-last-tab', { id: 2, windowId: 1, active: true, incognito: false });
  f.api.focusedWindow = 2;
  release();
  await f.controller.idle();
  assert.deepEqual(f.calls.map(call => call.id), [1]);
  assert.equal(f.active(1), 1);
  assert.equal(f.active(2), 4);
});

test('queued toggles include an intervening manual activation before choosing the second target', async () => {
  const f = await setup();
  f.hookUpdate(async () => { f.hookUpdate(undefined); f.activate(2); });
  await Promise.all([f.controller.toggle(), f.controller.toggle()]);
  await f.controller.idle();
  assert.deepEqual(f.calls.map(call => call.id), [3, 2]);
});

test('activation events received during a query win over its stale active-tab snapshot', async () => {
  const f = await setup();
  const query = f.api.tabs.query;
  let injected = false;
  f.api.tabs.query = async filter => {
    const snapshot = await query(filter);
    if (filter?.windowId === 1 && !injected) { injected = true; f.activate(2); }
    return snapshot;
  };
  await f.controller.toggle();
  await f.controller.idle();
  assert.deepEqual(f.calls.map(call => call.id), [1]);
});

test('a manual activation during target validation causes a fresh target selection', async () => {
  const f = await setup();
  const get = f.api.tabs.get;
  let injected = false;
  f.api.tabs.get = async id => {
    const snapshot = await get(id);
    if (id === 3 && !injected) { injected = true; f.activate(2); }
    return snapshot;
  };
  await f.controller.toggle();
  await f.controller.idle();
  assert.deepEqual(f.calls.map(call => call.id), [1]);
});

test('continuous manual selections cancel a pending command after bounded retries', async () => {
  const f = await setup();
  const get = f.api.tabs.get;
  let injections = 0;
  f.api.tabs.get = async id => {
    const snapshot = await get(id);
    if (injections < 3 && id !== f.active(1)) { injections += 1; f.activate(id); }
    return snapshot;
  };
  await f.controller.toggle();
  await f.controller.idle();
  assert.equal(injections, 3);
  assert.equal(f.calls.length, 0);
});
