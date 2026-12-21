// Allgemeinwissensfragen aus Wikidata.
// Die Fragen entstehen aus festen Vorlagen („Was ist die Hauptstadt von …?“), die Antworten sind
// Daten aus Wikidata (gemeinfrei, CC0), die Menschen dort eingetragen und meist belegt haben.
// Es wird nichts erfunden oder umformuliert: Vorlage + Datenwert, mehr nicht.
// Nur Einträge mit deutschem Wikipedia-Artikel, damit man unter „Mehr erfahren“ weiterlesen kann.

const ENDPOINT = 'https://query.wikidata.org/sparql';

// Gemeinsame Bausteine: deutscher Artikel und Bild des Eintrags, über den man weiterliest
const ARTICLE = (v) => `?${v}Art schema:about ?${v}; schema:isPartOf <https://de.wikipedia.org/>; schema:name ?${v}Title.`;
const LABELS = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "de". }';

const fmtNum = (x, digits = 0) => Number(x).toLocaleString('de-DE', { maximumFractionDigits: digits });
const year = (iso) => {
  const m = String(iso).match(/^(-?)0*(\d+)-/);
  if (!m) return null;
  return m[1] ? `${m[2]} v. Chr.` : m[2];
};
const quoted = (s) => `„${s}“`;

export const TEMPLATES = [
  {
    key: 'hauptstadt', category: 'geografie',
    sparql: `SELECT ?s ?sLabel ?a ?aLabel ?aDescription ?aTitle ?img WHERE {
      ?s wdt:P31 wd:Q3624078; wdt:P36 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 60)
      ${ARTICLE('a')} OPTIONAL { ?a wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Was ist die Hauptstadt von ${r.sLabel}?`,
    answer: (r) => r.aLabel, more: 'a',
  },
  {
    key: 'hoechster-berg', category: 'geografie',
    sparql: `SELECT ?s ?sLabel ?a ?aLabel ?aDescription ?aTitle ?img ?h WHERE {
      ?s wdt:P31 wd:Q3624078; wdt:P610 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 80)
      ?a p:P2044/psn:P2044/wikibase:quantityAmount ?h.
      ${ARTICLE('a')} OPTIONAL { ?a wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Was ist der höchste Punkt von ${r.sLabel}?`,
    answer: (r) => `${r.aLabel} (${fmtNum(r.h)} m)`, more: 'a',
  },
  {
    key: 'waehrung', category: 'wirtschaft',
    sparql: `SELECT ?s ?sLabel ?a ?aLabel ?aDescription ?aTitle ?img WHERE {
      ?s wdt:P31 wd:Q3624078; wdt:P38 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 100)
      ${ARTICLE('a')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Mit welcher Währung bezahlt man in ${r.sLabel}?`,
    answer: (r) => r.aLabel, more: 'a',
  },
  {
    key: 'berg-hoehe', category: 'geografie',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?h WHERE {
      ?s wdt:P31 wd:Q8502; wikibase:sitelinks ?sl. FILTER(?sl > 45)
      ?s p:P2044 ?st. ?st psn:P2044/wikibase:quantityAmount ?h; prov:wasDerivedFrom ?ref.
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wie hoch ist der Berg ${r.sLabel}?`,
    answer: (r) => `${fmtNum(r.h)} m`, more: 's',
  },
  {
    key: 'fluss-laenge', category: 'geografie',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?len WHERE {
      ?s wdt:P31 wd:Q4022; wikibase:sitelinks ?sl. FILTER(?sl > 70)
      ?s p:P2043 ?st. ?st psn:P2043/wikibase:quantityAmount ?len; prov:wasDerivedFrom ?ref.
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wie lang ist der Fluss ${r.sLabel}?`,
    answer: (r) => `${fmtNum(r.len / 1000)} km`, more: 's',
  },
  {
    key: 'gemaelde', category: 'allgemeinwissen',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?a ?aLabel WHERE {
      ?s wdt:P31 wd:Q3305213; wdt:P170 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 40)
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wer malte ${quoted(r.sLabel)}?`,
    answer: (r) => r.aLabel, more: 's',
  },
  {
    key: 'buch', category: 'allgemeinwissen',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?a ?aLabel WHERE {
      ?s wdt:P31 wd:Q7725634; wdt:P50 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 70)
      FILTER NOT EXISTS { ?a wdt:P106 wd:Q4964182 }
      FILTER NOT EXISTS { ?s wdt:P31 wd:Q179461 }
      ${ARTICLE('s')} OPTIONAL { ?a wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wer schrieb ${quoted(r.sLabel)}?`,
    answer: (r) => r.aLabel, more: 's',
  },
  {
    key: 'philosophie-werk', category: 'philosophie',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?a ?aLabel WHERE {
      ?s wdt:P50 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 25)
      ?a wdt:P106 wd:Q4964182.
      FILTER NOT EXISTS { VALUES ?lit { wd:Q8261 wd:Q49084 wd:Q12308638 wd:Q5185279 wd:Q25379 wd:Q7725634 wd:Q5633421 wd:Q1002697 wd:Q41298 } ?s wdt:P31 ?lit }
      ${ARTICLE('s')} OPTIONAL { ?a wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Von wem stammt das philosophische Werk ${quoted(r.sLabel)}?`,
    answer: (r) => r.aLabel, more: 's',
  },
  {
    key: 'komponist', category: 'allgemeinwissen',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?a ?aLabel WHERE {
      ?s wdt:P86 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 45)
      ?s wdt:P31/wdt:P279* wd:Q2188189.
      ${ARTICLE('s')} OPTIONAL { ?a wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wer komponierte ${quoted(r.sLabel)}?`,
    answer: (r) => r.aLabel, more: 's',
  },
  {
    key: 'element-symbol', category: 'wissenschaft',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?sym WHERE {
      ?s wdt:P31 wd:Q11344; wdt:P246 ?sym; wikibase:sitelinks ?sl. FILTER(?sl > 120)
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Für welches chemische Element steht das Symbol ${r.sym}?`,
    answer: (r) => r.sLabel, more: 's',
  },
  {
    key: 'element-entdecker', category: 'wissenschaft',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?a ?aLabel ?d WHERE {
      ?s wdt:P31 wd:Q11344; wdt:P61 ?a; wikibase:sitelinks ?sl. FILTER(?sl > 100)
      OPTIONAL { ?s wdt:P575 ?d }
      ${ARTICLE('s')} OPTIONAL { ?a wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wer entdeckte das Element ${r.sLabel}?`,
    answer: (r) => (r.d && year(r.d) ? `${r.aLabel} (${year(r.d)})` : r.aLabel), more: 's',
  },
  {
    key: 'hochhaus', category: 'technologie',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?h WHERE {
      VALUES ?type { wd:Q11303 wd:Q12518 }
      ?s wdt:P31 ?type; wikibase:sitelinks ?sl. FILTER(?sl > 45)
      ?s p:P2048 ?st. ?st psn:P2048/wikibase:quantityAmount ?h; prov:wasDerivedFrom ?ref.
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wie hoch ist ${r.sLabel}?`,
    answer: (r) => `${fmtNum(r.h)} m`, more: 's',
  },
  {
    key: 'bauwerk-alter', category: 'geschichte',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?d WHERE {
      ?s wdt:P1435 wd:Q9259; wdt:P571 ?d; wikibase:sitelinks ?sl. FILTER(?sl > 50)
      ?s wdt:P31/wdt:P279* wd:Q41176.
      ?s p:P571/psv:P571/wikibase:timePrecision ?prec. FILTER(?prec >= 9)
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `Wann wurde ${r.sLabel} erbaut?`,
    answer: (r) => year(r.d), more: 's',
  },
  {
    key: 'schlacht', category: 'geschichte',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?d WHERE {
      ?s wdt:P31 wd:Q178561; wikibase:sitelinks ?sl. FILTER(?sl > 50)
      ?s p:P585/psv:P585 ?tv. ?tv wikibase:timeValue ?d; wikibase:timePrecision ?prec. FILTER(?prec >= 9)
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `In welchem Jahr fand die ${r.sLabel} statt?`,
    answer: (r) => year(r.d), more: 's',
  },
  {
    key: 'tier-alter', category: 'natur',
    sparql: `SELECT ?s ?sLabel ?sDescription ?sTitle ?img ?age ?unit WHERE {
      VALUES ?kind { wd:Q16521 wd:Q39367 wd:Q43577 }
      ?s wdt:P31 ?kind; wdt:P2250 ?x; wikibase:sitelinks ?sl. FILTER(?sl > 40)
      ?s p:P2250/psv:P2250 ?qv. ?qv wikibase:quantityAmount ?age; wikibase:quantityUnit ?unit.
      FILTER(?unit = wd:Q577)
      ${ARTICLE('s')} OPTIONAL { ?s wdt:P18 ?img } ${LABELS} }`,
    question: (r) => `${r.sLabel}: Wie alt werden diese Tiere?`,
    answer: (r) => `etwa ${fmtNum(r.age, 1)} Jahre`, more: 's',
  },
];

const val = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]));
const qid = (uri) => uri?.split('/').pop();
const fileFromUri = (uri) => (uri ? decodeURIComponent(uri.split('/Special:FilePath/').pop()) : null);

async function sparql(query, userAgent) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${ENDPOINT}?query=${encodeURIComponent(query)}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': userAgent },
      signal: AbortSignal.timeout(90_000),
    }).catch((e) => ({ ok: false, status: e.message }));
    if (res.ok) return (await res.json()).results.bindings.map(val);
    if (res.status === 429 || res.status >= 500 || typeof res.status === 'string') { await new Promise((r) => setTimeout(r, 5000 * (attempt + 1))); continue; }
    throw new Error(`Wikidata-Abfrage HTTP ${res.status}`);
  }
  throw new Error('Wikidata-Abfrage nicht erreichbar');
}

/** Baut Fragekarten aus einer Vorlage. Mehrdeutige Fragen (mehrere Antworten) werden verworfen. */
export async function fetchQuiz(t, { userAgent, classify }) {
  const rows = await sparql(t.sparql, userAgent);
  const bySubject = new Map();
  for (const r of rows) {
    const k = r.s;
    if (!bySubject.has(k)) bySubject.set(k, []);
    bySubject.get(k).push(r);
  }
  const cards = [];
  for (const [subject, list] of bySubject) {
    const r = list[0];
    const answers = new Set(list.map((x) => t.answer(x)));
    if (answers.size !== 1) continue;                     // nicht eindeutig -> keine Frage
    if ((t.needs || []).some((n) => !r[n])) continue;
    if (/^Q\d+$/.test(r.sLabel || '') || /^Q\d+$/.test(r.aLabel || 'x')) continue; // kein deutscher Name
    const answer = t.answer(r);
    if (!answer) continue;
    if (r.sLabel && r.sLabel.toLowerCase().includes(String(answer).toLowerCase().split(' ')[0])) continue; // Antwort steckt in der Frage
    const m = t.more;
    const articleTitle = r[`${m}Title`];
    cards.push({
      id: `q-${t.key}-${qid(subject)}`,
      type: 'quiz',
      sourceType: 'wikidata-quiz',
      title: t.question(r),
      answer,
      teaser: r[`${m}Description`] || '',
      articleTitle,
      imageFile: fileFromUri(r.img),
      category: t.category || classify(`${r.sDescription || ''} ${r.sLabel}`),
      sourceName: 'Wikidata',
      sourceUrl: `https://www.wikidata.org/wiki/${qid(subject)}`,
      articleUrl: `https://de.wikipedia.org/wiki/${encodeURIComponent(articleTitle.replace(/ /g, '_'))}`,
      license: 'CC0 (gemeinfrei)',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/deed.de',
      language: 'de',
      quizKind: t.key,
    });
  }
  return cards;
}
