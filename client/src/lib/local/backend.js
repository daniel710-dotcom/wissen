// Die „API“ der App – läuft komplett im Browser. Sie beantwortet dieselben Pfade wie früher der
// Server, sodass die Oberfläche unverändert bleibt:
//   Wissenskatalog  -> statische Dateien (catalog.js), für alle gleich
//   Persönliches    -> IndexedDB auf diesem Gerät (Likes, Gespeichertes, eigene Beiträge, Kategorien)
import { DEFAULT_CATEGORIES } from '../../../../shared/categories.js';
import { fetchArticle, qualitySearch, categoryMembers, parseWikiInput } from '../../../../shared/wikipedia.js';
import { addWikidataFacts } from '../../../../shared/wikidata.js';
import { loadAll, kvSet, postPut, postDelete, clearAll, persist } from './db.js';
import { loadIndex, loadDetail } from './catalog.js';
import { shrinkImage, blobToDataUrl, dataUrlToBlob } from './images.js';

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// ---------- Zustand ----------
const S = {
  ready: null,
  profile: null, interests: [], inter: {}, catOverrides: {}, customCats: [], hidden: [], tried: {}, log: [],
  settings: { autoImport: true, wikipediaLang: 'de', importPerCategory: 5 },
  local: new Map(),       // eigene + lokal importierte Beiträge
  imageUrls: new Map(),   // Objekt-URLs für Bilder eigener Beiträge
  index: { posts: [] },
  catalogById: new Map(),
  importState: { running: false, current: null, imported: 0, lastError: null, finishedAt: null },
};

const save = (key) => kvSet(key, S[key]);
let interTimer;
const saveInter = () => { clearTimeout(interTimer); interTimer = setTimeout(() => kvSet('inter', S.inter), 300); };

function init() {
  if (S.ready) return S.ready;
  S.ready = (async () => {
    const [{ kv, posts }, index] = await Promise.all([loadAll(), loadIndex()]);
    for (const k of ['profile', 'interests', 'inter', 'catOverrides', 'customCats', 'hidden', 'tried', 'log']) if (kv[k] !== undefined) S[k] = kv[k];
    S.settings = { ...S.settings, ...(kv.settings || {}) };
    for (const p of posts) S.local.set(p.id, p);
    setIndex(index);
    persist();
  })();
  return S.ready;
}

function setIndex(index) {
  S.index = index;
  S.catalogById = new Map(index.posts.map((p) => [p.id, p]));
}

const now = () => new Date().toISOString();
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const isUrl = (u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };

// ---------- Kategorien ----------
function categories() {
  const builtIn = DEFAULT_CATEGORIES.map((c, i) => ({ ...c, sort: i, builtIn: true, active: true, wikiCategories: c.wiki, seedTitles: c.seeds }));
  const all = [...builtIn, ...S.customCats.map((c, i) => ({ ...c, sort: 100 + i, builtIn: false }))]
    .map((c) => ({ ...c, ...(S.catOverrides[c.slug] || {}) }))
    .filter((c) => !c.deleted);
  return all.sort((a, b) => a.sort - b.sort);
}
const catMap = () => new Map(categories().map((c) => [c.slug, c]));
const catRef = (c) => (c ? { id: c.slug, slug: c.slug, name: c.name, icon: c.icon, color: c.color } : null);

// ---------- Beiträge ----------
function imageUrlOf(p) {
  if (p.imageBlob) {
    if (!S.imageUrls.has(p.id)) S.imageUrls.set(p.id, URL.createObjectURL(p.imageBlob));
    return S.imageUrls.get(p.id);
  }
  return p.imageUrl || null;
}

function allPosts() {
  const hidden = new Set(S.hidden);
  const out = S.index.posts.filter((p) => !hidden.has(p.id));
  for (const p of S.local.values()) if (!S.catalogById.has(p.id)) out.push(p);
  return out;
}

