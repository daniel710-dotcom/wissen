import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR, getSettings, setSettings, tx } from './db.js';
import { runImport, importStatus, importWikipediaTitle, maybeAutoImport } from './importer.js';
import { parseWikiInput } from './sources/wikipedia.js';

export const api = express.Router();
api.use(express.json({ limit: '1mb' }));

// ---------- Hilfsfunktionen ----------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const isUrl = (u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1).trim())];
  }));
}
const COOKIE = 'Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000';

// ---------- Optionaler Passwortschutz (APP_PASSWORD) & Profile ----------
const PASSWORD = process.env.APP_PASSWORD || '';
const authToken = PASSWORD ? crypto.createHash('sha256').update('wissen:' + PASSWORD).digest('hex') : '';

api.use((req, res, next) => {
  const c = parseCookies(req);
  req.authed = !PASSWORD || c.wissen_auth === authToken;
  const uid = Number(c.wissen_uid);
  req.user = uid ? db.prepare('SELECT * FROM users WHERE id = ?').get(uid) || null : null;
  if (!req.authed && !['/me', '/auth'].includes(req.path)) return res.status(401).json({ error: 'Passwort erforderlich' });
  next();
});

const needUser = (req) => { if (!req.user) throw new HttpError(401, 'Bitte zuerst ein Profil wählen'); return req.user; };

api.get('/me', (req, res) => {
  res.json({ authRequired: !!PASSWORD, authed: req.authed, user: req.user && { id: req.user.id, name: req.user.name, theme: req.user.theme } });
});

api.post('/auth', (req, res) => {
  if (!PASSWORD || req.body?.password !== PASSWORD) return res.status(401).json({ error: 'Falsches Passwort' });
  res.setHeader('Set-Cookie', `wissen_auth=${authToken}; ${COOKIE}`);
  res.json({ ok: true });
});

api.get('/users', (req, res) => res.json(db.prepare('SELECT id, name FROM users ORDER BY name').all()));

api.post('/users', (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) throw new HttpError(400, 'Name fehlt');
  let u = db.prepare('SELECT * FROM users WHERE name = ?').get(name);
  if (!u) u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(db.prepare('INSERT INTO users (name) VALUES (?)').run(name).lastInsertRowid));
  res.setHeader('Set-Cookie', `wissen_uid=${u.id}; ${COOKIE}`);
  res.json({ id: u.id, name: u.name, theme: u.theme });
});

api.post('/users/:id/select', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!u) throw new HttpError(404, 'Profil nicht gefunden');
  res.setHeader('Set-Cookie', `wissen_uid=${u.id}; ${COOKIE}`);
  res.json({ id: u.id, name: u.name, theme: u.theme });
});

api.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'wissen_uid=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

api.patch('/me', (req, res) => {
  const u = needUser(req);
  if (['dark', 'light', 'system'].includes(req.body?.theme)) db.prepare('UPDATE users SET theme = ? WHERE id = ?').run(req.body.theme, u.id);
  res.json({ ok: true });
});

api.get('/me/interests', (req, res) => {
  const u = needUser(req);
  res.json(db.prepare('SELECT category_id FROM user_interests WHERE user_id = ?').all(u.id).map((r) => r.category_id));
});

api.put('/me/interests', (req, res) => {
  const u = needUser(req);
  const ids = (req.body?.categoryIds || []).map(Number).filter(Boolean);
  tx(() => {
    db.prepare('DELETE FROM user_interests WHERE user_id = ?').run(u.id);
    const ins = db.prepare('INSERT OR IGNORE INTO user_interests (user_id, category_id) VALUES (?, ?)');
    ids.forEach((id) => ins.run(u.id, id));
  });
  res.json(ids);
});

api.get('/me/stats', (req, res) => {
  const u = needUser(req);
  res.json(db.prepare(`SELECT COUNT(read_at) read, SUM(liked) liked, SUM(saved) saved, SUM(seen_count > 0) seen,
    (SELECT COUNT(*) FROM posts WHERE author_id = ?) own FROM interactions WHERE user_id = ?`).get(u.id, u.id));
});

// ---------- Kategorien ----------
const serializeCategory = (c) => ({
  id: c.id, slug: c.slug, name: c.name, icon: c.icon, color: c.color, sort: c.sort, active: !!c.active,
  wikiCategories: J(c.wiki_categories, []), seedTitles: J(c.seed_titles, []), postCount: c.post_count ?? undefined,
});

