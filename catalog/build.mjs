#!/usr/bin/env node
// Katalog-Builder: sammelt Wissensbeiträge aus echten Quellen und schreibt sie als statische
// JSON-Dateien, die die App lädt. Läuft täglich als GitHub Action, kann aber auch lokal laufen:
//   npm run catalog            (CATALOG_INITIAL=3 npm run catalog für einen schnellen Test)
//
// Ausgabe (CATALOG_DIR, Standard client/public/catalog):
//   index.json           Übersicht aller Beiträge (für Feed, Suche, Kategorien)
//   posts/<id>.json      Volltext, Galerie, Fakten, Quellen eines Beitrags
//   _state.json          Fortschritt (bereits geprüfte Artikel, Such-Positionen)
//
// Umgebungsvariablen: CATALOG_INITIAL (Beiträge je Kategorie beim ersten Lauf, Standard 25),
// CATALOG_PER_RUN (je Kategorie bei Folgeläufen, Standard 5), CATALOG_MAX_MINUTES (Zeitbudget, 45),
// NASA_API_KEY (kostenlos auf api.nasa.gov; sonst DEMO_KEY), WIKI_CONTACT (Kontakt für Wikimedia).
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CATEGORIES, fitsCategory, relevance, classifyText } from '../shared/categories.js';
import { configureWikipedia, fetchArticle, qualitySearch, categoryMembers } from '../shared/wikipedia.js';
import { addWikidataFacts, addDescriptions } from '../shared/wikidata.js';
import { fetchApod, fetchNasaLibrary } from './sources/nasa.js';
import { fetchIdw } from './sources/idw.js';

const OUT = path.resolve(process.env.CATALOG_DIR || 'client/public/catalog');
const INITIAL = Number(process.env.CATALOG_INITIAL) || 25;
const PER_RUN = Number(process.env.CATALOG_PER_RUN) || 5;
const DEADLINE = Date.now() + (Number(process.env.CATALOG_MAX_MINUTES) || 45) * 60_000;
const NASA_KEY = process.env.NASA_API_KEY || 'DEMO_KEY';
const IDW_MAX_AGE_DAYS = 60;
const NASA_QUERIES = ['nebula', 'galaxy', 'mars rover', 'jupiter', 'saturn rings', 'earth from space', 'international space station', 'hubble', 'solar flare', 'moon apollo', 'supernova', 'comet', 'aurora', 'webb telescope'];

const contact = process.env.WIKI_CONTACT || (process.env.GITHUB_REPOSITORY ? `https://github.com/${process.env.GITHUB_REPOSITORY}` : 'privates Lernprojekt');
configureWikipedia({ userAgent: `WISSEN-Katalog/0.2 (${contact}; Lern-App ohne kommerzielle Nutzung)`, log: (m) => console.log(m) });

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const timeLeft = () => Date.now() < DEADLINE;
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

fs.mkdirSync(path.join(OUT, 'posts'), { recursive: true });
const index = readJson(path.join(OUT, 'index.json'), { posts: [] });
const state = readJson(path.join(OUT, '_state.json'), { tried: {}, search: {}, nasaQuery: 0 });
const byId = new Map(index.posts.map((p) => [p.id, p]));
const firstRun = index.posts.length === 0;

// Einmalige Aufräumrunde: Wikipedia-Artikel, die nicht zu ihrer Kategorie passen (frühere Läufe hatten
// noch keinen Themenfilter für Suchtreffer), in die passende Kategorie verschieben – oder nach Allgemeinwissen.
let changed = 0;
const recat = (id, p, target, why) => {
  if (target === p.category) return;
  const from = p.category;
  p.category = target;
  const file = path.join(OUT, 'posts', `${id}.json`);
  const full = readJson(file, null);
  if (full) { full.category = target; fs.writeFileSync(file, JSON.stringify(full)); }
  changed++;
  log(`  ~ ${p.title}: ${from} → ${target} (${why})`);
};
const bestFor = (text, not) => {
  const best = DEFAULT_CATEGORIES.find((c) => c.slug === classifyText(text, DEFAULT_CATEGORIES.filter((x) => x.slug !== not)));
  return best && relevance(text, best) >= 3 ? best.slug : 'allgemeinwissen';
};
const cleanup = state.cleanup === undefined ? (state.cleanup1 ? 1 : 0) : state.cleanup;
for (const [id, p] of byId) {
  const cat = DEFAULT_CATEGORIES.find((c) => c.slug === p.category);
  if (p.sourceType !== 'wikipedia' || !cat || cat.seeds.includes(p.title)) continue;
  const text = `${p.title} ${p.teaser}`;
  if (cleanup < 1 && relevance(text, cat) === 0) recat(id, p, bestFor(text, cat.slug), 'Aufräumen 1');
  // Runde 2: Kuriose Fakten und Psychologie mit dem strengeren Themenfilter nachprüfen
  else if (cleanup < 2 && ['kurios', 'psychologie'].includes(cat.slug) && !fitsCategory(text, cat, DEFAULT_CATEGORIES)) recat(id, p, bestFor(text, cat.slug), 'Aufräumen 2');
}
state.cleanup = 2;
delete state.cleanup1;