function toClient(p, cats = catMap(), full = false) {
  const i = S.inter[p.id] || {};
  const out = {
    id: p.id, type: p.type || 'article', title: p.title, subtitle: p.subtitle || null, teaser: p.teaser || '',
    answer: p.answer ?? null, articleTitle: p.articleTitle || null,
    imageUrl: imageUrlOf(p), imageCredit: p.imageCredit || null,
    category: catRef(cats.get(p.category)),
    sourceType: p.sourceType, sourceName: p.sourceName, quality: p.quality || null, language: p.language || 'de',
    date: p.date || null,
    author: p.sourceType === 'own' ? { name: p.authorName || S.profile?.name || 'Ich' } : null,
    createdAt: p.createdAt || p.added || p.date, updatedAt: p.updatedAt || p.createdAt || p.added || p.date,
    liked: !!i.liked, saved: !!i.saved, read: !!i.readAt, seen: (i.seen || 0) > 0, likeCount: 0,
    canEdit: p.sourceType === 'own', isLocal: S.local.has(p.id) && !S.catalogById.has(p.id),
  };
  if (full) {
    out.body = p.body || '';
    out.facts = (p.facts || []).map((f) => (typeof f === 'string' ? { v: f } : f));
    out.factsSource = p.factsSource || null;
    out.gallery = p.gallery || [];
    out.sources = p.sources || [];
    out.sourceUrl = p.sourceUrl || null;
    out.license = p.license || null;
    out.licenseUrl = p.licenseUrl || null;
  }
  return out;
}

async function fullPost(id) {
  if (S.local.has(id) && !S.catalogById.has(id)) return S.local.get(id);
  const summary = S.catalogById.get(id);
  if (!summary) return null;
  return { ...summary, ...(await loadDetail(id)) };
}

// ---------- Feed-Ranking (personalisiert) ----------
function feed({ exclude = [], category = null, limit = 8 }) {
  const ex = new Set(exclude);
  const cats = catMap();
  const activeSlugs = new Set([...cats.values()].filter((c) => c.active).map((c) => c.slug));
  const rows = allPosts().filter((p) => (category ? p.category === category : !p.category || activeSlugs.has(p.category)));
  const interests = new Set(S.interests);
  const likesByCat = {};
  for (const [id, i] of Object.entries(S.inter)) {
    if (!i.liked && !i.saved) continue;
    const p = S.catalogById.get(id) || S.local.get(id);
    if (p) likesByCat[p.category] = (likesByCat[p.category] || 0) + 1;
  }
  const t = Date.now();
  const scored = rows.filter((p) => !ex.has(p.id)).map((p) => {
    const i = S.inter[p.id] || {};
    let s = Math.random() * 1.6;                                        // Abwechslung
    if (interests.size && interests.has(p.category)) s += 2.5;          // gewählte Interessen
    s += Math.min(likesByCat[p.category] || 0, 6) * 0.35;               // gelernte Vorlieben
    if (p.quality === 'exzellent') s += 0.4;                            // geprüfte Qualität
    if (p.sourceType === 'own' && t - Date.parse(p.createdAt) < 3 * 864e5) s += 3; // neue eigene Beiträge
    if (p.sourceType === 'idw') s += t - Date.parse(p.date) < 7 * 864e5 ? 0.3 : -0.6; // Forschungsmeldungen: aktuell leicht vorn
    const short = p.type === 'fact' || p.type === 'quiz';
    if (short) s += 0.8;                                                // Einzelfakten & Quiz zuerst: schnell zu lesen
    if (!p.imageUrl) s -= short ? 0.25 : 0.5;                           // Beiträge mit Bild bevorzugen
    if (i.readAt) s -= 8;                                               // gelesen -> weit nach hinten
    else if (i.seen) s -= 2 + Math.min(i.seen, 4);                      // schon gesehen
    return { p, s };
  }).sort((a, b) => b.s - a.s);

  // Nicht mehr als 2 Beiträge derselben Kategorie hintereinander,
  // höchstens jeder vierte Beitrag eine Pressemitteilung (außer im Kategorie-Feed ohne Alternativen)
  const picked = [];
  // Abwechslung auch bei der Art: nie mehr als 2 Fakten / 2 Quizfragen / 2 Artikel hintereinander
  const pool = [...scored.filter((x) => x.p.type === 'fact').slice(0, limit * 6), ...scored.filter((x) => x.p.type === 'quiz').slice(0, limit * 4),
    ...scored.filter((x) => x.p.type !== 'fact' && x.p.type !== 'quiz').slice(0, limit * 4)].sort((a, b) => b.s - a.s);
  const kind = (p) => p.type || 'article';
  const CYCLE = ['fact', 'quiz', 'fact', 'article'];
  while (picked.length < limit && pool.length) {
    const last2 = picked.slice(-2).map((x) => x.p.category);
    const lastK = picked.slice(-2).map((x) => kind(x.p));
    const pressOk = !picked.slice(-3).some((x) => x.p.sourceType === 'idw');
    const fine = (x) => !(last2.length === 2 && last2.every((c) => c === x.p.category)) && (pressOk || x.p.sourceType !== 'idw');
    // Rhythmus: Fakt, Quiz, Fakt, Artikel … (fehlt eine Art, springt die nächste ein)
    const want = CYCLE[picked.length % CYCLE.length];
    let idx = pool.findIndex((x) => fine(x) && kind(x.p) === want);
    if (idx < 0) idx = pool.findIndex((x) => fine(x) && !(lastK.length === 2 && lastK.every((k) => k === kind(x.p))));
    if (idx < 0) idx = pool.findIndex(fine);
    if (idx < 0) idx = pool.findIndex((x) => pressOk || x.p.sourceType !== 'idw');
    if (idx < 0) idx = 0;
    picked.push(pool.splice(idx, 1)[0]);
  }
  const unreadLeft = scored.filter((x) => !S.inter[x.p.id]?.readAt && !S.inter[x.p.id]?.seen).length;
  // Eigene Kategorien füllen sich direkt aus Wikipedia, wenn ihnen die Beiträge ausgehen
  if (category && unreadLeft < 5 && cats.get(category) && !cats.get(category).builtIn) runImport({ categoryIds: [category] });
  return { posts: picked.map((x) => toClient(x.p, cats)), unreadLeft, total: rows.length };
}

