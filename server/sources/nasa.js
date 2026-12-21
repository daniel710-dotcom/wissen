// NASA Astronomy Picture of the Day (APOD) – optionale Quelle, standardmäßig AUS.
// Texte sind auf Englisch. Es werden nur Einträge ohne "copyright"-Feld importiert,
// d.h. gemeinfreie NASA-Bilder; Fremdbilder mit Urheberrecht werden übersprungen.

export async function fetchApod({ apiKey = 'DEMO_KEY', count = 5 } = {}) {
  const res = await fetch(`https://api.nasa.gov/planetary/apod?api_key=${encodeURIComponent(apiKey)}&count=${count}&thumbs=true`);
  if (!res.ok) throw new Error(`NASA API HTTP ${res.status}`);
  const items = await res.json();
  return items
    .filter((i) => i.media_type === 'image' && !i.copyright && i.explanation)
    .map((i) => {
      const page = `https://apod.nasa.gov/apod/ap${i.date.slice(2).replace(/-/g, '')}.html`;
      const firstSentence = i.explanation.match(/^.*?[.!?](\s|$)/)?.[0] || i.explanation.slice(0, 200);
      return {
        sourceKey: `nasa-apod:${i.date}`,
        title: i.title,
        teaser: firstSentence.trim(),
        body: i.explanation,
        truncated: false,
        imageUrl: i.url,
        imageCredit: { author: 'NASA', license: 'Gemeinfrei (NASA)', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', sourceUrl: page },
        gallery: [],
        sourceName: 'NASA APOD',
        sourceUrl: page,
        license: 'NASA – Astronomy Picture of the Day',
        licenseUrl: 'https://apod.nasa.gov/apod/lib/about_apod.html',
        language: 'en',
        sources: [
          { label: `NASA APOD vom ${i.date}`, url: page },
          { label: 'Original-Bild (hohe Auflösung)', url: i.hdurl || i.url },
        ],
      };
    });
}
