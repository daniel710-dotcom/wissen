// Standard-Kategorien – gemeinsam genutzt vom Katalog-Builder (GitHub Action) und von der App.
//
// Für jede Kategorie:
//   search   Suchbegriffe für die Wikipedia-Qualitätssuche: Es werden nur Artikel mit dem Prädikat
//            „exzellent“ oder „lesenswert“ gesucht, die zum Begriff passen.
//   seeds    Fest ausgewählte Wikipedia-Artikel (werden zuerst übernommen, auch ohne Prädikat).
//   wiki     Wikipedia-Kategorien als Reserve, falls die Qualitätssuche nichts Neues mehr findet.
//   keywords Schlüsselwörter, um Uni-Pressemitteilungen (idw) dieser Kategorie zuzuordnen.
//   nasa     NASA-Inhalte landen in dieser Kategorie.
// Das sind nur Verweise und Suchbegriffe – die Inhalte selbst stammen immer aus den Quellen.
export const DEFAULT_CATEGORIES = [
  {
    slug: 'wissenschaft', name: 'Wissenschaft', icon: '🔬', color: '#4f8cff',
    search: ['Physik', 'Chemie', 'Naturwissenschaft', 'chemisches Element', 'Mathematik'],
    seeds: ['Entropie', 'Supraleiter', 'Doppelspaltexperiment', 'Radioaktivität', 'Periodensystem', 'Relativitätstheorie', 'Quantenverschränkung', 'Higgs-Boson'],
    wiki: ['Physik', 'Chemie', 'Quantenphysik'],
    keywords: ['physik', 'chemie', 'molekül', 'atom', 'laser', 'quanten', 'teilchen', 'mathemat', 'kristall', 'materialforsch', 'licht', 'relativität', 'physikal', 'naturwissenschaft', 'theorie', 'element', 'formel'],
  },
  {
    slug: 'psychologie', name: 'Psychologie', icon: '🧠', color: '#c86bff',
    search: ['Psychologie', 'kognitive Verzerrung', 'Sozialpsychologie', 'psychische Störung', 'Wahrnehmung', 'Emotion'],
    seeds: ['Dunning-Kruger-Effekt', 'Stanford-Prison-Experiment', 'Kognitive Dissonanz', 'Bestätigungsfehler', 'Milgram-Experiment', 'Placebo', 'Halo-Effekt', 'Ankereffekt'],
    wiki: ['Kognitive Verzerrung', 'Sozialpsychologie', 'Gedächtnis'],
    core: /psycholog|psychisch|psychiat|kognitiv|verhaltens|wahrnehmung|gedächtnis|emotion/i,
    keywords: ['psycholog', 'verhalten', 'emotion', 'gedächtnis', 'stress', 'angst', 'depress', 'kognit', 'motivation', 'einsamkeit', 'glück', 'persönlichkeit', 'lernen', 'bewusstsein', 'psyche', 'wahrnehmung', 'denken', 'gefühl', 'bindung'],
  },
  {
    slug: 'geschichte', name: 'Geschichte', icon: '🏛️', color: '#d9a441',
    search: ['Antike', 'Mittelalter', 'Archäologie', 'Römisches Reich', 'Schlacht', 'Pharao'],
    seeds: ['Pompeji', 'Stonehenge', 'Mechanismus von Antikythera', 'Chinesische Mauer', 'Göbekli Tepe', 'Stein von Rosette', 'Bibliothek von Alexandria', 'Mausoleum Qin Shihuangdis'],
    wiki: ['Antike', 'Archäologischer Fund'],
    keywords: ['histor', 'archäolog', 'mittelalter', 'antike', 'jahrhundert', 'ausgrabung', 'steinzeit', 'römer', 'kaiser', 'krieg', 'grab', 'museum', 'handschrift', 'philosoph der antike', 'griechisch', 'herrscher', ' reich', 'dynastie'],
  },
  {
    slug: 'technologie', name: 'Technologie', icon: '💡', color: '#22c3a6',
    search: ['Erfindung', 'Computer', 'Technik', 'Ingenieur', 'Eisenbahn', 'Flugzeug'],
    seeds: ['Transistor', 'Internet', 'Enigma (Maschine)', 'Lithium-Ionen-Akkumulator', 'Global Positioning System', 'Buchdruck', 'Quantencomputer', 'Blockchain'],
    wiki: ['Erfindung', 'Computer'],
    keywords: ['künstliche intelligenz', ' ki ', 'roboter', 'software', 'algorithm', 'chip', 'batterie', 'akku', 'technolog', 'digital', 'sensor', 'wasserstoff', 'solar', 'energie', 'netz', 'drohne', 'erfind', 'technik', 'maschine', 'motor', 'elektr', 'computer', 'ingenieur', 'patent', 'bahn', 'flugzeug'],
  },
  {
    slug: 'weltraum', name: 'Weltraum', icon: '🪐', color: '#7c5cff', nasa: true,
    search: ['Astronomie', 'Planet', 'Raumfahrt', 'Stern', 'Galaxie', 'Mond'],
    seeds: ['Schwarzes Loch', 'Neutronenstern', 'Voyager 1', 'James-Webb-Weltraumteleskop', 'Dunkle Materie', 'Saturn (Planet)', 'Urknall', 'Mars (Planet)'],
    wiki: ['Schwarzes Loch', 'Planet des Sonnensystems', 'Raumsonde'],
    keywords: ['stern', 'galax', 'planet', 'weltraum', 'teleskop', 'astronom', 'mond', 'sonne', 'raumfahrt', 'asteroid', 'komet', 'satellit', 'universum', 'kosm', 'schwarze loch', 'exoplanet', 'astrophysik', 'raumsonde', 'sonnensystem', 'umlaufbahn'],
  },
  {
    slug: 'natur', name: 'Natur & Tiere', icon: '🌿', color: '#3fbf5f',
    search: ['Tier', 'Vogel', 'Säugetier', 'Pflanze', 'Insekt', 'Fisch'],
    seeds: ['Bärtierchen', 'Gewöhnlicher Krake', 'Blauwal', 'Axolotl', 'Westliche Honigbiene', 'Mammutbäume', 'Biolumineszenz', 'Pando (Baum)'],
    wiki: ['Wale', 'Kopffüßer', 'Bienen'],
    keywords: ['tier', 'pflanze', ' art ', 'arten', 'biodivers', 'wald', 'vogel', 'insekt', 'ökosystem', 'fisch', 'koralle', 'bienen', 'säugetier', 'evolution', 'zoolog', 'botan', 'gattung', 'familie der', 'lebensraum', 'lemur', 'primat'],
  },
  {
    slug: 'koerper', name: 'Menschlicher Körper', icon: '🫀', color: '#ff5c7a',
    search: ['Anatomie', 'Krankheit', 'Medizin', 'Organ', 'Physiologie'],
    seeds: ['Darmflora', 'Gehirn', 'Herz', 'Schlaf', 'Immunsystem', 'Auge', 'Neuronale Plastizität', 'Haut'],
    wiki: ['Organ (Anatomie)', 'Sinnesorgan'],
    keywords: ['patient', 'krebs', 'zelle', 'gehirn', 'herz', 'medizin', 'therapie', 'krankheit', 'immun', ' gen', 'protein', 'klinik', 'gesundheit', 'infektion', 'virus', 'bakterie', 'diabetes', 'schlaf', ' organ', 'muskel', 'darm', 'knochen', 'anatom', 'verdauung', 'blut', 'haut', 'nerv', 'körper', 'magen', 'speise', ' auge', ' ohr', 'sinnes'],
  },
  {
    slug: 'wirtschaft', name: 'Wirtschaft & Finanzen', icon: '📈', color: '#f0b429',
    search: ['Wirtschaft', 'Währung', 'Unternehmen', 'Finanzkrise', 'Handel'],
    seeds: ['Tulpenmanie', 'Inflation', 'Zinseszins', 'Hyperinflation', 'Gefangenendilemma', 'Opportunitätskosten', 'Börse', 'Weltwirtschaftskrise'],
    wiki: ['Wirtschaftskrise', 'Ökonomisches Konzept'],
    keywords: ['wirtschaft', 'unternehmen', 'markt', 'finanz', 'preis', 'inflation', 'arbeitsmarkt', 'ökonom', 'handel', 'steuer', 'geld', 'bank', 'konsum', 'währung', 'börse', 'kapital', 'krise', 'export', 'industrie'],
  },
  {
    slug: 'philosophie', name: 'Philosophie', icon: '🤔', color: '#9b8cff',
    search: ['Philosophie', 'Philosoph', 'Ethik', 'Logik'],
    seeds: ['Höhlengleichnis', 'Schiff des Theseus', 'Trolley-Problem', 'Stoa', 'Kategorischer Imperativ', 'Ockhams Rasiermesser', 'Gehirn im Tank', 'Existentialismus'],
    wiki: ['Gedankenexperiment', 'Paradoxon'],
    keywords: ['ethik', 'philosoph', 'moral', 'religion', 'theolog', 'gerechtigkeit', 'demokratie', 'freiheit', 'erkenntnis', 'metaphysik', 'vernunft', 'denker', 'das gute', 'tugend', 'logik'],
  },
  {
    slug: 'geografie', name: 'Geografie', icon: '🌍', color: '#2bb3e0',
    search: ['Geographie', 'Insel', 'Gebirge', 'Fluss', 'Vulkan', 'See'],
    seeds: ['Marianengraben', 'Atacama-Wüste', 'Mount Everest', 'Amazonas-Regenwald', 'Island', 'Sahara', 'Great Barrier Reef', 'Plattentektonik'],
    wiki: ['Vulkan', 'Wüste'],
    keywords: ['erdbeben', 'vulkan', 'gletscher', 'ozean', 'küste', 'landschaft', 'klima', 'meer', 'fluss', 'wüste', 'geolog', 'arktis', 'antarktis', 'meeresspiegel', 'dürre', 'boden', 'geograph', 'forschungsreis', 'kartograph', 'atlas', 'gebirge', 'insel', 'hauptstadt', 'region', ' tal ', 'tal (', 'stadt'],
  },
  {
    slug: 'allgemeinwissen', name: 'Allgemeinwissen', icon: '📚', color: '#8a94a6',
    search: ['Kultur', 'Bauwerk', 'Sport', 'Sprache', 'Musik', 'Kunst'],
    seeds: ['Gregorianischer Kalender', 'Olympische Spiele', 'Alphabet', 'Kaffee', 'Schach', 'Leuchtturm', 'Papier', 'Kompass'],
    wiki: ['Zeitmessung', 'Schrift'],
    keywords: ['sprache', 'kultur', 'kunst', 'musik', 'sport', 'schule', 'bildung', 'gesellschaft', 'stadt', 'literatur'],
  },
  {
    slug: 'kurios', name: 'Kuriose Fakten', icon: '🤯', color: '#ff7a3d',
    // Kein Volltext-Suchwort trifft „kurios“ zuverlässig (die Suche findet bei „Rekord“ jeden Sportartikel),
    // daher eine handverlesene Liste plus passende Wikipedia-Kategorien.
    search: [],
    seeds: ['Mpemba-Effekt', 'Geburtstagsparadoxon', 'Turritopsis dohrnii', 'Emu War', 'Tanzwut', 'Wow!-Signal', 'Fermi-Paradoxon', 'Mondtäuschung',
      'Ziegenproblem', 'Banach-Tarski-Paradoxon', 'Großvaterparadoxon', 'Zwillingsparadoxon', 'Olbers-Paradoxon', 'Simpson-Paradoxon',
      'Tunguska-Ereignis', 'Voynich-Manuskript', 'Bielefeld-Verschwörung', 'Kugelblitz', 'Bermudadreieck', 'Mary Celeste',
      'Phantomschmerz', 'Déjà-vu', 'Synästhesie', 'Pareidolie', 'Uncanny Valley', 'Müller-Lyer-Illusion', 'Nocebo-Effekt',
      'Andrées Polarexpedition von 1897', 'Dancing Plague', 'Große Emu-Krieg', 'Tanganjika-Lachepidemie', 'Bloop', 'Taos Hum',
      'Leuchtende Nachtwolken', 'Elmsfeuer', 'Mexikanischer Axolotl', 'Pistolenkrebse', 'Bombardierkäfer', 'Lebende Steine',
      'Gänsehaut', 'Schluckauf', 'Gähnen', 'Zungenbrecher', 'Rattenkönig', 'Fliegende Fische', 'Sargassosee'],
    wiki: ['Paradoxon', 'Optische Täuschung', 'Ungelöstes Problem'],
    core: /paradox|täuschung|illusion|rätsel|ungeklärt|kurios|phänomen|effekt/i,
    keywords: ['überrasch', 'rätsel', 'kurios', 'erstmals', 'rekord', 'ungewöhnlich', 'paradox', 'mythos', 'legende', 'phänomen', 'täuschung', 'illusion', 'skurril', 'merkwürdig', 'scheinbar'],
  },
];