// Bei Pushes (--if-small) mit schon gefülltem Katalog nur Wartung (Aufräumen, Nachtragen), keine neuen Beiträge
const fetchNew = !(process.argv.includes('--if-small') && byId.size >= 100);
if (!fetchNew && !changed && state.subtitles === 1) {
  log(`Katalog hat bereits ${index.posts.length} Beiträge – übersprungen (--if-small).`);
  process.exit(0);
}

const SUMMARY_KEYS = ['id', 'title', 'subtitle', 'teaser', 'imageUrl', 'imageCredit', 'category', 'sourceType', 'sourceName', 'quality', 'language', 'date', 'added'];
const added = [];
function addPost(p, category) {
  if (byId.has(p.id)) return false;
  p.category = p.category || category;
  p.added = new Date().toISOString().slice(0, 10);
  p.date = p.date || p.added;
  byId.set(p.id, Object.fromEntries(SUMMARY_KEYS.map((k) => [k, p[k] ?? null])));
  added.push(p);
  return true;
}

// ---------- Wikipedia (+ Wikidata) ----------
async function* candidates(cat) {
  for (const t of cat.seeds) yield { title: t, seed: true };
  const s = (state.search[cat.slug] ||= { term: 0, offset: 0, exhausted: [] });
  for (let guard = 0; guard < cat.search.length * 6 && timeLeft(); guard++) {
    const term = cat.search[s.term % cat.search.length];
    if (s.exhausted.length >= cat.search.length) break;
    if (s.exhausted.includes(term)) { s.term++; s.offset = 0; continue; }
    let res;
    try { res = await qualitySearch(term, 'de', s.offset, 50); } catch (e) { log('Suche fehlgeschlagen:', e.message); break; }
    s.offset += 50;
    if (!res.titles.length || s.offset >= res.total) { s.exhausted.push(term); s.term++; s.offset = 0; }
    for (const t of res.titles) yield { title: t, seed: false, search: true };
  }
  for (const wc of cat.wiki) {
    if (!timeLeft()) return;
    try { for (const t of await categoryMembers(wc, 'de')) yield { title: t, seed: false }; } catch (e) { log('Kategorie fehlgeschlagen:', e.message); }
  }
}

async function wikipediaFor(cat, want) {
  let n = 0;
  for await (const { title, seed, search } of candidates(cat)) {
    if (n >= want || !timeLeft()) break;
    if (state.tried[title]) continue;
    try {
      const a = await fetchArticle(title, 'de');
      if (!a) { state.tried[title] = 'fehlt'; continue; }
      if (byId.has(a.id)) { state.tried[title] = 'doppelt'; continue; }
      if (a.teaser.length < 120) { state.tried[title] = 'zu kurz'; continue; }
      if (!a.imageUrl && !seed) { state.tried[title] = 'kein Bild'; continue; }
      if (search && !fitsCategory(`${a.title} ${a.teaser}`, cat, DEFAULT_CATEGORIES)) { state.tried[title] = 'passt nicht'; continue; }
      addPost(a, cat.slug);
      state.tried[title] = 'ok';
      n++;
      log(`  + ${cat.name}: ${a.title}${a.quality ? ` [${a.quality}]` : ''}`);
    } catch (e) {
      log(`  ! ${title}: ${e.message}`); // nicht als "versucht" merken -> nächstes Mal erneut
    }
  }
  return n;
}

// ---------- Ablauf ----------
log(`Katalog: ${index.posts.length} Beiträge vorhanden, ${firstRun ? 'erster Lauf' : 'Aktualisierung'}.`);