api.get('/categories', (req, res) => {
  const rows = db.prepare('SELECT c.*, (SELECT COUNT(*) FROM posts p WHERE p.category_id = c.id) post_count FROM categories c ORDER BY sort, name').all();
  res.json(rows.map(serializeCategory));
});

function categoryInput(b, existing = {}) {
  const name = String(b.name ?? existing.name ?? '').trim().slice(0, 40);
  if (!name) throw new HttpError(400, 'Name fehlt');
  const list = (v, d) => (Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean).slice(0, 50) : d);
  return {
    name,
    icon: String(b.icon ?? existing.icon ?? '✨').slice(0, 8),
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : existing.color || '#7c5cff',
    active: b.active === undefined ? existing.active ?? 1 : b.active ? 1 : 0,
    wiki: JSON.stringify(list(b.wikiCategories, J(existing.wiki_categories, []))),
    seeds: JSON.stringify(list(b.seedTitles, J(existing.seed_titles, []))),
  };
}

api.post('/categories', (req, res) => {
  needUser(req);
  const c = categoryInput(req.body || {});
  let slug = c.name.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'kategorie';
  while (db.prepare('SELECT 1 FROM categories WHERE slug = ?').get(slug)) slug += '-2';
  const sort = (db.prepare('SELECT MAX(sort) m FROM categories').get().m ?? 0) + 1;
  const id = Number(db.prepare('INSERT INTO categories (slug, name, icon, color, sort, active, wiki_categories, seed_titles) VALUES (?,?,?,?,?,?,?,?)')
    .run(slug, c.name, c.icon, c.color, sort, c.active, c.wiki, c.seeds).lastInsertRowid);
  res.status(201).json(serializeCategory(db.prepare('SELECT * FROM categories WHERE id = ?').get(id)));
});

api.patch('/categories/:id', (req, res) => {
  needUser(req);
  const ex = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(req.params.id));
  if (!ex) throw new HttpError(404, 'Kategorie nicht gefunden');
  const c = categoryInput(req.body || {}, ex);
  db.prepare('UPDATE categories SET name=?, icon=?, color=?, active=?, wiki_categories=?, seed_titles=? WHERE id=?')
    .run(c.name, c.icon, c.color, c.active, c.wiki, c.seeds, ex.id);
  res.json(serializeCategory(db.prepare('SELECT * FROM categories WHERE id = ?').get(ex.id)));
});

api.delete('/categories/:id', (req, res) => {
  needUser(req);
  db.prepare('DELETE FROM categories WHERE id = ?').run(Number(req.params.id)); // Beiträge bleiben, ohne Kategorie
  res.json({ ok: true });
});

// ---------- Beiträge ----------
const POST_SELECT = `
  SELECT p.*, c.slug c_slug, c.name c_name, c.icon c_icon, c.color c_color, u.name author_name,
    i.liked, i.saved, i.read_at, i.seen_count, i.saved_at,
    (SELECT COUNT(*) FROM interactions x WHERE x.post_id = p.id AND x.liked = 1) like_count
  FROM posts p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN users u ON u.id = p.author_id
  LEFT JOIN interactions i ON i.post_id = p.id AND i.user_id = $uid`;

function serializePost(p, user, full = false) {
  const out = {
    id: p.id, title: p.title, teaser: p.teaser,
    imageUrl: p.image_url, imageCredit: J(p.image_credit, null),
    category: p.category_id ? { id: p.category_id, slug: p.c_slug, name: p.c_name, icon: p.c_icon, color: p.c_color } : null,
    sourceType: p.source_type, sourceName: p.source_name, sourceUrl: p.source_url,
    license: p.license, licenseUrl: p.license_url, language: p.language,
    author: p.author_id ? { id: p.author_id, name: p.author_name } : null,
    createdAt: p.created_at, updatedAt: p.updated_at,
    liked: !!p.liked, saved: !!p.saved, read: !!p.read_at, seen: (p.seen_count || 0) > 0, likeCount: p.like_count || 0,
    canEdit: p.source_type === 'own' && !!user && (p.author_id === user.id || !p.author_id),
  };
  if (full) {
    out.body = p.body;
    out.facts = J(p.facts, []);
    out.gallery = J(p.gallery, []);
    out.sources = db.prepare('SELECT label, url FROM post_sources WHERE post_id = ? ORDER BY sort').all(p.id);
  }
  return out;
}

const getPost = (id, user) => db.prepare(POST_SELECT + ' WHERE p.id = $id').get({ uid: user?.id ?? 0, id });