function listPosts(q) {
  const cats = catMap();
  let rows = allPosts();
  if (q.get('mine')) rows = rows.filter((p) => p.sourceType === 'own');
  if (q.get('saved')) rows = rows.filter((p) => S.inter[p.id]?.saved).sort((a, b) => (S.inter[b.id].savedAt || '').localeCompare(S.inter[a.id].savedAt || ''));
  else if (q.get('liked')) rows = rows.filter((p) => S.inter[p.id]?.liked);
  else rows = [...rows].sort((a, b) => (b.createdAt || b.added || '').localeCompare(a.createdAt || a.added || ''));
  if (q.get('category')) rows = rows.filter((p) => p.category === q.get('category'));
  if (q.get('q')) {
    const needle = q.get('q').toLowerCase();
    rows = rows.filter((p) => p.title.toLowerCase().includes(needle) || (p.teaser || '').toLowerCase().includes(needle) || (p.articleTitle || '').toLowerCase().includes(needle))
      .sort((a, b) => Number(b.title.toLowerCase().includes(needle)) - Number(a.title.toLowerCase().includes(needle)));
  }
  const limit = Math.min(Number(q.get('limit')) || 60, 300);
  return rows.slice(0, limit).map((p) => toClient(p, cats));
}

// Zu einem Fakt / einer Quizfrage den passenden Wikipedia-Artikel laden: aus dem Katalog, sonst live
const articleCache = new Map();
async function articleFor(title) {
  const inCatalog = allPosts().find((o) => o.sourceType === 'wikipedia' && o.title === title);
  if (inCatalog) return fullPost(inCatalog.id);
  if (!articleCache.has(title)) {
    articleCache.set(title, fetchArticle(title, 'de').catch((e) => { articleCache.delete(title); throw e; }));
  }
  return articleCache.get(title);
}

