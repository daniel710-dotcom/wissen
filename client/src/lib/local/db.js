// Dauerhafte Speicherung im Browser (IndexedDB). Zwei Speicher:
//   kv     Einstellungen, Profil, Interaktionen, Kategorien … (Schlüssel -> Wert)
//   posts  eigene und lokal importierte Beiträge (inkl. Bild als Blob)
// Beim Start wird alles in den Speicher geladen; Schreiben passiert sofort im Hintergrund.
const DB_NAME = 'wissen';
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('posts')) db.createObjectStore('posts', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

const wrap = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export async function loadAll() {
  const kvStore = await store('kv');
  const [keys, values] = await Promise.all([wrap(kvStore.getAllKeys()), wrap(kvStore.getAll())]);
  const kv = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
  const posts = await wrap((await store('posts')).getAll());
  return { kv, posts };
}

export const kvSet = async (key, value) => wrap((await store('kv', 'readwrite')).put(value, key));
export const postPut = async (post) => wrap((await store('posts', 'readwrite')).put(post));
export const postDelete = async (id) => wrap((await store('posts', 'readwrite')).delete(id));

export async function clearAll() {
  const db = await open();
  const tx = db.transaction(['kv', 'posts'], 'readwrite');
  tx.objectStore('kv').clear();
  tx.objectStore('posts').clear();
  return new Promise((r) => { tx.oncomplete = r; });
}

// Browser bitten, die Daten nicht bei Speicherknappheit zu löschen
export const persist = () => navigator.storage?.persist?.().catch(() => false);
