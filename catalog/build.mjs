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
import { configureWikipedia, fetchArticle, qualitySearch, categoryMembers, imageInfoBatch } from '../shared/wikipedia.js';
import { addWikidataFacts, addDescriptions } from '../shared/wikidata.js';
import { fetchApod, fetchNasaLibrary } from './sources/nasa.js';
import { fetchIdw } from './sources/idw.js';
import { fetchSchonGewusstMonth } from './sources/schongewusst.js';
import { TEMPLATES as QUIZ, fetchQuiz } from './sources/quiz.js';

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
if (!fetchNew && !changed && state.subtitles === 1 && state.factsV === 1 && !Object.keys(state.pendingImages || {}).length) {
  log(`Katalog hat bereits ${index.posts.length} Beiträge – übersprungen (--if-small).`);
  process.exit(0);
}

const SUMMARY_KEYS = ['id', 'type', 'answer', 'articleTitle', 'title', 'subtitle', 'teaser', 'imageUrl', 'imageCredit', 'category', 'sourceType', 'sourceName', 'quality', 'language', 'date', 'added'];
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


// ---------- Einzelne Fakten & Quizfragen ----------
// „Schon gewusst?“ = von Wikipedia-Autoren geschriebene Ein-Satz-Fakten der Hauptseite (CC BY-SA).
// Quizfragen = feste Fragevorlagen, gefüllt mit belegten Daten aus Wikidata (CC0). Keine KI.
const UA = `WISSEN-Katalog/0.2 (${contact}; Lern-App ohne kommerzielle Nutzung)`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchText(url) {
  for (let i = 0; i < 6; i++) {
    await sleep(1200);
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch { await sleep(3000 * (i + 1)); continue; }
    if (res.status === 404) return null;
    if (res.status === 429 || res.status >= 500) { await sleep(Math.min(60, 3 * 2 ** i) * 1000); continue; }
    return res.ok ? res.text() : null;
  }
  throw new Error('Wikipedia nicht erreichbar');
}
const newFacts = [];
const addFact = (f) => { if (addPost(f, f.category)) newFacts.push(f); };

// Monate: beim ersten Mal 24 zurück, danach jeweils aktueller + Vormonat und 6 ältere
{
  const now = new Date();
  const ym = (back) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; };
  state.sg ||= { back: 0 };
  const months = [ym(0), ym(1)];
  const older = state.sg.back < 2 ? 24 : 6;
  for (let i = 0; i < older && state.sg.back + 2 + i < 120; i++) months.push(ym(Math.max(state.sg.back, 0) + 2 + i));
  let got = 0, done = 0;
  for (const [y, m] of months) {
    if (!timeLeft()) break;
    try {
      const facts = await fetchSchonGewusstMonth(y, m, fetchText, DEFAULT_CATEGORIES);
      for (const f of facts || []) addFact(f), got++;
      done++;
    } catch (e) { log(`Schon gewusst ${y}/${m} fehlgeschlagen:`, e.message); break; }
  }
  if (done > 2) state.sg.back += done - 2;
  log(`Schon gewusst?: ${got} Fakten geprüft, ${newFacts.length} neu`);
}

// Quizfragen: einmal pro Woche alle Vorlagen neu abfragen (neue Einträge in Wikidata kommen dazu)
if (!state.quizLast || Date.now() - Date.parse(state.quizLast) > 6.5 * 864e5) {
  let n = 0, ok = 0;
  for (const t of QUIZ) {
    if (!timeLeft()) break;
    try {
      const cards = await fetchQuiz(t, { userAgent: UA, classify: (x) => classifyText(x, DEFAULT_CATEGORIES, 'allgemeinwissen') });
      for (const c of cards) { const before = newFacts.length; addFact(c); n += newFacts.length - before; }
      ok++;
      log(`  Quiz ${t.key}: ${cards.length}`);
    } catch (e) { log(`  Quiz ${t.key} fehlgeschlagen:`, e.message); }
    await sleep(1500);
  }
  if (ok >= QUIZ.length / 2) state.quizLast = new Date().toISOString();
  log(`Quizfragen: ${n} neu`);
}

// Bilder (Urheber + Lizenz von Commons) für Fakten – in Häppchen; was nicht fertig wird, kommt beim nächsten Lauf dran
state.pendingImages ||= {};
for (const f of newFacts) if (f.imageFile) state.pendingImages[f.id] = f.imageFile;
{
  const ids = Object.keys(state.pendingImages).filter((id) => byId.has(id));
  let got = 0;
  for (let i = 0; i < ids.length && timeLeft(); i += 50) {
    const chunk = ids.slice(i, i + 50);
    let info;
    try { info = await imageInfoBatch(chunk.map((id) => `Datei:${state.pendingImages[id]}`), 1080); } catch (e) { log('Bilder für Fakten fehlgeschlagen:', e.message); break; }
    for (const id of chunk) {
      const ii = info[`Datei:${state.pendingImages[id]}`];
      delete state.pendingImages[id];
      if (!ii) continue;
      const credit = { author: ii.author, license: ii.license, licenseUrl: ii.licenseUrl, sourceUrl: ii.sourceUrl };
      Object.assign(byId.get(id), { imageUrl: ii.url, imageCredit: credit });
      const nf = newFacts.find((f) => f.id === id);
      if (nf) Object.assign(nf, { imageUrl: ii.url, imageCredit: credit });
      else {
        const file = path.join(OUT, 'posts', `${id}.json`);
        const full = readJson(file, null);
        if (full) fs.writeFileSync(file, JSON.stringify({ ...full, imageUrl: ii.url, imageCredit: credit }));
      }
      got++;
    }
  }
  log(`  Bilder für Fakten: ${got} geladen, ${Object.keys(state.pendingImages).length} offen`);
}
state.factsV = 1;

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