// Feed: personalisiert sortiert. Der Client schickt die IDs, die er in dieser Sitzung schon hat.
api.post('/feed', (req, res) => {
  const user = req.user;
  const uid = user?.id ?? 0;
  const exclude = new Set((req.body?.exclude || []).map(Number));
  const limit = Math.min(Number(req.body?.limit) || 8, 30);
  const catSlug = req.body?.category || null;

  const rows = db.prepare(POST_SELECT + (catSlug ? ' WHERE c.slug = $slug' : ' WHERE (c.active = 1 OR c.id IS NULL)'))
    .all(catSlug ? { uid, slug: catSlug } : { uid });

  const interests = new Set(db.prepare('SELECT category_id FROM user_interests WHERE user_id = ?').all(uid).map((r) => r.category_id));
  const likesByCat = Object.fromEntries(db.prepare(`SELECT p.category_id cid, COUNT(*) n FROM interactions i JOIN posts p ON p.id = i.post_id
    WHERE i.user_id = ? AND (i.liked = 1 OR i.saved = 1) GROUP BY p.category_id`).all(uid).map((r) => [r.cid, r.n]));
  const now = Date.now();

  const scored = rows.filter((p) => !exclude.has(p.id)).map((p) => {
    let s = Math.random() * 1.6;                                      // Abwechslung
    if (interests.size && interests.has(p.category_id)) s += 2.5;      // gewählte Interessen
    s += Math.min(likesByCat[p.category_id] || 0, 6) * 0.35;           // gelernte Vorlieben
    if (p.source_type === 'own' && now - Date.parse(p.created_at + 'Z') < 3 * 864e5) s += 3; // neue eigene Beiträge
    if (p.read_at) s -= 8;                                             // schon gelesen -> weit nach hinten
    else if (p.seen_count) s -= 2 + Math.min(p.seen_count, 4);         // schon gesehen
    return { p, s };
  }).sort((a, b) => b.s - a.s);

  // Nicht mehr als 2 Beiträge derselben Kategorie hintereinander
  const picked = [];
  const pool = scored.slice(0, limit * 4);
  while (picked.length < limit && pool.length) {
    const last2 = picked.slice(-2).map((x) => x.p.category_id);
    let idx = pool.findIndex((x) => !(last2.length === 2 && last2.every((c) => c === x.p.category_id)));
    if (idx < 0) idx = 0;
    picked.push(pool.splice(idx, 1)[0]);
  }

  const unreadLeft = scored.filter((x) => !x.p.read_at && !x.p.seen_count).length;
  if (unreadLeft < 15) maybeAutoImport('wenig neue Beiträge');
  res.json({ posts: picked.map((x) => serializePost(x.p, user)), unreadLeft, total: rows.length });
});

