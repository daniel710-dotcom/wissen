// End-to-End-Test: bedient die App wie ein Mensch auf dem Smartphone.
// Aufruf: npm run build && npm run preview, dann: node tests/e2e.mjs [http://localhost:4173] [screenshot-ordner]
import { createRequire } from 'node:module';
// Playwright: lokal (npm i -D playwright) oder global installiert (NODE_PATH)
const { chromium, devices } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.argv[2] || 'http://localhost:4173').replace(/\/$/, '');
const R = (route) => `${BASE}/#${route}`;
const OUT = process.argv[3] || 'tests/screenshots';
fs.mkdirSync(OUT, { recursive: true });

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy });
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|wikipedia.org.*CORS/.test(m.text()) && errors.push(m.text()));
const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const ok = (cond, msg) => { if (!cond) throw new Error('FEHLGESCHLAGEN: ' + msg); console.log('✓', msg); };
const name = 'Test' + Date.now().toString(36).slice(-4);

await page.goto(BASE);
await page.getByPlaceholder('Wie heißt du?').fill(name);
await shot('01-willkommen');
await page.getByRole('button', { name: "Los geht's", exact: true }).click();
await page.getByText('Was interessiert dich?').waitFor();
for (const c of ['Weltraum', 'Psychologie', 'Kuriose Fakten']) await page.locator('.interest', { hasText: c }).click();
await shot('02-interessen');
await page.getByRole('button', { name: /Los geht's \(3\)/ }).click();

// Feed
await page.locator('.feed-card[data-index="0"] :is(.feed-title, .feed-fact)').waitFor({ timeout: 20000 });
await page.waitForTimeout(1500);
await shot('03-feed');
const firstTitle = await page.locator('.feed-card[data-index="0"] :is(.feed-title, .feed-fact)').innerText();
ok(firstTitle.length > 2, `Feed zeigt einen Beitrag: „${firstTitle}“`);

// Ziehen zum Neuladen (ganz oben weiter nach unten ziehen)
const idsBefore = await page.locator('.feed-card[data-id]').evaluateAll((els) => els.slice(0, 3).map((e) => e.dataset.id));
await page.locator('.feed').evaluate(async (el) => {
  const t = (y) => [new Touch({ identifier: 1, target: el, clientX: 200, clientY: y })];
  const fire = (type, y) => el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : t(y), changedTouches: t(y), bubbles: true, cancelable: true }));
  fire('touchstart', 150);
  for (let y = 170; y <= 450; y += 20) { fire('touchmove', y); await new Promise((r) => setTimeout(r, 16)); }
});
await page.waitForTimeout(100);
ok(await page.locator('.ptr.ready').count() === 1, 'Ziehen ganz oben zeigt „Zum Neuladen loslassen“');
await shot('03b-neuladen');
await page.locator('.feed').evaluate((el) => el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [new Touch({ identifier: 1, target: el, clientX: 200, clientY: 450 })], bubbles: true })));
await page.locator('.ptr.spinning').waitFor({ timeout: 3000 });
await page.locator('.ptr').waitFor({ state: 'detached', timeout: 10000 });
const idsAfter = await page.locator('.feed-card[data-id]').evaluateAll((els) => els.slice(0, 3).map((e) => e.dataset.id));
ok(idsAfter.length > 0 && idsAfter.join() !== idsBefore.join(), 'Loslassen lädt den Feed neu (neue Beiträge oben)');

// Wischen
await page.locator('.feed').evaluate((el) => el.scrollBy({ top: el.clientHeight }));
await page.waitForTimeout(1200);
ok(await page.locator('.feed-card[data-index="1"].is-active').count() === 1, 'Wischen zeigt den nächsten Beitrag');
await shot('04-feed-2');

// Doppeltipp = Like
const card = page.locator('.feed-card[data-index="1"]');
await card.locator('.feed-shade').dblclick({ force: true, position: { x: 150, y: 250 } }).catch(() => {});
await card.dblclick({ position: { x: 180, y: 300 } });
await page.waitForTimeout(500);
ok(await card.locator('.rail-btn.on.like').count() === 1, 'Doppeltipp setzt „Gefällt mir“');

