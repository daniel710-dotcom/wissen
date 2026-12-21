// Lädt den gemeinsamen Wissenskatalog (statische JSON-Dateien, täglich per GitHub Action erneuert).
const BASE = `${import.meta.env.BASE_URL}catalog/`;
let indexPromise = null;
const detailCache = new Map();

export function loadIndex(force = false) {
  if (!indexPromise || force) {
    indexPromise = fetch(BASE + 'index.json' + (force ? `?t=${Date.now()}` : ''), { cache: force ? 'reload' : 'default' })
      .then((r) => (r.ok ? r.json() : { posts: [], missing: true }))
      .catch(() => ({ posts: [], offline: true }));
  }
  return indexPromise;
}

export async function loadDetail(id) {
  if (!detailCache.has(id)) {
    detailCache.set(id, fetch(`${BASE}posts/${encodeURIComponent(id)}.json`).then((r) => {
      if (!r.ok) throw new Error('Beitrag nicht gefunden');
      return r.json();
    }).catch((e) => { detailCache.delete(id); throw e; }));
  }
  return detailCache.get(id);
}
