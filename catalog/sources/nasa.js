// NASA-Quellen (Texte auf Englisch):
//  - Astronomy Picture of the Day (APOD): Bild + Erklärung von Astronom:innen. Nur Einträge OHNE
//    „copyright“-Feld werden übernommen, also gemeinfreie NASA-Bilder.
//  - NASA Image and Video Library: gemeinfreie Bilder der NASA-Zentren mit Beschreibung.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempt = 0) {
  const res = await fetch(url);
  if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(5000 * (attempt + 1)); return getJson(url, attempt + 1); }
  if (!res.ok) throw new Error(`NASA HTTP ${res.status}`);
  return res.json();
}

function firstSentences(text, max = 360) {
  const s = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+(\s|$)/g) || [text];
  let out = '';
  while (s.length && (out + s[0]).length <= max) out += s.shift();
  return (out || s[0] || text.slice(0, max)).trim();
}

/** APOD-Einträge im Datumsbereich [start, end] (YYYY-MM-DD). */
export async function fetchApod({ apiKey = 'DEMO_KEY', start, end }) {
  const items = await getJson(`https://api.nasa.gov/planetary/apod?api_key=${encodeURIComponent(apiKey)}&start_date=${start}&end_date=${end}&thumbs=true`);
  return (Array.isArray(items) ? items : [items])
    .filter((i) => i.media_type === 'image' && !i.copyright && i.explanation?.length > 200)
    .map((i) => {
      const page = `https://apod.nasa.gov/apod/ap${i.date.slice(2).replace(/-/g, '')}.html`;
      const teaser = firstSentences(i.explanation);
      return {
        id: `apod-${i.date}`,
        sourceType: 'nasa-apod',
        title: i.title,
        teaser,
        body: i.explanation.replace(/\s+/g, ' ').trim().slice(teaser.length).trim(),
        date: i.date,
        imageUrl: i.url,
        imageCredit: { author: 'NASA', license: 'Gemeinfrei (NASA)', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', sourceUrl: page },
        gallery: [], facts: [],
        sourceName: 'NASA – Astronomy Picture of the Day',
        sourceUrl: page,
        license: 'NASA, gemeinfrei; Text: APOD-Redaktion (Nemiroff & Bonnell)',
        licenseUrl: 'https://apod.nasa.gov/apod/lib/about_apod.html',
        language: 'en',
        sources: [
          { label: `NASA APOD vom ${i.date}`, url: page },
          { label: 'Bild in voller Auflösung', url: i.hdurl || i.url },
        ],
      };
    });
}

/** Gemeinfreie Bilder der NASA Image Library zu einem Suchbegriff. */
export async function fetchNasaLibrary(query, { pageSize = 30 } = {}) {
  const d = await getJson(`https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=image&page_size=${pageSize}`);
  return (d?.collection?.items || [])
    .map((it) => ({ data: it.data?.[0], img: it.links?.find((l) => l.render === 'image')?.href }))
    .filter(({ data, img }) => data && img && (data.description || '').length > 250 && !/copyright|©|courtesy of (?!nasa)/i.test(data.description + (data.photographer || '') + (data.secondary_creator || '')))
    .map(({ data, img }) => {
      const desc = data.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const teaser = firstSentences(desc);
      const page = `https://images.nasa.gov/details/${encodeURIComponent(data.nasa_id)}`;
      const credit = [data.center && `NASA/${data.center}`, data.photographer].filter(Boolean).join(', ') || 'NASA';
      return {
        id: `nasa-${data.nasa_id}`.replace(/[^\w-]/g, '_'),
        sourceType: 'nasa',
        title: data.title,
        teaser,
        body: desc.slice(teaser.length).trim(),
        date: (data.date_created || '').slice(0, 10),
        imageUrl: img.replace(/~(thumb|small)\./, '~medium.'),
        imageCredit: { author: credit, license: 'Gemeinfrei (NASA)', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', sourceUrl: page },
        gallery: [], facts: [],
        sourceName: 'NASA Image and Video Library',
        sourceUrl: page,
        license: 'NASA, gemeinfrei',
        licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
        language: 'en',
        sources: [{ label: `NASA-Bildarchiv: ${data.nasa_id}`, url: page }],
      };
    });
}