// Einzelfakt (Karte 1) und Quiz (Karte 2): Fakt öffnet die Detailseite mit Fakt-Kasten, Quiz zeigt die Antwort erst nach Tipp
const kinds = await page.locator('.feed-card[data-id]').evaluateAll((els) => els.slice(0, 8).map((e) => e.dataset.id.split('-')[0]));
ok(kinds.includes('sg') && kinds.includes('q'), `Feed mischt Fakten, Quizfragen und Artikel (${kinds.join(' ')})`);
const qi = kinds.indexOf('q');
await page.locator('.feed').evaluate((el, i) => el.scrollTo({ top: el.clientHeight * i }), qi);
await page.waitForTimeout(1000);
const quiz = page.locator(`.feed-card[data-index="${qi}"]`);
ok(await quiz.locator('.quiz-a').count() === 0, 'Quiz verdeckt die Antwort zuerst');
await quiz.getByRole('button', { name: 'Antwort zeigen' }).click();
await quiz.locator('.quiz-a').waitFor();
await page.waitForTimeout(500);
await shot('04b-quiz-antwort');
ok((await quiz.locator('.quiz-a').innerText()).length > 0, `Quiz zeigt nach Tipp die Antwort („${await quiz.locator('.quiz-a').innerText()}“)`);
const fi = kinds.indexOf('sg');
await page.locator('.feed').evaluate((el, i) => el.scrollTo({ top: el.clientHeight * i }), fi);
await page.waitForTimeout(1000);
await shot('04c-fakt');
await page.locator(`.feed-card[data-index="${fi}"] .more-btn`).click();
await page.locator('.fact-box').waitFor();
await page.waitForTimeout(1500);
await shot('04d-fakt-detail');
ok(await page.locator('.fact-box .fact-src a').count() > 0, 'Fakt-Detailseite zeigt den Fakt mit Quelle');
await page.getByLabel('Zurück').first().click();
await page.waitForTimeout(400);

// Speichern + Detail (ein ausführlicher Artikel)
const ai = kinds.findIndex((k) => k.startsWith('w'));
await page.locator('.feed').evaluate((el, i) => el.scrollTo({ top: el.clientHeight * i }), ai);
await page.waitForTimeout(1000);
const art = page.locator(`.feed-card[data-index="${ai}"]`);
await art.getByLabel('Speichern').click();
await art.getByRole('button', { name: /Mehr erfahren/ }).click();
await page.locator('.article-title').waitFor();
await page.waitForTimeout(900);
await shot('05-detail');
ok(await page.locator('.sources li').count() > 0, 'Detailseite zeigt Quellen');
ok(await page.locator('.license').count() === 1, 'Detailseite zeigt Lizenzhinweis');
await page.locator('.detail').evaluate((el) => el.scrollTo({ top: el.scrollHeight * 0.4 }));
await page.waitForTimeout(700);
await shot('06-detail-text');
await page.locator('.detail').evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
await page.waitForTimeout(700);
await shot('07-detail-quellen');
ok(await page.locator('.act.on.read').count() === 1, 'Beitrag wird beim Lesen automatisch als gelesen markiert');
await page.getByLabel('Zurück').first().click();
await page.waitForTimeout(400);
ok(await page.locator(`.feed-card[data-index="${ai}"].is-active`).count() === 1, 'Zurück zum Feed an derselben Stelle');

// „Kurz gesagt“ bei einem Wikipedia-Beitrag
const wikiId = await page.evaluate(async () => {
  const idx = await (await fetch('catalog/index.json')).json();
  for (const p of idx.posts.filter((x) => x.sourceType === 'wikipedia').slice(0, 15)) {
    const d = await (await fetch(`catalog/posts/${p.id}.json`)).json();
    if (/^## /m.test(d.body)) return p.id;
  }
  return null;
});
await page.goto(R(`/beitrag/${wikiId}`));
await page.locator('.summary').waitFor();
await page.waitForTimeout(700);
await page.locator('.summary').screenshot({ path: path.join(OUT, '07b-kurz-gesagt.png') });
ok(await page.locator('.summary .lead').count() === 1, 'Wikipedia-Beitrag zeigt „Kurz gesagt“');
await page.getByRole('button', { name: /Ganzen Artikel lesen/ }).click();
await page.waitForTimeout(1200);
ok(await page.locator('#ganzer-artikel').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight / 2; }), '„Ganzen Artikel lesen“ springt zum Artikel');
await page.goto(BASE);
await page.locator('.feed-card').first().waitFor();

// Kategorien
await page.getByRole('link', { name: 'Kategorien' }).click();
await page.locator('.cat-tile').first().waitFor();
await shot('08-kategorien');
const filled = page.locator('.cat-tile').filter({ hasNotText: /^0 Beiträge/ }).filter({ has: page.locator('.cat-count', { hasNotText: /^0 / }) }).first();
const catName = await filled.locator('.cat-name').innerText();
await filled.click();
await page.locator('.app > .feed-wrap .feed-card :is(.feed-title, .feed-fact)').first().waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
await shot('09-kategorie-feed');
ok((await page.locator('.app > .feed-wrap .feed-card[data-index="0"] .cat-chip').innerText()).includes(catName), `Kategorie-Feed filtert (${catName})`);
await page.goBack();
await page.getByPlaceholder('Beiträge durchsuchen …').fill(firstTitle.slice(0, 5));
await page.waitForTimeout(700);
ok(await page.locator('.tile').count() > 0, 'Suche findet Beiträge');