async function getPost(id) {
  let p = await fullPost(id);
  if (!p) throw new HttpError(404, 'Beitrag nicht gefunden');
  const cats = catMap();
  let fact = null;
  if (p.type === 'fact' || p.type === 'quiz') {
    fact = { type: p.type, text: p.title, answer: p.answer ?? null, note: p.teaser || null, articleTitle: p.articleTitle,
      sourceName: p.sourceName, sourceUrl: p.sourceUrl, license: p.license, licenseUrl: p.licenseUrl, date: p.date };
    let article = null, articleError = null;
    try { article = p.articleTitle ? await articleFor(p.articleTitle) : null; } catch (e) { articleError = e.message; }
    fact.articleError = article ? null : (articleError || 'Zum Thema gibt es keinen ausführlichen Artikel.');
    if (article) {
      p = { ...article, id: p.id, type: p.type, category: p.category, answer: p.answer, articleTitle: p.articleTitle,
        imageUrl: article.imageUrl || p.imageUrl, imageCredit: article.imageUrl ? article.imageCredit : p.imageCredit };
    } else {
      p = { ...p, title: p.articleTitle || p.title, teaser: '', body: '', sources: [] };
    }
  }
  const post = toClient(p, cats, true);
  post.fact = fact;
  const words = new Set((p.title + ' ' + p.teaser).toLowerCase().match(/[a-zäöüß]{5,}/g) || []);
  post.related = allPosts().filter((o) => o.id !== p.id && (o.category === p.category || !p.category)).map((o) => {
    const ow = (o.title + ' ' + o.teaser).toLowerCase().match(/[a-zäöüß]{5,}/g) || [];
    return { o, s: ow.filter((w) => words.has(w)).length + (S.inter[o.id]?.readAt ? -2 : 0) + Math.random() };
  }).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => toClient(x.o, cats));
  return post;
}

function interact(id, b) {
  const p = S.catalogById.get(id) || S.local.get(id);
  if (!p) throw new HttpError(404, 'Beitrag nicht gefunden');
  const i = (S.inter[id] ||= {});
  if (typeof b.liked === 'boolean') i.liked = b.liked;
  if (typeof b.saved === 'boolean') { i.saved = b.saved; i.savedAt = b.saved ? now() : null; }
  if (b.seen) i.seen = (i.seen || 0) + 1;
  if (typeof b.read === 'boolean') i.readAt = b.read ? i.readAt || now() : null;
  saveInter();
  return toClient(p);
}

