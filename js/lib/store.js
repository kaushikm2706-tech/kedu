// store.js - saves your list in the browser (localStorage). Nothing leaves your device.
// A tiny undo history is kept in memory so "undo" can bring back the last change.
const KEY = 'kedu.v1';

export function makeStore(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  let state = { items: [], settings: { leadDays: 5, speak: true, lang: 'en-IN' }, sessions: [] };
  const history = [];
  try {
    const raw = storage && storage.getItem(KEY);
    if (raw) { const p = JSON.parse(raw); state = { ...state, ...p, settings: { ...state.settings, ...(p.settings || {}) } }; }
  } catch { /* corrupted storage: start fresh */ }

  const persist = () => { try { storage && storage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ } };
  const snapshot = () => { history.push(JSON.stringify(state.items)); if (history.length > 20) history.shift(); };

  return {
    get items() { return state.items; },
    get settings() { return state.settings; },
    get sessions() { return state.sessions; },
    save(newItems) { snapshot(); state.items = [...state.items, ...newItems]; persist(); },
    update(id, patch) { snapshot(); state.items = state.items.map((i) => (i.id === id ? { ...i, ...patch } : i)); persist(); },
    remove(ids) { snapshot(); state.items = state.items.filter((i) => !ids.includes(i.id)); persist(); },
    clear() { snapshot(); state.items = []; persist(); },
    undo() { if (!history.length) return false; state.items = JSON.parse(history.pop()); persist(); return true; },
    setSettings(p) { state.settings = { ...state.settings, ...p }; persist(); },
    addSession(s) { state.sessions = [...state.sessions, s].slice(-30); persist(); },
    replaceItems(items) { snapshot(); state.items = items; persist(); },
    exportJson() { return JSON.stringify({ app: 'kedu', version: 1, items: state.items, settings: state.settings }, null, 2); },
    importJson(text) {
      const p = JSON.parse(text);
      if (!p || p.app !== 'kedu' || !Array.isArray(p.items)) throw new Error('Not a Kedu file');
      const ok = p.items.filter((i) => i && i.id && i.name && /^\d{4}-\d{2}-\d{2}$/.test(i.date));
      snapshot(); const have = new Set(state.items.map((i) => i.id));
      state.items = [...state.items, ...ok.filter((i) => !have.has(i.id))]; persist();
      return ok.length;
    },
  };
}
