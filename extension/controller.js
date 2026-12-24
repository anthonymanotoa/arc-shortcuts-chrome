import { emptyState, observe, reconcileWindow, removeTab, removeWindow, replaceTab, restoreState, validId } from './mru.js';

const COMMAND = 'toggle-last-tab';
const TITLE = 'Alternar las dos últimas pestañas';

export function createController(api) {
  let state = emptyState();
  let loaded = false;
  let started = false;
  let tail = Promise.resolve();
  let eventRevision = 0;
  const journal = [];
  const pendingReads = new Map();

  async function feedback(kind = '') {
    try {
      await api.action.setBadgeText({ text: kind === 'empty' ? '1' : kind === 'error' ? '!' : '' });
      await api.action.setTitle({ title: kind === 'empty'
        ? 'Usa dos pestañas de esta ventana y vuelve a pulsar el atajo'
        : kind === 'error' ? 'No se pudo alternar ahora. Vuelve a intentarlo.' : TITLE });
    } catch { /* Feedback must never block tab switching. */ }
  }

  async function persist() {
    try { await api.storage.session.set({ mru: state }); }
    catch { /* Retain the working in-memory pair during temporary storage failures. */ }
  }

  async function load() {
    if (loaded) return;
    let saved;
    try { saved = (await api.storage.session.get('mru')).mru; } catch { /* Start from live metadata. */ }
    state = restoreState(saved, await api.tabs.query({}));
    loaded = true;
    await persist();
  }

  function enqueue(task) {
    const job = tail.then(async () => { await load(); await task(); });
    tail = job.catch(() => feedback('error'));
    return tail;
  }

  function invalidate(tabId) {
    for (const token of pendingReads.get(tabId) || []) token.valid = false;
  }

  async function readStableTab(tabId) {
    const token = { valid: true };
    const readers = pendingReads.get(tabId) || new Set();
    readers.add(token);
    pendingReads.set(tabId, readers);
    try {
      const tab = await api.tabs.get(tabId);
      return token.valid ? tab : undefined;
    } catch { return undefined; }
    finally {
      readers.delete(token);
      if (!readers.size) pendingReads.delete(tabId);
    }
  }

  async function drain() {
    while (journal.length) {
      const event = journal.shift();
      if (event.type === 'activate' || event.type === 'attach') {
        const tab = await readStableTab(event.tabId);
        if (!tab || tab.incognito || tab.windowId !== event.windowId) continue;
        if (event.type === 'activate' || tab.active) state = observe(state, tab.windowId, tab.id);
      } else if (event.type === 'remove' || event.type === 'detach') {
        state = removeTab(state, event.tabId);
      } else if (event.type === 'replace') {
        state = replaceTab(state, event.addedId, event.removedId);
      } else if (event.type === 'window-remove') {
        state = removeWindow(state, event.windowId);
      }
    }
  }

  function record(event) {
    eventRevision += 1;
    // Invalidate pending validation immediately, not after the command queue.
    if (event.type === 'remove' || event.type === 'detach') invalidate(event.tabId);
    if (event.type === 'replace') { invalidate(event.removedId); invalidate(event.addedId); }
    if (event.type === 'window-remove') for (const id of pendingReads.keys()) invalidate(id);
    journal.push(event);
    void enqueue(async () => { await drain(); await persist(); });
  }

  function captureOrigin(tab) {
    const origin = candidate => candidate && validId(candidate.windowId)
      ? { windowId: candidate.windowId, incognito: !!candidate.incognito } : undefined;
    if (tab) return Promise.resolve(origin(tab));
    // Older/no-tab command events resolve focus at receipt, never after queue delays.
    try {
      return Promise.resolve(api.tabs.query({ active: true, lastFocusedWindow: true }))
        .then(tabs => origin(tabs[0])).catch(() => undefined);
    } catch { return Promise.resolve(undefined); }
  }

  async function toggleNow(origin) {
    if (!origin || origin.incognito) return;
    await drain();
    const window = await api.windows.get(origin.windowId);
    if (window.type !== 'normal' || window.incognito) return;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await drain();
      const tabs = await api.tabs.query({ windowId: origin.windowId });
      state = reconcileWindow(state, origin.windowId, tabs);
      // Replay observations after the snapshot, so an older query cannot overwrite them.
      await drain();
      const targetId = state.windows[origin.windowId]?.[1];
      if (targetId === undefined) { await persist(); await feedback('empty'); return; }

      const selectedAt = eventRevision;
      const target = await readStableTab(targetId);
      if (!target || target.windowId !== origin.windowId || target.incognito) {
        state = removeTab(state, targetId);
        await drain();
        await persist();
        await feedback('empty');
        return;
      }
      if (selectedAt !== eventRevision) continue;
      try {
        const activated = await api.tabs.update(targetId, { active: true });
        if (activated.windowId === origin.windowId && !activated.incognito) {
          state = observe(state, origin.windowId, targetId);
        }
        await drain();
        await persist();
        await feedback();
      } catch {
        // A closed target should disappear; a temporary editing restriction should be retryable.
        try { await api.tabs.get(targetId); } catch { state = removeTab(state, targetId); }
        await drain();
        await persist();
        await feedback('error');
      }
      return;
    }
    // Continuous user activity takes precedence over an old pending command.
    await drain();
    await persist();
    await feedback('error');
  }

  function toggle(tab) {
    const origin = captureOrigin(tab);
    return enqueue(async () => { await toggleNow(await origin); });
  }

  function start() {
    if (started) return;
    started = true;
    // MV3 listeners must be attached before the first asynchronous operation.
    api.commands.onCommand.addListener((command, tab) => {
      if (command === COMMAND) void toggle(tab);
    });
    api.action.onClicked.addListener(tab => { void toggle(tab); });
    api.tabs.onActivated.addListener(info => {
      record({ type: 'activate', tabId: info.tabId, windowId: info.windowId });
    });
    api.tabs.onRemoved.addListener(tabId => {
      record({ type: 'remove', tabId });
    });
    api.tabs.onDetached.addListener(tabId => {
      record({ type: 'detach', tabId });
    });
    api.tabs.onAttached.addListener((tabId, info) => {
      record({ type: 'attach', tabId, windowId: info.newWindowId });
    });
    api.tabs.onReplaced.addListener((addedId, removedId) => {
      record({ type: 'replace', addedId, removedId });
    });
    api.windows.onRemoved.addListener(windowId => {
      record({ type: 'window-remove', windowId });
    });
    const reconcile = () => {
      void enqueue(async () => {
        state = restoreState(state, await api.tabs.query({}));
        await drain();
        await persist();
      });
    };
    api.runtime.onInstalled.addListener(reconcile);
    api.runtime.onStartup.addListener(reconcile);
    void enqueue(async () => {});
  }

  async function idle() {
    let observed;
    do { observed = tail; await observed; } while (observed !== tail);
  }

  return { start, idle, toggle };
}