// Gespeichert
await page.getByRole('link', { name: 'Gespeichert' }).click();
await page.locator('.tile').first().waitFor();
await shot('10-gespeichert');
ok(await page.locator('.tile').count() === 1, 'Gespeicherter Beitrag erscheint unter „Gespeichert“');

// Eigenen Beitrag erstellen (mit Bild)
await page.getByRole('link', { name: 'Eigene' }).click();
await page.getByRole('link', { name: /Beitrag erstellen|Neu/ }).first().click();
const img = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'fixtures/sonne.png');
await page.locator('input[type=file]').setInputFiles(img);
await page.getByPlaceholder('Was passiert, wenn …?').fill('Warum die Sonne nicht einfach verbrennt');
await page.getByPlaceholder(/Ein bis zwei Sätze/).fill('Die Sonne „brennt“ gar nicht – sie verschmilzt Wasserstoff zu Helium. Ein Test-Beitrag aus dem automatischen Test.');
await page.locator('select').selectOption({ label: '🪐 Weltraum' });
await page.locator('textarea').nth(1).fill('## Kernfusion\n\nIm Kern der Sonne herrschen rund **15 Millionen Grad**.\n\n- Punkt eins\n- Punkt zwei');
await page.locator('textarea').nth(2).fill('Die Sonne ist etwa 4,6 Milliarden Jahre alt');
await page.getByPlaceholder(/Bezeichnung/).fill('NASA – Sun');
await page.getByPlaceholder('https://…', { exact: true }).fill('https://science.nasa.gov/sun/');
await shot('11-editor');
await page.getByRole('button', { name: 'Veröffentlichen' }).click();
await page.locator('.article-title', { hasText: 'Warum die Sonne' }).waitFor();
await page.waitForTimeout(600);
await shot('12-eigener-beitrag');
ok(await page.locator('.facts li').count() === 1, 'Eigener Beitrag zeigt Kurzfakten');
ok(await page.locator('.prose h2', { hasText: 'Kernfusion' }).count() === 1, 'Formatierung wird dargestellt');

// Bearbeiten
await page.getByLabel('Bearbeiten').click();
await page.getByPlaceholder('Was passiert, wenn …?').fill('Warum die Sonne nicht verbrennt (bearbeitet)');
await page.getByRole('button', { name: 'Speichern' }).click();
await page.locator('.article-title', { hasText: '(bearbeitet)' }).waitFor();
ok(true, 'Beitrag bearbeitet');

// Neu laden -> dauerhaft gespeichert?
await page.reload();
await page.goto(R('/meine'));
await page.locator('.tile', { hasText: '(bearbeitet)' }).waitFor();
await shot('13-eigene');
ok(true, 'Beitrag ist nach Neuladen noch da (dauerhaft im Browser gespeichert)');
ok(await page.locator('.tile img').count() >= 1, 'Hochgeladenes Bild ist nach Neuladen noch da');

// Profil & Hell-Modus
await page.getByRole('link', { name: 'Profil' }).click();
await page.locator('.stats').waitFor();
await shot('14-profil');
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Sicherung speichern' }).click()]);
const backup = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
ok(backup.app === 'WISSEN' && backup.posts.length === 1 && backup.posts[0].imageData?.startsWith('data:image'), 'Sicherung enthält eigenen Beitrag samt Bild');
await page.locator('#quellen').scrollIntoViewIfNeeded();
await shot('14b-quellen');
await page.getByRole('button', { name: 'Hell' }).click();
await page.waitForTimeout(300);
await shot('15-profil-hell');
await page.goto(R('/kategorien'));
await page.locator('.cat-tile').first().waitFor();
await shot('16-kategorien-hell');
await page.getByRole('link', { name: 'Gespeichert' }).click();
await page.locator('.tile').first().click();
await page.locator('.article-title').waitFor();
await page.waitForTimeout(800);
await shot('17-detail-hell');
await page.goto(R('/profil'));
await page.getByRole('button', { name: 'Dunkel' }).click();

// Löschen
await page.goto(R('/meine'));
page.once('dialog', (d) => d.accept());
await page.locator('.tile', { hasText: '(bearbeitet)' }).getByLabel('Löschen').click();
await page.waitForTimeout(600);
ok(await page.locator('.tile', { hasText: '(bearbeitet)' }).count() === 0, 'Beitrag gelöscht');

// Desktop-Ansicht
const desk = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const dp = await desk.newPage();
await dp.goto(BASE);
await dp.getByPlaceholder('Wie heißt du?').fill('Desktop');
await dp.getByRole('button', { name: "Los geht's", exact: true }).click();
await dp.getByRole('button', { name: 'Überspringen' }).click();
await dp.locator('.feed-card[data-index="0"] :is(.feed-title, .feed-fact)').waitFor();
await dp.waitForTimeout(1200);
await dp.screenshot({ path: path.join(OUT, '18-desktop.png') });

ok(errors.length === 0, `Keine JavaScript-Fehler${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
console.log('\nAlle Tests bestanden.');