api.get('/posts', (req, res) => {
  const user = req.user;
  const where = [];
  const params = { uid: user?.id ?? 0 };
  if (req.query.mine) { needUser(req); where.push("p.source_type = 'own' AND p.author_id = $uid"); }
  if (req.query.saved) { needUser(req); where.push('i.saved = 1'); }
  if (req.query.liked) { needUser(req); where.push('i.liked = 1'); }
  if (req.query.category) { where.push('c.slug = $slug'); params.slug = String(req.query.category); }
  if (req.query.q) { where.push('(p.title LIKE $q OR p.teaser LIKE $q)'); params.q = `%${String(req.query.q).slice(0, 80)}%`; }
  const order = req.query.saved ? 'i.saved_at DESC' : 'p.created_at DESC';
  const limit = Math.min(Number(req.query.limit) || 60, 200);
  const offset = Number(req.query.offset) || 0;
  const rows = db.prepare(`${POST_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).all(params);
  res.json(rows.map((p) => serializePost(p, user)));
});

api.get('/posts/:id', (req, res) => {
  const p = getPost(Number(req.params.id), req.user);
  if (!p) throw new HttpError(404, 'Beitrag nicht gefunden');
  const post = serializePost(p, req.user, true);
  // Verwandte Beiträge: gleiche Kategorie, Ähnlichkeit über gemeinsame Wörter im Titel/Teaser
  const words = new Set((p.title + ' ' + p.teaser).toLowerCase().match(/[a-zäöüß]{5,}/g) || []);
  const others = db.prepare(POST_SELECT + ' WHERE p.id != $id AND (p.category_id = $cid OR $cid IS NULL) LIMIT 300')
    .all({ uid: req.user?.id ?? 0, id: p.id, cid: p.category_id });
  post.related = others.map((o) => {
    const ow = (o.title + ' ' + o.teaser).toLowerCase().match(/[a-zäöüß]{5,}/g) || [];
    return { o, s: ow.filter((w) => words.has(w)).length + (o.read_at ? -2 : 0) + Math.random() };
  }).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => serializePost(x.o, req.user));
  res.json(post);
});

api.post('/posts/:id/interact', (req, res) => {
  const u = needUser(req);
  const id = Number(req.params.id);
  if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(id)) throw new HttpError(404, 'Beitrag nicht gefunden');
  const b = req.body || {};
  db.prepare('INSERT OR IGNORE INTO interactions (user_id, post_id) VALUES (?, ?)').run(u.id, id);
  if (typeof b.liked === 'boolean') db.prepare('UPDATE interactions SET liked = ? WHERE user_id = ? AND post_id = ?').run(b.liked ? 1 : 0, u.id, id);
  if (typeof b.saved === 'boolean') db.prepare("UPDATE interactions SET saved = ?, saved_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE user_id = ? AND post_id = ?").run(b.saved ? 1 : 0, b.saved ? 1 : 0, u.id, id);
  if (b.seen) db.prepare("UPDATE interactions SET seen_count = seen_count + 1, seen_at = datetime('now') WHERE user_id = ? AND post_id = ?").run(u.id, id);
  if (typeof b.read === 'boolean') db.prepare(`UPDATE interactions SET read_at = ${b.read ? "COALESCE(read_at, datetime('now'))" : 'NULL'} WHERE user_id = ? AND post_id = ?`).run(u.id, id);
  res.json(serializePost(getPost(id, u), u));
});

// ---------- Eigene Beiträge erstellen / bearbeiten / löschen ----------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(file.mimetype.startsWith('image/') ? null : new HttpError(400, 'Nur Bilddateien erlaubt'), true),
});

async function storeImage(file) {
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.webp`;
  await sharp(file.buffer).rotate().resize({ width: 1440, height: 2160, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 }).toFile(path.join(UPLOAD_DIR, name));
  return `/uploads/${name}`;
}

function removeImage(url) {
  if (url?.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true }, () => {});
}

function postInput(b) {
  const title = String(b.title || '').trim();
  const teaser = String(b.teaser || '').trim();
  if (!title) throw new HttpError(400, 'Überschrift fehlt');
  if (title.length > 160) throw new HttpError(400, 'Überschrift ist zu lang (max. 160 Zeichen)');
  if (!teaser) throw new HttpError(400, 'Kurztext für den Feed fehlt');
  if (teaser.length > 500) throw new HttpError(400, 'Kurztext ist zu lang (max. 500 Zeichen)');
  const sources = J(b.sources, []).map((s) => ({ label: String(s.label || '').trim().slice(0, 200), url: String(s.url || '').trim() }))
    .filter((s) => s.label || s.url);
  for (const s of sources) if (s.url && !isUrl(s.url)) throw new HttpError(400, `Ungültiger Link: ${s.url}`);
  const facts = J(b.facts, []).map((f) => String(f).trim()).filter(Boolean).slice(0, 12);
  const categoryId = Number(b.categoryId) || null;
  if (categoryId && !db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) throw new HttpError(400, 'Kategorie existiert nicht');
  return { title, teaser, body: String(b.body || '').slice(0, 100000), facts, sources, categoryId };
}

function saveSources(postId, sources) {
  db.prepare('DELETE FROM post_sources WHERE post_id = ?').run(postId);
  const ins = db.prepare('INSERT INTO post_sources (post_id, label, url, sort) VALUES (?,?,?,?)');
  sources.forEach((s, i) => ins.run(postId, s.label || s.url, s.url || null, i));
}

api.post('/posts', upload.single('image'), wrap(async (req, res) => {
  const u = needUser(req);
  const d = postInput(req.body);
  const imageUrl = req.file ? await storeImage(req.file) : null;
  const id = tx(() => {
    const id = Number(db.prepare(`INSERT INTO posts (title, teaser, body, facts, image_url, category_id, source_type, source_name, author_id)
      VALUES (?,?,?,?,?,?,'own',?,?)`).run(d.title, d.teaser, d.body, JSON.stringify(d.facts), imageUrl, d.categoryId, `Beitrag von ${u.name}`, u.id).lastInsertRowid);
    saveSources(id, d.sources);
    return id;
  });
  res.status(201).json(serializePost(getPost(id, u), u, true));
}));

function ownPostOr403(req) {
  const u = needUser(req);
  const p = db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(req.params.id));
  if (!p) throw new HttpError(404, 'Beitrag nicht gefunden');
  return { u, p };
}

