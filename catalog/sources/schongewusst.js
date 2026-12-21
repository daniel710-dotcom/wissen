// „Schon gewusst?“ von der Hauptseite der deutschsprachigen Wikipedia.
// Jeden Tag stellen Wikipedia-Autor:innen dort kurze, überraschende Fakten aus neuen Artikeln vor –
// von Menschen geschrieben, geprüft und mit Link auf den Artikel. Die Monatsarchive liegen unter
// „Wikipedia:Hauptseite/Schon gewusst/Archiv/JJJJ/MM“. Lizenz: CC BY-SA 4.0.
import { classifyText } from '../../shared/categories.js';

const RAW = (title) => `https://de.wikipedia.org/w/index.php?title=${encodeURIComponent(title)}&action=raw`;

/** Wikitext eines kurzen Faktensatzes in Klartext umwandeln; liefert auch das verlinkte Artikelziel. */
export function wikitextToPlain(src = '') {
  let firstLink = null;
  let t = src
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:Datei|File|Bild|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, (_, target, text) => { firstLink ||= target; return text; })
    .replace(/\[\[([^\]]+)\]\]/g, (_, target) => { firstLink ||= target; return target; })
    .replace(/\[https?:\/\/\S+ ([^\]]+)\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&shy;|\u00ad/g, '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
  if (firstLink) firstLink = firstLink.split('#')[0].trim();
  return { text: t, link: firstLink };
}

const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function isoDate(de) {
  const m = de?.match(/(\d{1,2})\.\s*([A-Za-zäÄ]+)\s+(\d{4})/);
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2]) + 1;
  return mon ? `${m[3]}-${String(mon).padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** Holt alle Fakten eines Monats. `fetchText(url)` lädt Text (mit Drosselung/Wiederholung). */
export async function fetchSchonGewusstMonth(year, month, fetchText, categories) {
  const title = `Wikipedia:Hauptseite/Schon gewusst/Archiv/${year}/${String(month).padStart(2, '0')}`;
  const src = await fetchText(RAW(title));
  if (!src || src.startsWith('<!DOCTYPE')) return null;          // fehlt oder Fehlerseite
  const boxes = [...src.matchAll(/\{\{Hauptseite Schon-gewusst-Archivbox([\s\S]*?)\n\}\}/g)];
  const facts = [];
  for (const [, body] of boxes) {
    const field = (name) => body.match(new RegExp(`\\|\\s*${name}\\s*=([\\s\\S]*?)(?=\\n\\|\\s*\\w+\\s*=|$)`))?.[1]?.trim() || '';
    const { text, link } = wikitextToPlain(field('Text'));
    if (!text || !link || text.length < 25) continue;
    const file = field('Bild').match(/\[\[(?:Datei|File|Bild):([^|\]]+)/i)?.[1]?.trim() || null;
    const date = isoDate(field('Datum'));
    facts.push({
      id: `sg-${hash(link + text)}`,
      type: 'fact',
      sourceType: 'schon-gewusst',
      title: text,                       // der Fakt selbst ist die Überschrift
      teaser: '',
      articleTitle: link,
      imageFile: file,
      date,
      category: classifyText(`${text} ${link}`, categories, 'kurios'),
      sourceName: 'Wikipedia – Schon gewusst?',
      sourceUrl: `https://de.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      articleUrl: `https://de.wikipedia.org/wiki/${encodeURIComponent(link.replace(/ /g, '_'))}`,
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.de',
      language: 'de',
    });
  }
  return facts;
}
