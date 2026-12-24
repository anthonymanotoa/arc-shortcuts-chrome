export const validId = value => Number.isSafeInteger(value) && value >= 0;
export const emptyState = () => ({ version: 1, windows: {} });
const unique = pair => [...new Set(pair.filter(validId))].slice(0, 2);

export function observe(state, windowId, tabId) {
  if (!validId(windowId) || !validId(tabId)) return state;
  return {
    version: 1,
    windows: { ...state.windows, [windowId]: unique([tabId, ...(state.windows[windowId] || [])]) },
  };
}

export function removeTab(state, tabId) {
  const windows = {};
  for (const [windowId, pair] of Object.entries(state.windows)) {
    const remaining = pair.filter(id => id !== tabId);
    if (remaining.length) windows[windowId] = remaining;
  }
  return { version: 1, windows };
}

export function removeWindow(state, windowId) {
  const windows = { ...state.windows };
  delete windows[windowId];
  return { version: 1, windows };
}

export function replaceTab(state, addedId, removedId) {
  if (!validId(addedId)) return removeTab(state, removedId);
  const windows = Object.fromEntries(Object.entries(state.windows).map(([windowId, pair]) =>
    [windowId, unique(pair.map(id => id === removedId ? addedId : id))]
  ));
  return { version: 1, windows };
}

// Only IDs, window IDs, active state and access timestamps are examined.
export function reconcileWindow(state, windowId, tabs) {
  if (!validId(windowId)) return state;
  const live = tabs.filter(tab => validId(tab.id) && tab.windowId === windowId && !tab.incognito);
  const valid = new Set(live.map(tab => tab.id));
  let pair = unique((state.windows[windowId] || []).filter(id => valid.has(id)));
  const current = live.find(tab => tab.active);
  if (current) pair = unique([current.id, ...pair]);
  if (current && pair.length < 2) {
    const previous = live.filter(tab => tab.id !== current.id &&
      Number.isFinite(tab.lastAccessed) && tab.lastAccessed > 0)
      .sort((a, b) => b.lastAccessed - a.lastAccessed)[0];
    if (previous) pair.push(previous.id);
  }
  const next = removeWindow(state, windowId);
  if (pair.length) next.windows[windowId] = pair;
  return next;
}

export function restoreState(saved, tabs) {
  let state = emptyState();
  if (saved?.version === 1 && saved.windows && typeof saved.windows === 'object' && !Array.isArray(saved.windows)) {
    for (const [key, pair] of Object.entries(saved.windows)) {
      const windowId = Number(key);
      if (validId(windowId) && String(windowId) === key && Array.isArray(pair)) {
        state.windows[key] = unique(pair);
      }
    }
  }
  const liveWindowIds = [...new Set(tabs.filter(tab => !tab.incognito && validId(tab.id) && validId(tab.windowId))
    .map(tab => tab.windowId))];
  state.windows = Object.fromEntries(Object.entries(state.windows).filter(([key]) => liveWindowIds.includes(Number(key))));
  for (const id of liveWindowIds) state = reconcileWindow(state, id, tabs);
  return state;
}