api.put('/posts/:id', upload.single('image'), wrap(async (req, res) => {
  const { u, p } = ownPostOr403(req);
  if (p.source_type !== 'own' || (p.author_id && p.author_id !== u.id)) throw new HttpError(403, 'Nur eigene Beiträge können bearbeitet werden');
  const d = postInput(req.body);
  let imageUrl = p.image_url;
  if (req.file) { imageUrl = await storeImage(req.file); removeImage(p.image_url); }
  else if (req.body.removeImage === '1') { removeImage(p.image_url); imageUrl = null; }
  tx(() => {
    db.prepare("UPDATE posts SET title=?, teaser=?, body=?, facts=?, image_url=?, category_id=?, updated_at=datetime('now') WHERE id=?")
      .run(d.title, d.teaser, d.body, JSON.stringify(d.facts), imageUrl, d.categoryId, p.id);
    saveSources(p.id, d.sources);
  });
  res.json(serializePost(getPost(p.id, u), u, true));
}));

api.delete('/posts/:id', (req, res) => {
  const { u, p } = ownPostOr403(req);
  if (p.source_type === 'own') {
    if (p.author_id && p.author_id !== u.id) throw new HttpError(403, 'Nur eigene Beiträge können gelöscht werden');
    removeImage(p.image_url);
  } else {
    // Importierte Beiträge: entfernen und merken, damit sie nicht automatisch wiederkommen
    db.prepare("INSERT INTO import_log (source, item_key, status, message) VALUES (?, ?, 'removed', ?)").run(p.source_type, p.source_key, `von ${u.name} entfernt`);
    db.prepare("INSERT INTO import_log (source, item_key, status, message) VALUES (?, ?, 'removed', ?)").run(p.source_type, p.title, `von ${u.name} entfernt`);
  }
  db.prepare('DELETE FROM posts WHERE id = ?').run(p.id);
  res.json({ ok: true });
});

// ---------- Wissensquellen / Import ----------
api.get('/import/status', (req, res) => res.json({ ...importStatus(), settings: getSettings() }));

api.post('/import/run', (req, res) => {
  needUser(req);
  runImport({ perCategory: Math.min(Number(req.body?.perCategory) || 0, 10) || undefined, categoryIds: req.body?.categoryIds })
    .catch((e) => console.error('[import]', e));
  res.json(importStatus());
});

api.post('/import/wikipedia', wrap(async (req, res) => {
  const u = needUser(req);
  const { title, lang } = parseWikiInput(req.body?.input || '', getSettings().wikipediaLang);
  if (!title) throw new HttpError(400, 'Bitte Artikeltitel oder Wikipedia-Link angeben');
  const r = await importWikipediaTitle(title, lang, Number(req.body?.categoryId) || null);
  if (!r) throw new HttpError(404, `Kein passender Wikipedia-Artikel „${title}“ gefunden`);
  res.json({ ...serializePost(getPost(r.id, u), u), alreadyExisted: !r.created });
}));

api.get('/import/log', (req, res) => {
  res.json(db.prepare('SELECT source, item_key, status, message, post_id, created_at FROM import_log ORDER BY id DESC LIMIT 100').all());
});

api.patch('/settings', (req, res) => {
  needUser(req);
  const b = req.body || {};
  const patch = {};
  if (typeof b.autoImport === 'boolean') patch.autoImport = b.autoImport;
  if (typeof b.nasaEnabled === 'boolean') patch.nasaEnabled = b.nasaEnabled;
  if (typeof b.nasaApiKey === 'string' && b.nasaApiKey.trim()) patch.nasaApiKey = b.nasaApiKey.trim();
  if (/^[a-z]{2,3}$/.test(b.wikipediaLang || '')) patch.wikipediaLang = b.wikipediaLang;
  if (Number(b.importPerCategory) >= 1 && Number(b.importPerCategory) <= 10) patch.importPerCategory = Number(b.importPerCategory);
  res.json(setSettings(patch));
});

// ---------- Fehlerbehandlung ----------
api.use((req, res) => res.status(404).json({ error: 'Unbekannter API-Pfad' }));
// eslint-disable-next-line no-unused-vars
api.use((err, req, res, next) => {
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status === 413 ? 'Bild ist zu groß (max. 20 MB)' : err.message || 'Serverfehler' });
});
