// Firestore version of the store interface described in store.js.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getFirestore, collection, doc, onSnapshot, setDoc, deleteDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { LEAD_FIELDS, FEEDBACK_FIELDS, DEFAULT_SETTINGS, sanitizeRecord, sanitizeList } from './logic.js';

const TIMEOUT_MS = 15000;
const BATCH_SIZE = 400;

function friendlyError(err) {
  if (err?.code === 'permission-denied') return new Error('The database refused this. The testing access may have expired.');
  if (err?.message === 'timeout') return new Error('No answer from the database. Check your internet connection. The change may save once you are back online.');
  return new Error('Could not reach the database. Check your internet connection and try again.');
}

function guard(promise) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS); });
  return Promise.race([promise, timeout]).catch((err) => { throw friendlyError(err); }).finally(() => clearTimeout(timer));
}

const toLists = (raw) => {
  const brands = sanitizeList(raw?.brands);
  return brands.length
    ? { brands, receptionists: sanitizeList(raw?.receptionists) }
    : { brands: [...DEFAULT_SETTINGS.brands], receptionists: [...DEFAULT_SETTINGS.receptionists] };
};

export function createFirestoreStore() {
  const db = getFirestore(initializeApp(firebaseConfig));
  const listsRef = doc(db, 'settings', 'lists');
  const listeners = new Set();
  const parts = {};
  const errorListeners = new Set();
  let ready = null;

  const snapshot = () => ({ leads: parts.leads ?? [], feedback: parts.feedback ?? [], settings: parts.settings ?? toLists() });

  function watch(key, ref, read) {
    return new Promise((resolve, reject) => {
      let fromServer = false;
      onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
        // Offline, the first answer is an empty local cache. Wait for the server.
        if (!fromServer && snap.metadata.fromCache) return;
        fromServer = true;
        parts[key] = read(snap);
        resolve();
        if (Object.keys(parts).length === 3) listeners.forEach((fn) => fn(snapshot()));
      }, (err) => {
        reject(err);
        errorListeners.forEach((fn) => fn(friendlyError(err)));
      });
    });
  }

  const records = (fields) => (snap) => snap.docs.map((d) => sanitizeRecord({ ...d.data(), id: d.id }, fields));

  const put = (name, fields) => (record) => {
    const clean = sanitizeRecord({ ...record, updatedAt: Date.now() }, fields);
    return guard(setDoc(doc(db, name, clean.id), clean));
  };

  async function replaceAll(data) {
    const ops = [];
    for (const [name, fields, list] of [['leads', LEAD_FIELDS, data.leads], ['feedback', FEEDBACK_FIELDS, data.feedback]]) {
      const keep = new Set(list.map((r) => r.id));
      snapshot()[name].filter((r) => !keep.has(r.id)).forEach((r) => ops.push((b) => b.delete(doc(db, name, r.id))));
      list.forEach((r) => ops.push((b) => b.set(doc(db, name, r.id), sanitizeRecord(r, fields))));
    }
    ops.push((b) => b.set(listsRef, toLists(data.settings)));
    for (let i = 0; i < ops.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      ops.slice(i, i + BATCH_SIZE).forEach((op) => op(batch));
      await guard(batch.commit());
    }
  }

  return {
    async load() {
      ready ??= Promise.all([
        watch('leads', collection(db, 'leads'), records(LEAD_FIELDS)),
        watch('feedback', collection(db, 'feedback'), records(FEEDBACK_FIELDS)),
        watch('settings', listsRef, (snap) => toLists(snap.data())),
      ]);
      await guard(ready);
      return snapshot();
    },
    saveLead: put('leads', LEAD_FIELDS),
    saveFeedback: put('feedback', FEEDBACK_FIELDS),
    deleteLead: (id) => guard(deleteDoc(doc(db, 'leads', id))),
    deleteFeedback: (id) => guard(deleteDoc(doc(db, 'feedback', id))),
    saveLists: (lists) => guard(setDoc(listsRef, toLists(lists))),
    replaceAll,
    subscribe(onChange, onError) {
      listeners.add(onChange);
      if (onError) errorListeners.add(onError);
      return () => listeners.delete(onChange);
    },
  };
}
