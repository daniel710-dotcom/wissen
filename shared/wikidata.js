// Wikidata-Fakten (CC0): strukturierte Angaben wie Entdeckungsjahr, Masse oder Einwohnerzahl.
// Übernommen werden nur Aussagen, die in Wikidata einen eigenen Beleg haben – Angaben, die bloß
// „aus Wikipedia importiert“ wurden, fallen weg (die wären keine unabhängige Quelle).
import { wikiGetJson } from './wikipedia.js';

const WD = 'https://www.wikidata.org/w/api.php';

// Eigenschaft -> Bezeichnung. Reihenfolge = Anzeigereihenfolge. ident = ohne Beleg erlaubt (Bezeichner)
const PROPS = [
  ['P225', 'Wissenschaftlicher Name', true], ['P246', 'Elementsymbol', true], ['P1086', 'Ordnungszahl', true], ['P274', 'Summenformel', true],
  ['P571', 'Entstanden / gegründet'], ['P575', 'Entdeckt'], ['P61', 'Entdeckt von'], ['P170', 'Geschaffen von'], ['P50', 'Autor'], ['P84', 'Architekt'],
  ['P569', 'Geboren'], ['P570', 'Gestorben'], ['P19', 'Geburtsort'], ['P106', 'Tätigkeit'],
  ['P580', 'Beginn'], ['P582', 'Ende'], ['P585', 'Zeitpunkt'], ['P276', 'Ort'],
  ['P17', 'Staat'], ['P36', 'Hauptstadt'], ['P1082', 'Einwohner'], ['P2046', 'Fläche'], ['P2044', 'Höhe über dem Meer'],
  ['P2048', 'Höhe'], ['P2043', 'Länge'], ['P2049', 'Breite'], ['P2386', 'Durchmesser'], ['P2067', 'Masse'], ['P2120', 'Radius'],
  ['P2583', 'Entfernung zur Erde'], ['P2146', 'Umlaufzeit'], ['P2147', 'Rotationsperiode'], ['P2076', 'Temperatur'],
  ['P2101', 'Schmelzpunkt'], ['P2102', 'Siedepunkt'], ['P141', 'Gefährdungsstatus (IUCN)'], ['P2250', 'Lebenserwartung'],
  ['P186', 'Material'], ['P138', 'Benannt nach'], ['P1435', 'Schutzstatus'],
];
const MAX_FACTS = 6;
const UNIT = {
  Q11573: 'm', Q828224: 'km', Q174728: 'cm', Q174789: 'mm', Q11570: 'kg', Q191118: 't', Q41803: 'g', Q712226: 'km²', Q25343: 'm²', Q35852: 'ha',
  Q11579: 'K', Q25267: '°C', Q42289: '°F', Q577: 'Jahre', Q573: 'Tage', Q7727: 'Minuten', Q25235: 'Stunden', Q11574: 's',
  Q531: 'Lichtjahre', Q12129: 'Parsec', Q1811: 'AE', Q180154: 'km/h', Q182429: 'm/s', Q180892: 'Sonnenmassen', Q48440: 'Sonnenradien',
  Q651336: 'Jupitermassen', Q681996: 'Erdmassen', Q11577: 'Liter', Q3710: 'Fuß', Q253276: 'Meilen',
};
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function formatTime({ time, precision }) {
  const m = time.match(/^([+-])(\d+)-(\d\d)-(\d\d)/);
  if (!m) return null;
  const bc = m[1] === '-';
  const y = Number(m[2]);
  const era = bc ? ' v. Chr.' : '';
  if (precision >= 11) return `${Number(m[4])}. ${MONTHS[Number(m[3]) - 1]} ${y}${era}`;
  if (precision === 10) return `${MONTHS[Number(m[3]) - 1]} ${y}${era}`;
  if (precision === 9) return `${y}${era}`;
  if (precision === 8) return `${Math.floor(y / 10) * 10}er Jahre${era}`;
  if (precision === 7) return `${Math.ceil(y / 100)}. Jahrhundert${era}`;
  if (precision === 6) return `${Math.ceil(y / 1000)}. Jahrtausend${era}`;
  if (y >= 1e6) return `vor ca. ${(y / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mio. Jahren`;
  return `${y.toLocaleString('de-DE')}${era}`;
}

const fmtNum = (n) => {
  const x = Number(n);
  if (Math.abs(x) >= 1e9 || (Math.abs(x) < 1e-3 && x !== 0)) return x.toExponential(2).replace('.', ',').replace(/e\+?(-?\d+)/, ' × 10^$1');
  return x.toLocaleString('de-DE', { maximumFractionDigits: 3 });
};

