# WISSEN – Social Media, aber zum Lernen

Ein vertikaler Wissensfeed im Stil von TikTok/Instagram – mit echten Inhalten aus nachvollziehbaren Quellen
statt Unterhaltung. **Keine KI, kein Server, kein Konto, keine Kosten.** Die App läuft als Web-App auf
GitHub Pages und lässt sich auf dem Handy wie eine normale App installieren.

**App öffnen:** https://daniel710-dotcom.github.io/wissen/

## So funktioniert es

```
GitHub Action (täglich)                     GitHub Pages                     Dein Handy
┌──────────────────────────┐               ┌──────────────┐                 ┌──────────────────────────┐
│ catalog/build.mjs        │  Katalog-     │ App +        │  lädt           │ Feed, Suche, Detail      │
│  Wikipedia (geprüfte     │──JSON-Dateien▶│ Wissens-     │────────────────▶│ Likes, Gespeichert,      │
│  Artikel) + Wikidata +   │               │ katalog      │                 │ eigene Beiträge          │
│  NASA + idw              │               └──────────────┘                 │ → im Browser (IndexedDB) │
└──────────────────────────┘                                                └──────────────────────────┘
```

* **Wissenskatalog** – für alle gleich. Eine GitHub Action holt jeden Tag neue Beiträge und veröffentlicht sie.
  Beim ersten Lauf rund 25 pro Kategorie (~300), danach täglich 5 pro Kategorie dazu (~60 pro Tag) plus
  NASA-Bilder und aktuelle Forschungsmeldungen.
* **Persönliches** – Likes, Gespeichertes, Interessen, eigene Kategorien und eigene Beiträge (mit Bildern)
  liegen im Browser des jeweiligen Geräts. Unter *Profil → Sicherung* lässt sich alles exportieren und auf
  einem anderen Gerät wiederherstellen.
* **Offline** – einmal geladene Beiträge und Bilder funktionieren auch ohne Netz.

## Quellen – und wie Fehler vermieden werden

| Quelle | Was | Qualitätssicherung |
|---|---|---|
| **Wikipedia (de)** | Originaltext (CC BY-SA 4.0), Bilder von Wikimedia Commons | Bevorzugt Artikel mit dem Prädikat **„exzellent“ / „lesenswert“** – von der Community in einem Review-Verfahren geprüft (Abzeichen im Beitrag). Kurze Stubs (< 15 kB) werden ausgefiltert. Jeder Beitrag verlinkt die im Artikel zitierten Originalquellen. |
| **Wikidata** | Fakten-Box „Auf einen Blick“ (Entdeckung, Masse, Einwohner …) | Nur Angaben mit **eigenem Beleg** – Daten, die bloß aus Wikipedia kopiert wurden, fallen weg. Jeder Fakt verlinkt seinen Beleg. |
| **NASA** | Astronomy Picture of the Day, NASA-Bildarchiv | Nur gemeinfreie NASA-Bilder; Texte auf Englisch (EN-Kennzeichnung). |
| **idw** | Pressemitteilungen deutscher Hochschulen & Institute | Nur Überschrift + Kurzfassung mit Link zur vollständigen Meldung; als „Pressemitteilung“ gekennzeichnet; nach 60 Tagen entfernt. |
| **Wikipedia – „Schon gewusst?“** | Einzelne kuriose Fakten im Feed (Ein-Satz-Karten) | Von Wikipedia-Autor:innen für die Hauptseite geschrieben und geprüft (CC BY-SA). Jeder Fakt führt zum zugehörigen Artikel. |
| **Wikidata-Quiz** | Allgemeinwissensfragen („Hauptstadt von …?“, „Wer komponierte …?“) | Feste Fragevorlagen, Antworten direkt aus Wikidata (CC0). Mehrdeutige Antworten werden verworfen. Keine KI. |

Nichts davon wird umgeschrieben oder von einer KI erzeugt.

## Einrichten auf GitHub (einmalig)

1. **Settings → Pages → Build and deployment → Source: „GitHub Actions“** auswählen.
2. Optional, für mehr NASA-Inhalte: kostenlosen Schlüssel auf https://api.nasa.gov holen und unter
   **Settings → Secrets and variables → Actions** als `NASA_API_KEY` speichern (sonst wird `DEMO_KEY` genutzt).
3. **Actions → „Katalog & App“ → Run workflow**. Der erste Lauf dauert 15–40 Minuten.
   Danach ist die App unter **https://daniel710-dotcom.github.io/wissen/** erreichbar und aktualisiert sich täglich.

**Aufs Handy:** Adresse im Browser öffnen → *Teilen → Zum Home-Bildschirm* (iPhone) bzw. *Menü → App installieren* (Android).

## Lokal entwickeln

```bash
npm install                      # Abhängigkeiten
CATALOG_INITIAL=3 npm run catalog   # kleiner Test-Katalog nach client/public/catalog
npm run dev                      # http://localhost:5173
npm run build && npm run preview # Produktions-Build auf http://localhost:4173
npm test                         # Browser-Test aller Hauptfunktionen (braucht Playwright)
```

## Technik

| Teil | Wahl | Warum |
|---|---|---|
| App | React 19 + Vite, eigenes CSS, PWA (Service Worker) | schnell, installierbar, offline nutzbar |
| Scrollen | CSS Scroll-Snap + IntersectionObserver | nativ flüssig auf allen Handys |
| Speicher | IndexedDB im Browser | dauerhaft, kein Server nötig, Bilder als Blob |
| Katalog | statische JSON-Dateien (`index.json` + `posts/<id>.json`) | blitzschnell über GitHub Pages / CDN |
| Katalog-Builder | Node-Skript in einer GitHub Action, Branch `katalog` | kostenlos, täglich, Historie von `main` bleibt schlank |
| Quellen | `shared/wikipedia.js`, `shared/wikidata.js`, `catalog/sources/` | neue Quelle = neue Datei mit gleichem Format |

```
shared/categories.js   Kategorien, Suchbegriffe, Startartikel (hier Inhalte steuern)
shared/wikipedia.js    Wikipedia-Abruf (Browser + Node)
shared/wikidata.js     Belegte Fakten
catalog/build.mjs      Katalog-Builder;  catalog/sources/  NASA, idw, Schon gewusst, Quiz
client/src/lib/local/  Datenschicht im Browser (Feed-Ranking, Speicher, Import)
client/src/            Oberfläche
.github/workflows/     Tägliche Aktualisierung + Veröffentlichung
```

## Grenzen (Version 0.2)

* Persönliche Daten sind pro Gerät. Freunde sehen deine eigenen Beiträge nicht (dafür bräuchte es einen Server).
* Löscht man die Browserdaten, sind Likes und eigene Beiträge weg → regelmäßig *Sicherung speichern*.
* Noch nicht umgesetzt: Kommentare, Benachrichtigungen, Volltextsuche im Detailtext.