/** Ordnet einen Text (z. B. Pressemitteilung) der passendsten Kategorie zu. */
export function classifyText(text, categories = DEFAULT_CATEGORIES, fallback = 'wissenschaft') {
  const t = ` ${text.toLowerCase()} `;
  let best = null;
  let bestScore = 0;
  for (const c of categories) {
    const score = (c.keywords || []).reduce((s, k) => s + (t.includes(k) ? 1 : 0), 0);
    if (score > bestScore) { best = c.slug; bestScore = score; }
  }
  return best || fallback;
}

/** Wie gut passt ein Text zu einer Kategorie? Zählt Schlagwörter und Suchbegriffe der Kategorie. */
export function relevance(text, cat) {
  const t = ` ${text.toLowerCase()} `;
  const words = [...(cat.keywords || []), ...(cat.search || []).map((w) => w.toLowerCase())];
  return new Set(words.filter((k) => t.includes(k))).size;
}

/**
 * Passt ein über die Volltextsuche gefundener Artikel zur Kategorie? Die Qualitätssuche
 * findet auch Artikel, die das Suchwort nur nebenbei erwähnen (z. B. „Bundestagswahl 2005“
 * bei „Rekord“). Verlangt wird deshalb, dass Titel oder Einleitung selbst zum Thema passen.
 */
export function fitsCategory(text, cat, categories = DEFAULT_CATEGORIES) {
  if (cat.core && !cat.core.test(text)) return false;   // Kernbegriff der Kategorie muss vorkommen
  const own = relevance(text, cat);
  return own >= 4 || (own >= 1 && classifyText(text, categories) === cat.slug);
}
