export function event() {
  const listeners = new Set();
  return {
    addListener(listener) { listeners.add(listener); },
    removeListener(listener) { listeners.delete(listener); },
    emit(...args) { for (const listener of listeners) listener(...args); },
    clear() { listeners.clear(); },
  };
}

export function fakeChrome(initialTabs, initialState = {}) {
  let clock = 1000;
  const tabs = new Map(initialTabs.map(tab => [tab.id, { index: tab.id, incognito: false, ...tab }]));
  const session = structuredClone(initialState);
  const calls = [];
  const events = {
    activated: event(), removed: event(), attached: event(), detached: event(),
    replaced: event(), windowRemoved: event(), command: event(), action: event(),
    installed: event(), startup: event(),
  };
  let updateHook;
  let failStorage = false;
  const safeTab = tab => {
    const result = { ...tab };
    for (const property of ['url', 'pendingUrl', 'title', 'favIconUrl']) {
      Object.defineProperty(result, property, { get() { throw new Error(`Sensitive property read: ${property}`); } });
    }
    return result;
  };
  const active = windowId => [...tabs.values()].find(tab => tab.windowId === windowId && tab.active)?.id;
  function activate(id) {
    const tab = tabs.get(id);
    if (!tab) throw new Error('Missing tab');
    for (const other of tabs.values()) if (other.windowId === tab.windowId) other.active = false;
    tab.active = true;
    tab.lastAccessed = ++clock;
    events.activated.emit({ tabId: id, windowId: tab.windowId });
  }
  const api = {
    tabs: {
      async query(filter = {}) {
        return [...tabs.values()].filter(tab =>
          (filter.windowId === undefined || tab.windowId === filter.windowId) &&
          (!filter.active || tab.active) &&
          (!filter.lastFocusedWindow || tab.windowId === api.focusedWindow)
        ).map(safeTab);
      },
      async get(id) {
        if (!tabs.has(id)) throw new Error('No tab with id');
        return safeTab(tabs.get(id));
      },
      async update(id, properties) {
        calls.push({ id, properties });
        if (updateHook) await updateHook(id);
        if (!tabs.has(id)) throw new Error('No tab with id');
        if (properties.active) activate(id);
        return safeTab(tabs.get(id));
      },
      onActivated: events.activated,
      onRemoved: events.removed,
      onAttached: events.attached,
      onDetached: events.detached,
      onReplaced: events.replaced,
    },
    windows: {
      async get(id) { return { id, type: 'normal', incognito: false }; },
      onRemoved: events.windowRemoved,
    },
    storage: { session: {
      async get() { if (failStorage) throw new Error('Storage unavailable'); return structuredClone(session); },
      async set(value) { if (failStorage) throw new Error('Storage unavailable'); Object.assign(session, structuredClone(value)); },
    } },
    commands: { onCommand: events.command },
    action: {
      onClicked: events.action,
      async setBadgeText() {}, async setTitle() {}, async setBadgeBackgroundColor() {},
    },
    runtime: { onInstalled: events.installed, onStartup: events.startup },
    focusedWindow: 1,
  };
  return {
    api, events, session, calls, active, activate,
    hookUpdate(hook) { updateHook = hook; },
    storageFails(value) { failStorage = value; },
    remove(id) {
      const tab = tabs.get(id);
      tabs.delete(id);
      events.removed.emit(id, { windowId: tab.windowId, isWindowClosing: false });
    },
    move(id, windowId) {
      const tab = tabs.get(id);
      const oldWindowId = tab.windowId;
      tab.windowId = windowId;
      tab.active = false;
      events.detached.emit(id, { oldWindowId });
      events.attached.emit(id, { newWindowId: windowId });
    },
    replace(oldId, newId) {
      const tab = tabs.get(oldId);
      tabs.delete(oldId);
      tabs.set(newId, { ...tab, id: newId });
      events.replaced.emit(newId, oldId);
    },
    resetListeners() { for (const source of Object.values(events)) source.clear(); },
  };
}