// Belegt = mindestens eine Quelle, die nicht nur „importiert aus Wikimedia-Projekt“ (P143) ist
function goodRef(claim) {
  return (claim.references || []).find((r) => !r.snaks?.P143 && !r.snaks?.P4656 && Object.keys(r.snaks || {}).length);
}

async function entities(ids, props) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const d = await wikiGetJson(`${WD}?action=wbgetentities&format=json&props=${props}&languages=de|en&ids=${ids.slice(i, i + 50).join('|')}`);
    Object.assign(out, d?.entities || {});
  }
  return out;
}

const label = (e) => e?.labels?.de?.value || e?.labels?.en?.value || null;

/** Ergänzt Artikel (mit wikidataId) um geprüfte Fakten: article.facts = [{k, v, ref:{label,url}}] */
export async function addWikidataFacts(articles) {
  const withId = articles.filter((a) => a.wikidataId);
  if (!withId.length) return;
  const items = await entities(withId.map((a) => a.wikidataId), 'claims');
  const raw = new Map();
  const needLabels = new Set();
  for (const a of withId) {
    const claims = items[a.wikidataId]?.claims || {};
    const facts = [];
    for (const [pid, name, ident] of PROPS) {
      if (facts.length >= MAX_FACTS) break;
      const list = (claims[pid] || []).filter((c) => c.rank !== 'deprecated' && c.mainsnak?.snaktype === 'value');
      const preferred = list.filter((c) => c.rank === 'preferred');
      const chosen = (preferred.length ? preferred : list).filter((c) => ident || goodRef(c)).slice(0, pid === 'P106' ? 2 : 1);
      if (!chosen.length) continue;
      const vals = chosen.map((c) => {
        const dv = c.mainsnak.datavalue;
        if (dv.type === 'wikibase-entityid') { needLabels.add(dv.value.id); return { entity: dv.value.id }; }
        if (dv.type === 'quantity') {
          const unit = dv.value.unit.split('/').pop();
          if (unit !== '1' && !UNIT[unit]) needLabels.add(unit);
          return { amount: dv.value.amount, unit };
        }
        if (dv.type === 'time') return { text: formatTime(dv.value) };
        if (dv.type === 'string') return { text: dv.value };
        if (dv.type === 'monolingualtext') return { text: dv.value.text };
        return null;
      }).filter(Boolean);
      const ref = goodRef(chosen[0]);
      const refUrl = ref?.snaks?.P854?.[0]?.datavalue?.value || null;
      const statedIn = ref?.snaks?.P248?.[0]?.datavalue?.value?.id || null;
      if (statedIn) needLabels.add(statedIn);
      facts.push({ k: name, vals, refUrl, statedIn });
    }
    raw.set(a, facts);
  }
  const labels = needLabels.size ? await entities([...needLabels], 'labels') : {};
  for (const [a, facts] of raw) {
    a.facts = facts.map((f) => {
      const v = f.vals.map((x) => {
        if (x.entity) return label(labels[x.entity]);
        if (x.amount !== undefined) {
          const u = x.unit === '1' ? '' : UNIT[x.unit] || label(labels[x.unit]) || '';
          return `${fmtNum(x.amount)}${u ? ' ' + u : ''}`;
        }
        return x.text;
      }).filter(Boolean).join(', ');
      if (!v) return null;
      const refLabel = f.statedIn ? label(labels[f.statedIn]) : null;
      return {
        k: f.k, v,
        ref: f.refUrl ? { label: refLabel || new URL(f.refUrl).hostname.replace(/^www\./, ''), url: f.refUrl }
          : refLabel ? { label: refLabel, url: `https://www.wikidata.org/wiki/${a.wikidataId}` } : null,
      };
    }).filter(Boolean);
    if (a.facts.length) a.factsSource = { label: `Wikidata ${a.wikidataId} (CC0)`, url: `https://www.wikidata.org/wiki/${a.wikidataId}` };
  }
}

/**
 * Kurzbeschreibung aus Wikidata (z. B. „antike römische Stadt in Pannonien“): von Menschen gepflegt,
 * gemeinfrei (CC0). Setzt article.subtitle (oder null, wenn es keine deutsche Beschreibung gibt).
 */
export async function addDescriptions(articles) {
  const withId = articles.filter((a) => a.wikidataId);
  if (!withId.length) return;
  const items = await entities([...new Set(withId.map((a) => a.wikidataId))], 'descriptions');
  for (const a of withId) {
    const d = items[a.wikidataId]?.descriptions?.de?.value?.trim();
    // Begriffsklärungs-/Wartungsbeschreibungen sind keine Hilfe
    a.subtitle = d && !/^(wikimedia|begriffsklärung)/i.test(d) ? d : null;
  }
}
