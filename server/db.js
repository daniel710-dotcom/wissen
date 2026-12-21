// Datenbank-Schicht: SQLite (eingebaut in Node.js >= 22, kein externer Dienst nötig)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CATEGORIES } from './categories-seed.js';

export const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'wissen.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// Versionierte Migrationen: neue Schritte unten anhängen, nie alte ändern.
const migrations = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    theme TEXT NOT NULL DEFAULT 'dark',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE categories (
    id INTEGER PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '✨',
    color TEXT NOT NULL DEFAULT '#7c5cff',
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    wiki_categories TEXT NOT NULL DEFAULT '[]',  -- JSON: Wikipedia-Kategorien für den Auto-Import
    seed_titles TEXT NOT NULL DEFAULT '[]'       -- JSON: konkrete Wikipedia-Artikel für den Auto-Import
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    teaser TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',          -- Markdown-light (## Überschrift, Absätze, Listen, **fett**, [Link](url))
    facts TEXT NOT NULL DEFAULT '[]',       -- JSON: Liste kurzer Fakten
    image_url TEXT,
    image_credit TEXT,                      -- JSON: {author, license, licenseUrl, sourceUrl}
    gallery TEXT NOT NULL DEFAULT '[]',     -- JSON: [{url, caption, author, license, licenseUrl, sourceUrl}]
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL DEFAULT 'own',  -- own | wikipedia | nasa-apod
    source_key TEXT UNIQUE,                   -- z.B. wikipedia:de:12345 (verhindert Doppel-Importe)
    source_name TEXT,
    source_url TEXT,
    license TEXT,
    license_url TEXT,
    language TEXT NOT NULL DEFAULT 'de',
    author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX posts_category ON posts(category_id);
  CREATE INDEX posts_author ON posts(author_id);
  CREATE TABLE post_sources (
    id INTEGER PRIMARY KEY,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    url TEXT,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX post_sources_post ON post_sources(post_id);
  CREATE TABLE interactions (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    liked INTEGER NOT NULL DEFAULT 0,
    saved INTEGER NOT NULL DEFAULT 0,
    seen_count INTEGER NOT NULL DEFAULT 0,
    seen_at TEXT,
    read_at TEXT,
    saved_at TEXT,
    PRIMARY KEY (user_id, post_id)
  );
  CREATE TABLE user_interests (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, category_id)
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE import_log (
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL,
    item_key TEXT NOT NULL,           -- z.B. Artikeltitel
    status TEXT NOT NULL,             -- imported | skipped | failed | removed
    message TEXT,
    post_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX import_log_key ON import_log(source, item_key);
  `,
];

const version = db.prepare('PRAGMA user_version').get().user_version;
for (let v = version; v < migrations.length; v++) {
  db.exec('BEGIN');
  try {
    db.exec(migrations[v]);
    db.exec(`PRAGMA user_version = ${v + 1}`);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Standard-Kategorien beim ersten Start anlegen
if (db.prepare('SELECT COUNT(*) n FROM categories').get().n === 0) {
  const ins = db.prepare(
    'INSERT INTO categories (slug, name, icon, color, sort, wiki_categories, seed_titles) VALUES (?,?,?,?,?,?,?)'
  );
  DEFAULT_CATEGORIES.forEach((c, i) =>
    ins.run(c.slug, c.name, c.icon, c.color, i, JSON.stringify(c.wiki), JSON.stringify(c.seeds))
  );
}

const DEFAULT_SETTINGS = {
  autoImport: true,         // Automatisch neue Beiträge aus Quellen holen
  wikipediaLang: 'de',
  nasaEnabled: false,       // NASA APOD (englische Texte) – optional
  nasaApiKey: 'DEMO_KEY',
  importPerCategory: 3,
};

export function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = JSON.parse(r.value);
  return s;
}

export function setSettings(patch) {
  const up = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULT_SETTINGS) up.run(k, JSON.stringify(v));
  }
  return getSettings();
}

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
