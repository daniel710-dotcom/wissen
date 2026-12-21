// Wikipedia-Quelle: holt Originaltexte (CC BY-SA 4.0) und frei lizenzierte Bilder (Wikimedia Commons)
// über die offiziellen, kostenlosen Wikimedia-APIs. Es wird nichts umgeschrieben oder generiert:
// Teaser = Original-Einleitung, Detailtext = Original-Abschnitte (gekürzt, als Auszug gekennzeichnet).

const UA =
  process.env.WIKI_USER_AGENT ||
  'WISSEN-Lernapp/0.1 (privates Lernprojekt; https://www.mediawiki.org/wiki/API:Etiquette)';

// Abschnitte, die keine Lerninhalte enthalten (Literaturlisten usw.)
const SKIP_SECTIONS = /^(literatur|weblinks|einzelnachweise|anmerkungen|siehe auch|quellen|belege|fußnoten|filmografie|diskografie|dokumentationen?|weitere literatur|rezeption in der populärkultur)$/i;
const MAX_BODY_CHARS = 14000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;
const MIN_GAP = Number(process.env.WIKI_MIN_GAP_MS) || 700; // Abstand zwischen Anfragen

// Höflicher Abruf: Anfragen mit Abstand, bei 429/503 mit Wartezeit erneut versuchen
async function getJson(url, attempt = 0) {
  const wait = lastCall + MIN_GAP - Date.now();
  lastCall = Math.max(Date.now(), lastCall + MIN_GAP);
  if (wait > 0) await sleep(wait);
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, Accept: 'application/json' } });
  if (res.status === 404) return null;
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const retry = Math.max(Number(res.headers.get('retry-after')) || 0, 2 ** attempt * 3); // 3, 6, 12, 24 … s
    await sleep(Math.min(retry, 60) * 1000);
    return getJson(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  return res.json();
}

const api = (lang) => `https://${lang}.wikipedia.org/w/api.php`;
const rest = (lang) => `https://${lang}.wikipedia.org/api/rest_v1`;
const enc = (t) => encodeURIComponent(t.replace(/ /g, '_'));

const stripHtml = (s = '') =>
  s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Wandelt den Plaintext-Export ("== Abschnitt ==") in unser Markdown-light um.
export function extractToMarkdown(extract) {
  const lines = extract.split('\n');
  const out = [];
  let skipLevel = 0;
  let truncated = false;
  let len = 0;
  for (const raw of lines) {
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
  // leere Überschriften (ohne Text danach) entfernen
  const cleaned = out.filter((l, i) => !(l.startsWith('#') && (i === out.length - 1 || out[i + 1].startsWith('#') && out[i + 1].split(' ')[0].length <= l.split(' ')[0].length)));
  return { markdown: cleaned.join('\n\n'), truncated };
}

// Lizenz- und Urheberangaben der Bilder (extmetadata) in einem Aufruf
async function imageInfo(lang, fileTitles, width = 1280) {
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
  return { teaser, body: paras.join('\n') + '\n' + rest };
}

/** Lädt einen Artikel vollständig (3 API-Aufrufe). Gibt null zurück, wenn er fehlt oder ungeeignet ist. */
export async function fetchArticle(title, lang = 'de') {
  const q = await getJson(
    `${api(lang)}?action=query&format=json&formatversion=2&redirects=1&prop=extracts|extlinks|info|pageimages|pageprops&ppprop=disambiguation&piprop=name&explaintext=1&exsectionformat=wiki&ellimit=40&elexpandurl=1&inprop=url&titles=${encodeURIComponent(title)}`
  );
  const page = q?.query?.pages?.[0];
  if (!page || page.missing || page.pageprops?.disambiguation !== undefined || !page.extract) return null;
  const realTitle = page.title;
  const { teaser, body } = splitIntro(page.extract);
  const { markdown, truncated } = extractToMarkdown(body);

  // Bilder aus dem Artikel (inkl. Grafiken), mit Urheber- und Lizenzangaben von Wikimedia Commons
  const gallery = [];
  let lead = null;
  try {
    const media = await getJson(`${rest(lang)}/page/media-list/${enc(realTitle)}`);
    const leadName = page.pageimage ? page.pageimage.replace(/_/g, ' ') : null;
    const items = (media?.items || []).filter((i) => i.type === 'image' && i.title && !/\.gif$/i.test(i.title) && !/(icon|logo|flag|flagge|wappen|symbol|qsicon|disambig)/i.test(i.title));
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
    console.warn(`[wikipedia] Bilder für „${realTitle}“ nicht geladen: ${e.message}`);
  }

  const articleUrl = page.fullurl || `https://${lang}.wikipedia.org/wiki/${enc(realTitle)}`;
  const refs = (page.extlinks || [])
    .map((l) => l.url)
    .filter((u) => /^https?:\/\//.test(u) && !/wikipedia\.org|wikimedia\.org|wikidata\.org|archive\.org\/web|books\.google|toolforge|wmflabs/.test(u));
  const uniqueRefs = [...new Map(refs.map((u) => { try { const x = new URL(u); return [x.hostname + x.pathname, u]; } catch { return [u, null]; } })).values()].filter(Boolean).slice(0, 10);

  return {
    sourceKey: `wikipedia:${lang}:${page.pageid}`,
    title: realTitle,
    teaser,
    body: markdown,
    truncated,
    imageUrl: lead?.url || null,
    imageCredit: lead ? { author: lead.author, license: lead.license, licenseUrl: lead.licenseUrl, sourceUrl: lead.sourceUrl } : null,
    gallery: gallery.slice(0, 5),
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

/** Findet Artikel in einer Wikipedia-Kategorie (inkl. einer Ebene Unterkategorien). */
export async function categoryMembers(category, lang = 'de', limit = 60) {
  const cat = category.startsWith('Kategorie:') ? category : `Kategorie:${category}`;
  const url = (type) => `${api(lang)}?action=query&format=json&formatversion=2&list=categorymembers&cmtitle=${encodeURIComponent(cat)}&cmtype=${type}&cmnamespace=${type === 'page' ? 0 : 14}&cmlimit=${limit}`;
  const pages = (await getJson(url('page')))?.query?.categorymembers || [];
  const subcats = (await getJson(url('subcat')))?.query?.categorymembers || [];
  const titles = pages.map((p) => p.title);
  // bis zu 4 zufällige Unterkategorien dazunehmen, damit der Feed abwechslungsreich bleibt
  const picked = subcats.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x[1]);
  for (const sub of picked) {
    const more = (await getJson(`${api(lang)}?action=query&format=json&formatversion=2&list=categorymembers&cmtitle=${encodeURIComponent(sub.title)}&cmtype=page&cmnamespace=0&cmlimit=${limit}`))?.query?.categorymembers || [];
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
