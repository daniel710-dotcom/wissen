// idw – Informationsdienst Wissenschaft: Pressemitteilungen deutscher Hochschulen und
// Forschungseinrichtungen. Übernommen werden nur Überschrift und die Kurzfassung, die die
// Einrichtung selbst als Anreißer veröffentlicht, plus Link zur vollständigen Meldung.
// Bilder der Meldungen werden NICHT übernommen (Rechte liegen bei den Einrichtungen).
import { classifyText } from '../../shared/categories.js';

const FEED = 'https://idw-online.de/de/pressreleasesrss';
// Personalien, Termine, Preise und Hochschulpolitik sind kein Wissen – herausfiltern
const NOT_KNOWLEDGE = /(präsident|rektor|dekan|kanzler|professur|professor|forschungsgruppe|graduiertenkolleg|sonderforschungsbereich|umfrage|berufen|ernannt|stellt .* vor\b|neue[rn]? (leiter|leitung|direktor)|amtsantritt|verabschied|preis|award|auszeichnung|ausgezeichnet|stipendi|förder(t|ung)|millionen euro|tagung|kongress|konferenz|symposium|workshop|vortrag|ringvorlesung|veranstaltung|einladung|termin|anmeldung|tag der offenen|ausstellung|jubiläum|feier|wettbewerb|studiengang|studierende|semester|bewerbung|kooperation|partnerschaft|vertrag unterzeichnet|eröffn)/i;
const GERMAN = /\b(der|die|das|und|nicht|eine?|mit|für|wird|werden|ist|sich|auf|von)\b/gi;

const decode = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();

/** Neueste deutschsprachige Pressemitteilungen mit aussagekräftiger Kurzfassung. */
export async function fetchIdw({ max = 40, categories } = {}) {
  let res, lastErr;
  for (let attempt = 0; attempt < 3 && !res; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 15_000 * attempt));
    try {
      const r = await fetch(FEED, { headers: { Accept: 'application/rss+xml, application/xml', 'User-Agent': 'WISSEN-Katalog/0.2 (Lern-App, RSS-Leser)' }, signal: AbortSignal.timeout(30_000) });
      if (r.ok) res = r; else lastErr = new Error(`idw HTTP ${r.status}`);
    } catch (e) { lastErr = new Error(`${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`); }
  }
  if (!res) throw lastErr;
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const get = (tag) => decode(m[1].match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]);
    return { title: get('title'), link: get('link').replace(/^http:/, 'https:'), desc: get('description'), date: get('pubDate') };
  });
  return items
    .filter((i) => i.title && !NOT_KNOWLEDGE.test(i.title) && i.desc.length >= 140 && (i.title + ' ' + i.desc).match(GERMAN)?.length >= 6)
    .slice(0, max)
    .map((i) => {
      const id = i.link.match(/news(\d+)/)?.[1];
      const date = new Date(i.date);
      return {
        id: `idw-${id}`,
        sourceType: 'idw',
        title: i.title,
        teaser: i.desc.length > 600 ? i.desc.slice(0, i.desc.lastIndexOf('.', 600) + 1 || 600) : i.desc,
        body: '',
        date: isNaN(date) ? null : date.toISOString().slice(0, 10),
        category: classifyText(i.title + ' ' + i.desc, categories),
        imageUrl: null, imageCredit: null, gallery: [], facts: [],
        sourceName: 'idw – Informationsdienst Wissenschaft',
        sourceUrl: i.link,
        license: 'Pressemitteilung der jeweiligen Einrichtung (Kurzauszug)',
        licenseUrl: null,
        language: 'de',
        sources: [{ label: 'Vollständige Pressemitteilung beim idw', url: i.link }],
      };
    })
    .filter((x) => x.id !== 'idw-undefined');
}
