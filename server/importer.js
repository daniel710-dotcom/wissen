// Automatischer Import aus externen Wissensquellen in den Feed.
import { db, getSettings, tx } from './db.js';
import { fetchArticle, categoryMembers } from './sources/wikipedia.js';
import { fetchApod } from './sources/nasa.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

const state = { running: false, startedAt: null, finishedAt: null, imported: 0, lastError: null, current: null };
export const importStatus = () => ({ ...state, totalImported: db.prepare("SELECT COUNT(*) n FROM posts WHERE source_type != 'own'").get().n });

function log(source, key, status, message = null, postId = null) {
  db.prepare('INSERT INTO import_log (source, item_key, status, message, post_id) VALUES (?,?,?,?,?)').run(source, key, status, message, postId);
}

function alreadyTried(source, key) {
  return !!db.prepare("SELECT 1 FROM import_log WHERE source = ? AND item_key = ? AND status IN ('imported','skipped','removed') LIMIT 1").get(source, key);
}

/** Speichert einen normalisierten Quell-Artikel als Beitrag. Gibt die Post-ID zurück. */
export function savePost(a, categoryId) {
  const existing = db.prepare('SELECT id FROM posts WHERE source_key = ?').get(a.sourceKey);
  if (existing) return { id: existing.id, created: false };
  return tx(() => {
    const r = db.prepare(
      `INSERT INTO posts (title, teaser, body, image_url, image_credit, gallery, category_id, source_type, source_key,
        source_name, source_url, license, license_url, language)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      a.title, a.teaser,
      a.body + (a.truncated ? '\n\n*Auszug – der vollständige Artikel enthält weitere Abschnitte.*' : ''),
      a.imageUrl, a.imageCredit ? JSON.stringify(a.imageCredit) : null, JSON.stringify(a.gallery || []),
      categoryId, a.sourceKey.split(':')[0], a.sourceKey, a.sourceName, a.sourceUrl, a.license, a.licenseUrl, a.language
    );
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO post_sources (post_id, label, url, sort) VALUES (?,?,?,?)');
    a.sources.forEach((s, i) => ins.run(id, s.label, s.url, i));
    return { id, created: true };
  });
}

/** Importiert genau einen Wikipedia-Artikel (für "manuell importieren"). */
export async function importWikipediaTitle(title, lang, categoryId, { requireImage = false, auto = false } = {}) {
  const a = await fetchArticle(title, lang);
  if (!a) { log('wikipedia', title, 'skipped', 'Nicht gefunden oder Begriffsklärung'); return null; }
  if (requireImage && !a.imageUrl) { log('wikipedia', title, 'skipped', 'Kein Bild'); return null; }
  if (a.teaser.length < 120) { log('wikipedia', title, 'skipped', 'Zu kurz'); return null; }
  const removed = db.prepare("SELECT 1 FROM import_log WHERE source='wikipedia' AND item_key=? AND status='removed'").get(a.sourceKey);
  if (removed && auto) return null; // vom Nutzer gelöscht -> nicht automatisch neu holen
  const { id, created } = savePost(a, categoryId);
  if (created) { log('wikipedia', title, 'imported', null, id); log('wikipedia', a.sourceKey, 'imported', null, id); }
  return { id, created };
}

/** Füllt jede aktive Kategorie mit `perCategory` neuen Beiträgen auf. */
export async function runImport({ perCategory, categoryIds } = {}) {
  if (state.running) return importStatus();
  const settings = getSettings();
  perCategory = perCategory || settings.importPerCategory;
  Object.assign(state, { running: true, startedAt: new Date().toISOString(), imported: 0, lastError: null });
  try {
    let cats = db.prepare('SELECT * FROM categories WHERE active = 1 ORDER BY sort').all();
    if (categoryIds?.length) cats = cats.filter((c) => categoryIds.includes(c.id));
    for (const cat of shuffle(cats)) {
      state.current = cat.name;
      const lang = settings.wikipediaLang;
      // Erst die festgelegten Startartikel, dann Entdeckung über Wikipedia-Kategorien
      const seeds = new Set(JSON.parse(cat.seed_titles));
      let candidates = [...seeds].filter((t) => !alreadyTried('wikipedia', t));
      if (candidates.length < perCategory) {
        for (const wc of shuffle(JSON.parse(cat.wiki_categories))) {
          try {
            const found = await categoryMembers(wc, lang);
            candidates.push(...shuffle(found).filter((t) => !alreadyTried('wikipedia', t)));
          } catch (e) { state.lastError = e.message; }
          if (candidates.length >= perCategory * 4) break;
        }
      }
      let added = 0;
      for (const title of [...new Set(candidates)]) {
        if (added >= perCategory) break;
        try {
          // Fest gewählte Artikel auch ohne Bild; automatisch entdeckte nur mit Bild
          const r = await importWikipediaTitle(title, lang, cat.id, { requireImage: !seeds.has(title), auto: true });
          if (r?.created) { added++; state.imported++; }
          else if (r && !r.created) log('wikipedia', title, 'skipped', 'Schon vorhanden');
        } catch (e) {
          state.lastError = e.message;
          log('wikipedia', title, 'failed', e.message);
        }
        await sleep(150); // höflich zu den Wikimedia-Servern
      }
    }
    if (settings.nasaEnabled) {
      state.current = 'NASA APOD';
      const space = db.prepare("SELECT id FROM categories WHERE slug = 'weltraum'").get();
      try {
        for (const a of await fetchApod({ apiKey: settings.nasaApiKey, count: perCategory + 2 })) {
          const { id, created } = savePost(a, space?.id ?? null);
          if (created) { state.imported++; log('nasa-apod', a.sourceKey, 'imported', null, id); }
        }
      } catch (e) { state.lastError = e.message; }
    }
  } finally {
    Object.assign(state, { running: false, current: null, finishedAt: new Date().toISOString() });
  }
  return importStatus();
}

let lastAuto = 0;
/** Wird z.B. vom Feed aufgerufen, wenn kaum noch ungelesene Beiträge da sind. */
export function maybeAutoImport(reason) {
  if (!getSettings().autoImport || state.running) return;
  if (Date.now() - lastAuto < 5 * 60 * 1000) return; // höchstens alle 5 Minuten
  lastAuto = Date.now();
  console.log(`[import] Automatischer Import gestartet (${reason})`);
  runImport().then((s) => console.log(`[import] fertig: ${s.imported} neue Beiträge`)).catch((e) => console.error('[import]', e));
}

export function startScheduler() {
  const count = db.prepare("SELECT COUNT(*) n FROM posts WHERE source_type != 'own'").get().n;
  if (count < 30) setTimeout(() => maybeAutoImport('Erststart'), 1500);
  setInterval(() => maybeAutoImport('Zeitplan'), 6 * 60 * 60 * 1000).unref();
}
