// Phone e data rakha (IndexedDB). Protiti account er alada database.
let db;
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = t => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });

export async function openStore(uid) {
  const r = indexedDB.open('mh2_' + uid, 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('msgs', { keyPath: 'id' });
    r.result.createObjectStore('kv');
  };
  db = await req(r);
}
export const allMsgs = () => req(db.transaction('msgs').objectStore('msgs').getAll());
export async function putMsg(m) { const t = db.transaction('msgs', 'readwrite'); t.objectStore('msgs').put(m); await done(t); }
export const getKv = k => req(db.transaction('kv').objectStore('kv').get(k));
export async function setKv(k, v) { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); await done(t); }
export async function delMsg(id) { const t = db.transaction('msgs', 'readwrite'); t.objectStore('msgs').delete(id); await done(t); }