// ---------- Eigene Beiträge ----------
async function postFromForm(fd, existing = null) {
  const title = String(fd.get('title') || '').trim();
  const teaser = String(fd.get('teaser') || '').trim();
  if (!title) throw new HttpError(400, 'Überschrift fehlt');
  if (title.length > 160) throw new HttpError(400, 'Überschrift ist zu lang (max. 160 Zeichen)');
  if (!teaser) throw new HttpError(400, 'Kurztext für den Feed fehlt');
  if (teaser.length > 500) throw new HttpError(400, 'Kurztext ist zu lang (max. 500 Zeichen)');
  const sources = J(fd.get('sources'), []).map((s) => ({ label: String(s.label || '').trim().slice(0, 200), url: String(s.url || '').trim() }))
    .filter((s) => s.label || s.url).map((s) => ({ label: s.label || s.url, url: s.url || null }));
  for (const s of sources) if (s.url && !isUrl(s.url)) throw new HttpError(400, `Ungültiger Link: ${s.url}`);
  const category = String(fd.get('categoryId') || '') || null;
  if (category && !catMap().has(category)) throw new HttpError(400, 'Kategorie existiert nicht');
  const file = fd.get('image');
  let imageBlob = existing?.imageBlob || null;
  if (file && file.size) imageBlob = await shrinkImage(file);
  else if (fd.get('removeImage') === '1') imageBlob = null;
  if (existing && imageBlob !== existing.imageBlob && S.imageUrls.has(existing.id)) { URL.revokeObjectURL(S.imageUrls.get(existing.id)); S.imageUrls.delete(existing.id); }
  return {
    ...(existing || { id: `own-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: now(), sourceType: 'own', language: 'de' }),
    title, teaser, body: String(fd.get('body') || '').slice(0, 100000),
    facts: J(fd.get('facts'), []).map((f) => String(f).trim()).filter(Boolean).slice(0, 12),
    sources, category, imageBlob, imageUrl: null,
    sourceName: `Beitrag von ${S.profile?.name || 'mir'}`, authorName: S.profile?.name, updatedAt: now(),
  };
}

async function savePost(p) {
  S.local.set(p.id, p);
  await postPut(p);
}

// ---------- Import aus Wikipedia (im Browser) ----------
function addLog(source, key, status, message = null) {
  S.log.unshift({ source, item_key: key, status, message, created_at: now() });
  S.log = S.log.slice(0, 200);
  save('log');
}

async function importArticle(title, lang, category, { requireImage = false } = {}) {
  const a = await fetchArticle(title, lang);
  if (!a) return null;
  if (S.catalogById.has(a.id)) return { id: a.id, created: false };
  if (S.local.has(a.id)) return { id: a.id, created: false };
  if (requireImage && !a.imageUrl) return { skipped: 'Kein Bild' };
  try { await addWikidataFacts([a]); } catch { /* Fakten sind optional */ }
  await savePost({ ...a, category, added: now().slice(0, 10), createdAt: now() });
  return { id: a.id, created: true };
}

/** Füllt eigene Kategorien aus Wikipedia (Startartikel, Qualitätssuche, Wikipedia-Kategorien). */
async function runImport({ categoryIds } = {}) {
  const st = S.importState;
  if (st.running) return;
  let cats = categories().filter((c) => !c.builtIn && c.active);
  if (categoryIds?.length) cats = cats.filter((c) => categoryIds.includes(c.slug));
  Object.assign(st, { running: true, imported: 0, lastError: null });
  try {
    // Gemeinsamen Katalog neu laden (die GitHub Action erneuert ihn täglich)
    setIndex(await loadIndex(true));
    for (const cat of cats) {
      st.current = cat.name;
      const want = S.settings.importPerCategory || 5;
      let added = 0;
      const lang = S.settings.wikipediaLang;
      const tryTitle = async (title, seed) => {
        const key = `${cat.slug}:${title}`;
        if (S.tried[key] || added >= want) return;
        S.tried[key] = 1;
        try {
          const r = await importArticle(title, lang, cat.slug, { requireImage: !seed });
          if (r?.created) { added++; st.imported++; addLog('wikipedia', title, 'imported'); }
          else addLog('wikipedia', title, 'skipped', r?.skipped || (r ? 'Schon vorhanden' : 'Nicht gefunden'));
        } catch (e) { delete S.tried[key]; st.lastError = e.message; addLog('wikipedia', title, 'failed', e.message); }
      };
      for (const t of cat.seedTitles || []) await tryTitle(t, true);
      if (added < want) {
        try { for (const t of (await qualitySearch(cat.name, lang, 0, 30)).titles) await tryTitle(t, false); } catch (e) { st.lastError = e.message; }
      }
      for (const wc of cat.wikiCategories || []) {
        if (added >= want) break;
        try { for (const t of await categoryMembers(wc, lang)) await tryTitle(t, false); } catch (e) { st.lastError = e.message; }
      }
    }
    save('tried');
  } finally {
    Object.assign(st, { running: false, current: null, finishedAt: now() });
  }
}

function importStatus() {
  const localImports = [...S.local.values()].filter((p) => p.sourceType !== 'own').length;
  return {
    ...S.importState,
    totalImported: S.index.posts.length + localImports,
    catalog: { generatedAt: S.index.generatedAt || null, counts: S.index.counts || {}, total: S.index.posts.length, missing: !!S.index.missing, offline: !!S.index.offline },
    localImports,
    settings: S.settings,
  };
}

// ---------- Sicherung ----------
async function exportBackup() {
  const posts = await Promise.all([...S.local.values()].map(async (p) => {
    const { imageBlob, ...rest } = p;
    return imageBlob ? { ...rest, imageData: await blobToDataUrl(imageBlob) } : rest;
  }));
  const kv = {};
  for (const k of ['profile', 'interests', 'inter', 'catOverrides', 'customCats', 'hidden', 'settings']) kv[k] = S[k];
  return { app: 'WISSEN', version: 1, exportedAt: now(), kv, posts };
}

async function importBackup(data) {
  if (data?.app !== 'WISSEN' || !data.kv) throw new HttpError(400, 'Das ist keine WISSEN-Sicherung');
  await clearAll();
  for (const [k, v] of Object.entries(data.kv)) if (v !== undefined) await kvSet(k, v);
  for (const p of data.posts || []) {
    const { imageData, ...rest } = p;
    await postPut(imageData ? { ...rest, imageBlob: await dataUrlToBlob(imageData) } : rest);
  }
  return { ok: true, posts: (data.posts || []).length };
}

// ---------- Router ----------
export async function handle(method, url, body) {
  await init();
  const u = new URL(url, 'http://app');
  const parts = u.pathname.split('/').filter(Boolean);
  const [a, b, c] = parts;
  const route = `${method} /${a || ''}${b ? '/' + (['me', 'import'].includes(a) ? b : ':id') : ''}${c ? '/' + c : ''}`;
  const cats = () => catMap();

  switch (route) {
    case 'GET /me':
      return { authRequired: false, authed: true, user: S.profile && { id: 1, name: S.profile.name, theme: S.profile.theme || 'dark' } };
    case 'GET /users': return [];
    case 'POST /users': {
      const name = String(body?.name || '').trim().slice(0, 40);
      if (!name) throw new HttpError(400, 'Name fehlt');
      S.profile = { ...(S.profile || { theme: 'dark' }), name };
      await save('profile');
      return { id: 1, name, theme: S.profile.theme };
    }
    case 'PATCH /me':
      if (body?.theme) S.profile.theme = body.theme;
      if (body?.name?.trim()) S.profile.name = body.name.trim().slice(0, 40);
      await save('profile');
      return { ok: true };
    case 'GET /me/interests': return S.interests;
    case 'PUT /me/interests': S.interests = (body?.categoryIds || []).map(String); await save('interests'); return S.interests;
    case 'GET /me/stats': {
      const v = Object.values(S.inter);
      return { read: v.filter((i) => i.readAt).length, liked: v.filter((i) => i.liked).length, saved: v.filter((i) => i.saved).length, own: [...S.local.values()].filter((p) => p.sourceType === 'own').length };
    }

    case 'GET /categories': {
      const counts = {};
      for (const p of allPosts()) counts[p.category] = (counts[p.category] || 0) + 1;
      return categories().map((c) => ({ id: c.slug, slug: c.slug, name: c.name, icon: c.icon, color: c.color, sort: c.sort, active: c.active !== false, builtIn: c.builtIn, wikiCategories: c.wikiCategories || [], seedTitles: c.seedTitles || [], postCount: counts[c.slug] || 0 }));
    }
    case 'POST /categories': {
      const name = String(body?.name || '').trim().slice(0, 40);
      if (!name) throw new HttpError(400, 'Name fehlt');
      let slug = 'eigen-' + (name.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'kategorie');
      while (cats().has(slug)) slug += '-2';
      const list = (v) => (Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean).slice(0, 50) : []);
      S.customCats.push({ slug, name, icon: String(body.icon || '✨').slice(0, 8), color: /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : '#7c5cff', active: body.active !== false, wikiCategories: list(body.wikiCategories), seedTitles: list(body.seedTitles) });
      await save('customCats');
      runImport({ categoryIds: [slug] }); // direkt mit Wikipedia-Artikeln füllen
      return { id: slug, slug, name };
    }
    case 'PATCH /categories/:id': {
      const slug = b;
      const cat = cats().get(slug);
      if (!cat) throw new HttpError(404, 'Kategorie nicht gefunden');
      const patch = {};
      if (body.name?.trim()) patch.name = body.name.trim().slice(0, 40);
      if (body.icon) patch.icon = String(body.icon).slice(0, 8);
      if (/^#[0-9a-f]{6}$/i.test(body.color || '')) patch.color = body.color;
      if (typeof body.active === 'boolean') patch.active = body.active;
      if (cat.builtIn) { S.catOverrides[slug] = { ...(S.catOverrides[slug] || {}), ...patch }; await save('catOverrides'); }
      else {
        const list = (v) => (Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean).slice(0, 50) : undefined);
        const i = S.customCats.findIndex((x) => x.slug === slug);
        S.customCats[i] = { ...S.customCats[i], ...patch, ...(list(body.wikiCategories) ? { wikiCategories: list(body.wikiCategories) } : {}), ...(list(body.seedTitles) ? { seedTitles: list(body.seedTitles) } : {}) };
        await save('customCats');
      }
      return { ok: true };
    }
    case 'DELETE /categories/:id': {
      const cat = cats().get(b);
      if (!cat) return { ok: true };
      if (cat.builtIn) { S.catOverrides[b] = { ...(S.catOverrides[b] || {}), deleted: true }; await save('catOverrides'); }
      else { S.customCats = S.customCats.filter((x) => x.slug !== b); await save('customCats'); }
      return { ok: true };
    }

    case 'POST /feed': return feed(body || {});
    case 'GET /posts': return listPosts(u.searchParams);
    case 'GET /posts/:id': return getPost(decodeURIComponent(b));
    case 'POST /posts/:id/interact': return interact(decodeURIComponent(b), body || {});
    case 'POST /posts': {
      if (!S.profile) throw new HttpError(401, 'Bitte zuerst einen Namen festlegen');
      const p = await postFromForm(body);
      await savePost(p);
      return getPost(p.id);
    }
    case 'PUT /posts/:id': {
      const ex = S.local.get(decodeURIComponent(b));
      if (!ex || ex.sourceType !== 'own') throw new HttpError(403, 'Nur eigene Beiträge können bearbeitet werden');
      await savePost(await postFromForm(body, ex));
      return getPost(ex.id);
    }
    case 'DELETE /posts/:id': {
      const id = decodeURIComponent(b);
      if (S.local.has(id)) { S.local.delete(id); await postDelete(id); }
      if (S.catalogById.has(id)) { S.hidden.push(id); await save('hidden'); } // Katalogbeitrag nur ausblenden
      delete S.inter[id];
      saveInter();
      return { ok: true };
    }

    case 'GET /import/status': return importStatus();
    case 'POST /import/refresh': {
      // Katalog frisch vom Server holen (für „Ziehen zum Neuladen“); offline bleibt der alte erhalten
      const idx = await loadIndex(true);
      if (idx?.posts?.length) setIndex(idx);
      return { total: S.index?.posts?.length || 0, offline: !!idx?.offline };
    }
    case 'POST /import/run': runImport({ categoryIds: body?.categoryIds }); return { ...importStatus(), running: true };
    case 'POST /import/wikipedia': {
      const { title, lang } = parseWikiInput(body?.input || '', S.settings.wikipediaLang);
      if (!title) throw new HttpError(400, 'Bitte Artikeltitel oder Wikipedia-Link angeben');
      let r;
      try { r = await importArticle(title, lang, body?.categoryId || null); }
      catch (e) { throw new HttpError(502, `Wikipedia nicht erreichbar: ${e.message}`); }
      if (!r?.id) throw new HttpError(404, `Kein passender Wikipedia-Artikel „${title}“ gefunden`);
      if (r.created) addLog('wikipedia', title, 'imported', 'manuell');
      return { ...toClient(S.catalogById.get(r.id) || S.local.get(r.id)), alreadyExisted: !r.created };
    }
    case 'GET /import/log': return S.log;
    case 'PATCH /settings':
      if (typeof body.autoImport === 'boolean') S.settings.autoImport = body.autoImport;
      if (Number(body.importPerCategory) >= 1 && Number(body.importPerCategory) <= 20) S.settings.importPerCategory = Number(body.importPerCategory);
      await save('settings');
      return S.settings;

    case 'GET /backup': return exportBackup();
    case 'POST /backup': return importBackup(body);
    case 'POST /reset': await clearAll(); return { ok: true };
    default:
      throw new HttpError(404, `Unbekannter Pfad: ${method} ${u.pathname}`);
  }
}