for (const cat of fetchNew ? DEFAULT_CATEGORIES : []) {
  if (!timeLeft()) { log('Zeitbudget erreicht.'); break; }
  const have = [...byId.values()].filter((p) => p.category === cat.slug && p.sourceType === 'wikipedia').length;
  const want = Math.max(firstRun ? INITIAL : PER_RUN, have < INITIAL ? INITIAL - have : PER_RUN);
  log(`${cat.name}: ${have} vorhanden, hole bis zu ${want}`);
  await wikipediaFor(cat, want);
}

const newWiki = added.filter((a) => a.sourceType === 'wikipedia' && a.wikidataId);
if (newWiki.length) {
  log(`Wikidata-Fakten für ${newWiki.length} Artikel …`);
  try { await addWikidataFacts(newWiki); } catch (e) { log('Wikidata fehlgeschlagen:', e.message); }
  log(`  ${newWiki.filter((a) => a.facts.length).length} Artikel mit belegten Fakten`);
  try { await addDescriptions(newWiki); } catch (e) { log('Wikidata-Beschreibungen fehlgeschlagen:', e.message); }
  for (const a of newWiki) byId.get(a.id).subtitle = a.subtitle ?? null;
}

// Kurzbeschreibungen für ältere Beiträge einmalig nachtragen
if (state.subtitles !== 1) {
  const old = [];
  for (const [id, p] of byId) {
    if (p.sourceType !== 'wikipedia' || p.subtitle !== undefined) continue;
    const full = readJson(path.join(OUT, 'posts', `${id}.json`), null);
    if (full?.wikidataId) old.push(full); else p.subtitle = null;
  }
  try {
    await addDescriptions(old);
    for (const f of old) {
      byId.get(f.id).subtitle = f.subtitle ?? null;
      fs.writeFileSync(path.join(OUT, 'posts', `${f.id}.json`), JSON.stringify(f));
    }
    state.subtitles = 1;
    log(`Kurzbeschreibungen nachgetragen: ${old.filter((f) => f.subtitle).length} von ${old.length}`);
  } catch (e) { log('Kurzbeschreibungen fehlgeschlagen:', e.message); }
}

// NASA APOD: seit dem letzten Lauf (beim ersten Lauf die letzten 40 Tage)
if (fetchNew) try {
  const today = new Date().toISOString().slice(0, 10);
  const start = state.apodLast ? new Date(Date.parse(state.apodLast) + 864e5).toISOString().slice(0, 10) : new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
  if (start <= today) {
    const items = await fetchApod({ apiKey: NASA_KEY, start, end: today });
    const n = items.filter((p) => addPost(p, 'weltraum')).length;
    state.apodLast = today;
    log(`NASA APOD: ${n} neu`);
  }
} catch (e) { log('NASA APOD fehlgeschlagen:', e.message); }

// NASA Bildarchiv: jedes Mal ein anderes Thema
if (fetchNew) try {
  const q = NASA_QUERIES[state.nasaQuery++ % NASA_QUERIES.length];
  const items = await fetchNasaLibrary(q);
  let n = 0;
  for (const p of items) if (n < (firstRun ? 8 : 3) && addPost(p, 'weltraum')) n++;
  log(`NASA Bildarchiv („${q}“): ${n} neu`);
} catch (e) { log('NASA Bildarchiv fehlgeschlagen:', e.message); }

// idw-Pressemitteilungen: neue dazu, alte (> 60 Tage) entfernen – Forschungsnews veralten
if (fetchNew) try {
  const items = await fetchIdw({ max: 12 });
  log(`idw: ${items.filter((p) => addPost(p, p.category)).length} neu`);
} catch (e) { log('idw fehlgeschlagen:', e.message); }
const cutoff = new Date(Date.now() - IDW_MAX_AGE_DAYS * 864e5).toISOString().slice(0, 10);
for (const [id, p] of byId) {
  if (p.sourceType === 'idw' && p.date < cutoff) { byId.delete(id); fs.rmSync(path.join(OUT, 'posts', `${id}.json`), { force: true }); }
}

// ---------- Schreiben ----------
for (const p of added) fs.writeFileSync(path.join(OUT, 'posts', `${p.id}.json`), JSON.stringify(p));
const posts = [...byId.values()].sort((a, b) => (b.added || '').localeCompare(a.added || '') || (b.date || '').localeCompare(a.date || ''));
const counts = posts.reduce((m, p) => ((m[p.sourceType] = (m[p.sourceType] || 0) + 1), m), {});
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), counts, posts }));
fs.writeFileSync(path.join(OUT, '_state.json'), JSON.stringify(state));
log(`Fertig: ${added.length} neue Beiträge, insgesamt ${posts.length}.`, counts);
