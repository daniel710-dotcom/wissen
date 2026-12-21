// Wikipedia-Quelle – läuft im Browser (App) und in Node (Katalog-Builder).
// Holt Originaltexte (CC BY-SA 4.0) und frei lizenzierte Bilder (Wikimedia Commons) über die
// offiziellen, kostenlosen Wikimedia-APIs. Es wird nichts umgeschrieben oder generiert:
// Teaser = Original-Einleitung, Detailtext = Original-Abschnitte (gekürzt, als Auszug gekennzeichnet).

const IS_BROWSER = typeof window !== 'undefined';
const opts = {
  userAgent: 'WISSEN-Lernapp/0.2 (privates Lernprojekt; https://www.mediawiki.org/wiki/API:Etiquette)',
  minGap: IS_BROWSER ? 250 : 900, // Abstand zwischen Anfragen in ms
  log: () => {},
};
export function configureWikipedia(o) { Object.assign(opts, o); }

const SKIP_SECTIONS = /^(literatur|weblinks|einzelnachweise|anmerkungen|siehe auch|quellen|belege|fußnoten|filmografie|diskografie|dokumentationen?|weitere literatur|rezeption in der populärkultur|werke|schriften|veröffentlichungen|auszeichnungen)$/i;
const MAX_BODY_CHARS = 14000;
export const QUALITY_CATS = { 'Kategorie:Wikipedia:Exzellent': 'exzellent', 'Kategorie:Wikipedia:Lesenswert': 'lesenswert' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

// Höflicher Abruf: Anfragen mit Abstand, bei 429/5xx mit wachsender Wartezeit erneut versuchen
async function getJson(url, attempt = 0) {
  const wait = lastCall + opts.minGap - Date.now();
  lastCall = Math.max(Date.now(), lastCall + opts.minGap);
  if (wait > 0) await sleep(wait);
  if (IS_BROWSER && url.includes('/w/api.php') && !url.includes('origin=*')) url += '&origin=*'; // CORS für Browser
  const headers = IS_BROWSER ? { 'Api-User-Agent': opts.userAgent } : { 'User-Agent': opts.userAgent, 'Api-User-Agent': opts.userAgent };
  let res;
  try {
    res = await fetch(url, { headers });
  } catch (e) {
    if (attempt < 3) { await sleep(2000 * (attempt + 1)); return getJson(url, attempt + 1); }
    throw new Error(`Netzwerkfehler: ${e.message}`);
  }
  if (res.status === 404) return null;
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const retry = Math.max(Number(res.headers.get('retry-after')) || 0, 2 ** attempt * 3); // 3, 6, 12, 24 … s
    opts.log(`[wikipedia] HTTP ${res.status} – warte ${Math.min(retry, 60)} s`);
    await sleep(Math.min(retry, 60) * 1000);
    return getJson(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  return res.json();
}
export { getJson as wikiGetJson };

const api = (lang) => `https://${lang}.wikipedia.org/w/api.php`;
const rest = (lang) => `https://${lang}.wikipedia.org/api/rest_v1`;
const enc = (t) => encodeURIComponent(t.replace(/ /g, '_'));

export const stripHtml = (s = '') =>
  s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

// Wandelt den Plaintext-Export ("== Abschnitt ==") in Markdown-light um.
export function extractToMarkdown(extract) {
  const out = [];
  let skipLevel = 0;
  let truncated = false;
  let len = 0;
  for (const raw of extract.split('\n')) {
    const line = raw.trim();
    const h = line.match(/^(={2,6})\s*(.+?)\s*\1$/);
    if (h) {
      const level = h[1].length;
      if (skipLevel && level > skipLevel) continue;
      skipLevel = 0;
      if (SKIP_SECTIONS.test(h[2])) { skipLevel = level; continue; }
      if (len > MAX_BODY_CHARS) { truncated = true; break; }
      out.push(`${level === 2 ? '##' : '###'} ${h[2]}`);
      continue;
    }
    if (skipLevel || !line) continue;
    out.push(line);
    len += line.length;
  }
  // Überschriften ohne Text darunter entfernen
  const depth = (l) => l.split(' ')[0].length;
  const cleaned = out.filter((l, i) => !(l.startsWith('#') && (i === out.length - 1 || (out[i + 1].startsWith('#') && depth(out[i + 1]) <= depth(l)))));
  return { markdown: cleaned.join('\n\n'), truncated };
}

/** Teilt die Einleitung: erste(r) Absatz/Absätze als Teaser (an Satzgrenze, unverändert), Rest bleibt im Text. */
export function splitIntro(extract) {
  // Export-Artefakte entfernen (leere Klammern von Audio-/Bild-Links, doppelte Leerzeichen)
  extract = extract.replace(/\s*\(\s*[;,]?\s*\)/g, '').replace(/[ \u00a0]{2,}/g, ' ');
  const firstHeading = extract.search(/\n={2,6}[^=\n]+={2,6}/);
  const intro = (firstHeading < 0 ? extract : extract.slice(0, firstHeading)).trim();
  const rest = firstHeading < 0 ? '' : extract.slice(firstHeading);
  const paras = intro.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  let teaser = paras.shift() || '';
  if (teaser.length < 160 && paras.length) teaser += ' ' + paras.shift();
  if (teaser.length > 520) {
    // an einer Satzgrenze kürzen; der Rest des Absatzes wandert in den Detailtext
    const sentences = teaser.match(/[^.!?]+[.!?]+(?=\s+[A-ZÄÖÜ0-9„"(]|$)/g) || [teaser];
    let t = '';
    while (sentences.length && (t + sentences[0]).length <= 520) t += sentences.shift();
    if (t.trim().length > 80) { paras.unshift(sentences.join('').trim()); teaser = t.trim(); }
  }
  // Endet der Teaser mit einem Doppelpunkt (z. B. weil eine Formel entfernt wurde), am letzten Satzende kürzen
  if (/:\s*$/.test(teaser)) {
    const cut = teaser.replace(/:\s*$/, '').search(/[.!?][^.!?]*$/);
    if (cut > 80) teaser = teaser.slice(0, cut + 1);
  }
  return { teaser, body: paras.join('\n') + '\n' + rest };
}

// Lizenz- und Urheberangaben der Bilder (extmetadata) in einem Aufruf
export async function imageInfo(lang, fileTitles, width = 1280) {
  if (!fileTitles.length) return {};
  const url = `${api(lang)}?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${width}&titles=${fileTitles.map(encodeURIComponent).join('|')}`;
  const data = await getJson(url);
  const result = {};
  const norm = Object.fromEntries((data?.query?.normalized || []).map((n) => [n.to, n.from]));
  for (const p of data?.query?.pages || []) {
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    const m = ii.extmetadata || {};
    const info = {
      url: ii.thumburl || ii.url,
      author: (stripHtml(m.Artist?.value).replace(/^Not mentioned$|^Unknown.*$/i, '') || 'Urheber siehe Quelle').slice(0, 120),
      license: m.LicenseShortName?.value || 'siehe Quelle',
      licenseUrl: m.LicenseUrl?.value || null,
      sourceUrl: ii.descriptionurl,
      caption: stripHtml(m.ImageDescription?.value).slice(0, 240),
    };
    result[p.title] = info;
    if (norm[p.title]) result[norm[p.title]] = info;
  }
  return result;
}

/** Lädt einen Artikel vollständig (3 API-Aufrufe). Gibt null zurück, wenn er fehlt oder ungeeignet ist. */
export async function fetchArticle(title, lang = 'de') {
  const q = await getJson(
    `${api(lang)}?action=query&format=json&formatversion=2&redirects=1&prop=extracts|extlinks|info|pageimages|pageprops|categories&ppprop=disambiguation|wikibase_item&piprop=name&clcategories=${encodeURIComponent(Object.keys(QUALITY_CATS).join('|'))}&explaintext=1&exsectionformat=wiki&ellimit=40&elexpandurl=1&inprop=url&titles=${encodeURIComponent(title)}`
  );
  const page = q?.query?.pages?.[0];
  if (!page || page.missing || page.pageprops?.disambiguation !== undefined || !page.extract) return null;
  const realTitle = page.title;
  const { teaser, body } = splitIntro(page.extract);
  const { markdown, truncated } = extractToMarkdown(body);
  const quality = (page.categories || []).map((c) => QUALITY_CATS[c.title]).filter(Boolean)[0] || null;

  // Bilder aus dem Artikel (inkl. Grafiken), mit Urheber- und Lizenzangaben von Wikimedia Commons
  const gallery = [];
  let lead = null;
  try {
    const media = await getJson(`${rest(lang)}/page/media-list/${enc(realTitle)}`);
    const leadName = page.pageimage ? page.pageimage.replace(/_/g, ' ') : null;
    const items = (media?.items || []).filter((i) => i.type === 'image' && i.title && !/\.gif$/i.test(i.title) && !/(icon|logo|flag|flagge|wappen|symbol|qsicon|disambig|signatur|unterschrift)/i.test(i.title));
    const isLead = (i) => i.leadImage || (leadName && i.title.replace(/_/g, ' ').endsWith(leadName));
    const chosen = [...items.filter(isLead).slice(0, 1), ...items.filter((i) => !isLead(i)).slice(0, 6)];
    const infos = await imageInfo(lang, chosen.map((i) => i.title));
    for (const i of chosen) {
      const info = infos[i.title];
      if (!info) continue;
      const entry = { ...info, caption: stripHtml(i.caption?.text) || info.caption };
      if (isLead(i) && !lead) lead = entry; else gallery.push(entry);
    }
    if (!lead && gallery.length) lead = gallery.shift(); // kein Leitbild -> erstes Artikelbild
  } catch (e) {
    opts.log(`[wikipedia] Bilder für „${realTitle}“ nicht geladen: ${e.message}`);
  }

  const articleUrl = page.fullurl || `https://${lang}.wikipedia.org/wiki/${enc(realTitle)}`;
  const refs = (page.extlinks || [])
    .map((l) => l.url)
    .filter((u) => /^https?:\/\//.test(u) && !/wikipedia\.org|wikimedia\.org|wikidata\.org|archive\.org\/web|books\.google|toolforge|wmflabs/.test(u));
  const uniqueRefs = [...new Map(refs.map((u) => { try { const x = new URL(u); return [x.hostname + x.pathname, u]; } catch { return [u, null]; } })).values()].filter(Boolean).slice(0, 10);

  return {
    id: `w${lang === 'de' ? '' : lang + '-'}${page.pageid}`,
    sourceType: 'wikipedia',
    title: realTitle,
    teaser,
    body: markdown + (truncated ? '\n\n*Auszug – der vollständige Artikel enthält weitere Abschnitte.*' : ''),
    quality,
    wikidataId: page.pageprops?.wikibase_item || null,
    imageUrl: lead?.url || null,
    imageCredit: lead ? { author: lead.author, license: lead.license, licenseUrl: lead.licenseUrl, sourceUrl: lead.sourceUrl } : null,
    gallery: gallery.slice(0, 5),
    facts: [],
    sourceName: `Wikipedia (${lang})`,
    sourceUrl: articleUrl,
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.de',
    language: lang,
    sources: [
      { label: `Wikipedia-Artikel „${realTitle}“`, url: articleUrl },
      { label: 'Autor:innen (Versionsgeschichte)', url: `https://${lang}.wikipedia.org/w/index.php?title=${enc(realTitle)}&action=history` },
      ...uniqueRefs.map((u) => ({ label: `Im Artikel zitiert: ${new URL(u).hostname.replace(/^www\./, '')}`, url: u })),
    ],
  };
}

/**
 * Qualitätssuche: nur Artikel mit dem Prädikat „exzellent“ oder „lesenswert“, die zum Suchbegriff passen.
 * Diese Artikel wurden von der Wikipedia-Community in einem Review-Verfahren geprüft.
 */
export async function qualitySearch(term, lang = 'de', offset = 0, limit = 50) {
  const q = `incategory:"Wikipedia:Exzellent|Wikipedia:Lesenswert" ${term}`;
  const d = await getJson(`${api(lang)}?action=query&format=json&formatversion=2&list=search&srnamespace=0&srprop=&srinfo=totalhits&srlimit=${limit}&sroffset=${offset}&srsearch=${encodeURIComponent(q)}`);
  return { titles: (d?.query?.search || []).map((p) => p.title), total: d?.query?.searchinfo?.totalhits || 0 };
}

/** Findet ausführliche Artikel in einer Wikipedia-Kategorie (inkl. bis zu 4 Unterkategorien). */
export async function categoryMembers(category, lang = 'de', limit = 60) {
  const cat = category.startsWith('Kategorie:') ? category : `Kategorie:${category}`;
  const url = (title, type) => `${api(lang)}?action=query&format=json&formatversion=2&list=categorymembers&cmtitle=${encodeURIComponent(title)}&cmtype=${type}&cmnamespace=${type === 'page' ? 0 : 14}&cmlimit=${limit}`;
  const pages = (await getJson(url(cat, 'page')))?.query?.categorymembers || [];
  const subcats = (await getJson(url(cat, 'subcat')))?.query?.categorymembers || [];
  const titles = pages.map((p) => p.title);
  const picked = subcats.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x[1]);
  for (const sub of picked) {
    const more = (await getJson(url(sub.title, 'page')))?.query?.categorymembers || [];
    titles.push(...more.map((p) => p.title));
  }
  return substantial(titles.filter((t) => !/^Liste |^Portal:/.test(t) && t !== category), lang);
}

/** Behält nur ausführliche Artikel (≥ 15 kB Quelltext) – kurze Stubs eignen sich nicht für den Feed. */
async function substantial(titles, lang) {
  const keep = [];
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const d = await getJson(`${api(lang)}?action=query&format=json&formatversion=2&prop=info&titles=${batch.map(encodeURIComponent).join('|')}`);
    for (const p of d?.query?.pages || []) if (!p.missing && p.length >= 15000) keep.push(p.title);
  }
  return keep;
}

/** Akzeptiert Titel oder Wikipedia-URL und gibt {title, lang} zurück. */
export function parseWikiInput(input, fallbackLang = 'de') {
  const m = String(input).trim().match(/^https?:\/\/([a-z-]+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i);
  if (m) return { lang: m[1], title: decodeURIComponent(m[2]).replace(/_/g, ' ') };
  return { lang: fallbackLang, title: String(input).trim() };
}

/** Bildinfos (URL, Urheber, Lizenz) für beliebig viele Dateien, in Paketen zu 50. */
export async function imageInfoBatch(fileTitles, width = 1080, lang = 'de') {
  const out = {};
  const uniq = [...new Set(fileTitles.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 50) Object.assign(out, await imageInfo(lang, uniq.slice(i, i + 50), width));
  return out;
}
