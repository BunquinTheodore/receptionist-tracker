// Persistence behind one async interface. The only implementation today is
// localStorage. A shared backend (for example Firestore) can implement the same
// methods later without changing the UI:
//   load() -> { leads, feedback, settings }
//   saveLead(lead), deleteLead(id), saveFeedback(entry), deleteFeedback(id)
//   saveLists({ brands, receptionists }), replaceAll(data)
//   subscribe(onChange) -> unsubscribe; onChange(data) runs after every change
// Every method rejects with an Error whose message is safe to show to the user.

import { APP_ID, emptyData, removeById, toBackup, upsertById, validateBackup } from './logic.js';

const KEY = `${APP_ID}.v1`;

function friendlyError(err) {
  if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
    return new Error('Could not save: this browser storage is full. Export a backup, then delete old leads.');
  }
  if (err && err.name === 'SecurityError') {
    return new Error('This browser is blocking saved data (private mode or strict settings). Changes will be lost when you close the tab.');
  }
  return new Error('Could not save to this browser. Export a backup now so nothing is lost.');
}

export function createLocalStore(storage = globalThis.localStorage) {
  const listeners = new Set();
  let cache = null;

  function read() {
    let raw;
    try {
      raw = storage.getItem(KEY);
    } catch (err) {
      throw friendlyError(err);
    }
    if (!raw) return emptyData();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Saved data in this browser is damaged and could not be read. Import your latest backup.');
    }
    const result = validateBackup(parsed);
    if (!result.ok) throw new Error(`Saved data could not be read. ${result.error}`);
    return result.data;
  }

  function write(next) {
    try {
      storage.setItem(KEY, JSON.stringify(toBackup(next)));
    } catch (err) {
      throw friendlyError(err);
    }
    cache = next;
    listeners.forEach((fn) => fn(next));
    return next;
  }

  async function current() {
    if (!cache) cache = read();
    return cache;
  }

  async function update(change) {
    const data = await current();
    return write(change(data));
  }

  return {
    async load() {
      cache = read();
      return cache;
    },
    saveLead: (lead) => update((d) => ({ ...d, leads: upsertById(d.leads, { ...lead, updatedAt: Date.now() }) })),
    deleteLead: (id) => update((d) => ({ ...d, leads: removeById(d.leads, id) })),
    saveFeedback: (entry) => update((d) => ({ ...d, feedback: upsertById(d.feedback, { ...entry, updatedAt: Date.now() }) })),
    deleteFeedback: (id) => update((d) => ({ ...d, feedback: removeById(d.feedback, id) })),
    saveLists: (lists) => update((d) => ({ ...d, settings: { brands: [...lists.brands], receptionists: [...lists.receptionists] } })),
    replaceAll: async (data) => write({ leads: [...data.leads], feedback: [...data.feedback], settings: { ...data.settings } }),
    subscribe(onChange) {
      listeners.add(onChange);
      const onStorage = (e) => {
        if (e.key !== KEY) return;
        try {
          cache = read();
          onChange(cache);
        } catch {
          /* The next action will surface the read error to the user. */
        }
      };
      globalThis.addEventListener?.('storage', onStorage);
      return () => {
        listeners.delete(onChange);
        globalThis.removeEventListener?.('storage', onStorage);
      };
    },
  };
}
