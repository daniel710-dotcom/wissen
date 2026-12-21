// Start-Kategorien. "wiki" = Wikipedia-Kategorien, aus denen der Auto-Import neue Artikel
// entdeckt; "seeds" = Artikeltitel, mit denen der Feed beim ersten Start gefüllt wird.
// Das sind nur Verweise auf Artikel – die Inhalte selbst kommen beim Import aus Wikipedia.
// Alles lässt sich später in der App unter Profil → Kategorien ändern.
export const DEFAULT_CATEGORIES = [
  {
    slug: 'wissenschaft', name: 'Wissenschaft', icon: '🔬', color: '#4f8cff',
    wiki: ['Physik', 'Chemie', 'Quantenphysik'],
    seeds: ['Quantenverschränkung', 'Entropie', 'Supraleiter', 'Doppelspaltexperiment', 'Radioaktivität', 'Higgs-Boson', 'Periodensystem', 'Relativitätstheorie'],
  },
  {
    slug: 'psychologie', name: 'Psychologie', icon: '🧠', color: '#c86bff',
    wiki: ['Kognitive Verzerrung', 'Sozialpsychologie', 'Gedächtnis'],
    seeds: ['Dunning-Kruger-Effekt', 'Bestätigungsfehler', 'Milgram-Experiment', 'Stanford-Prison-Experiment', 'Flow (Psychologie)', 'Placebo', 'Kognitive Dissonanz', 'Marshmallow-Test'],
  },
  {
    slug: 'geschichte', name: 'Geschichte', icon: '🏛️', color: '#d9a441',
    wiki: ['Antike', 'Archäologischer Fund'],
    seeds: ['Pompeji', 'Terrakotta-Armee', 'Bibliothek von Alexandria', 'Stonehenge', 'Mechanismus von Antikythera', 'Chinesische Mauer', 'Rosetta-Stein', 'Göbekli Tepe'],
  },
  {
    slug: 'technologie', name: 'Technologie', icon: '💡', color: '#22c3a6',
    wiki: ['Erfindung', 'Computer'],
    seeds: ['Transistor', 'Internet', 'Enigma (Maschine)', 'Lithium-Ionen-Akkumulator', 'Global Positioning System', 'Quantencomputer', 'Blockchain', 'Buchdruck'],
  },
  {
    slug: 'weltraum', name: 'Weltraum', icon: '🪐', color: '#7c5cff',
    wiki: ['Schwarzes Loch', 'Planet des Sonnensystems', 'Raumsonde'],
    seeds: ['Schwarzes Loch', 'Neutronenstern', 'Voyager 1', 'James-Webb-Weltraumteleskop', 'Dunkle Materie', 'Saturn (Planet)', 'Urknall', 'Mars (Planet)'],
  },
  {
    slug: 'natur', name: 'Natur & Tiere', icon: '🌿', color: '#3fbf5f',
    wiki: ['Wale', 'Kopffüßer', 'Bienen'],
    seeds: ['Bärtierchen', 'Gewöhnlicher Krake', 'Pando (Baum)', 'Blauwal', 'Axolotl', 'Honigbiene', 'Mammutbaum', 'Biolumineszenz'],
  },
  {
    slug: 'koerper', name: 'Menschlicher Körper', icon: '🫀', color: '#ff5c7a',
    wiki: ['Organ (Anatomie)', 'Sinnesorgan'],
    seeds: ['Darmflora', 'Menschliches Gehirn', 'Herz', 'Schlaf', 'Immunsystem', 'Auge', 'Neuroplastizität', 'Haut'],
  },
  {
    slug: 'wirtschaft', name: 'Wirtschaft & Finanzen', icon: '📈', color: '#f0b429',
    wiki: ['Wirtschaftskrise', 'Ökonomisches Konzept'],
    seeds: ['Tulpenmanie', 'Inflation', 'Zinseszins', 'Hyperinflation', 'Gefangenendilemma', 'Opportunitätskosten', 'Börse', 'Weltwirtschaftskrise'],
  },
  {
    slug: 'philosophie', name: 'Philosophie', icon: '🤔', color: '#9b8cff',
    wiki: ['Gedankenexperiment', 'Paradoxon'],
    seeds: ['Höhlengleichnis', 'Schiff des Theseus', 'Trolley-Problem', 'Stoa', 'Kategorischer Imperativ', 'Ockhams Rasiermesser', 'Gehirn im Tank', 'Existenzialismus'],
  },
  {
    slug: 'geografie', name: 'Geografie', icon: '🌍', color: '#2bb3e0',
    wiki: ['Vulkan', 'Wüste'],
    seeds: ['Marianengraben', 'Atacama-Wüste', 'Mount Everest', 'Amazonas-Regenwald', 'Island', 'Sahara', 'Great Barrier Reef', 'Plattentektonik'],
  },
  {
    slug: 'allgemeinwissen', name: 'Allgemeinwissen', icon: '📚', color: '#8a94a6',
    wiki: ['Zeitmessung', 'Schrift'],
    seeds: ['Gregorianischer Kalender', 'Olympische Spiele', 'Alphabet', 'Kaffee', 'Schach', 'Leuchtturm', 'Papier', 'Kompass'],
  },
  {
    slug: 'kurios', name: 'Kuriose Fakten', icon: '🤯', color: '#ff7a3d',
    wiki: ['Paradoxon'],
    seeds: ['Mpemba-Effekt', 'Geburtstagsparadoxon', 'Turritopsis dohrnii', 'Emu-Krieg', 'Tanzwut', 'Wow!-Signal', 'Fermi-Paradoxon', 'Mondtäuschung'],
  },
];
