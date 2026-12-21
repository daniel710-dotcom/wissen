# WISSEN – Social Media, aber zum Lernen

Ein vertikaler Wissensfeed im Stil von TikTok/Instagram – mit echten Inhalten aus nachvollziehbaren Quellen
statt Unterhaltung. Läuft komplett eigenständig: **keine KI, keine kostenpflichtigen Dienste, kein Konto nötig.**

## Schnellstart (lokal)

Voraussetzung: **Node.js 22.13 oder neuer** (https://nodejs.org).

```bash
npm install          # installiert Server- und Frontend-Abhängigkeiten
npm run build        # baut das Frontend
npm start            # startet die App auf http://localhost:3001
```

Beim ersten Start legt die App die Datenbank in `data/` an und lädt automatisch rund 36 Wissensbeiträge aus
Wikipedia (je 3 pro Kategorie). Das dauert ein bis zwei Minuten. Der Feed füllt sich, während du schon scrollst.

**Entwicklungsmodus** mit Live-Reload: `npm run dev` und dann http://localhost:5173 öffnen.

**Auf dem Handy testen:** Handy und Computer im selben WLAN, dann `http://<IP-deines-Computers>:3001` öffnen.
Über „Zum Home-Bildschirm hinzufügen“ startet die App im Vollbild wie eine normale App.

## Funktionen

| Bereich | Was geht |
|---|---|
| **Entdecken** | Vertikaler Vollbild-Feed, Wischen, Doppeltipp = Like, Merken, Teilen, Pfeiltasten am Desktop |
| **Detailansicht** | Großes Bild, Abschnitte, Bildergalerie mit Bildunterschriften, Kurzfakten, Quellenliste, Lizenzhinweis, verwandte Beiträge |
| **Kategorien** | 12 Startkategorien, Suche, Feed pro Kategorie; Kategorien anlegen/bearbeiten/ausblenden/löschen (Profil) |
| **Gespeichert** | Gemerkte und gelikte Beiträge |
| **Eigene Beiträge** | Erstellen, Bearbeiten, Löschen mit Bild-Upload, Formatierung, Kurzfakten und Quellen; Wikipedia-Artikel per Titel/Link übernehmen |
| **Profil** | Mehrere Profile (für Freunde), Interessen, Dunkel/Hell/System, Statistik, Wissensquellen & Import-Steuerung |
| **Personalisierung** | Feed nach Interessen + Likes sortiert; gesehene/gelesene Beiträge rutschen nach hinten; max. 2× dieselbe Kategorie in Folge |

## Woher kommt das Wissen?

* **Wikipedia (Deutsch)** – Texte werden im Original übernommen (Lizenz CC BY-SA 4.0), nur Literatur-/Linklisten
  werden weggelassen und lange Artikel gekürzt (als Auszug gekennzeichnet). Teaser = Original-Einleitung.
  Jeder Beitrag verlinkt den Artikel, die Versionsgeschichte (Autor:innen) und die im Artikel zitierten Quellen.
* **Bilder** von Wikimedia Commons mit Urheber, Lizenz und Link – im Feed und in der Detailansicht.
* **NASA APOD** (optional, im Profil einschalten) – nur gemeinfreie NASA-Bilder, Texte auf Englisch.
* **Eigene Beiträge** – mit eigenen Quellenangaben.

Es gibt **keine** KI-Zusammenfassungen und keine generierten Texte. Welche Artikel importiert werden, steuerst du
pro Kategorie im Profil: über Wikipedia-Kategorien (automatische Entdeckung ausführlicher Artikel ≥ 15 kB) und
über feste Artikeltitel. Gelöschte Importe werden nicht erneut geholt.

## Technik

| Teil | Wahl | Warum |
|---|---|---|
| Frontend | React 19 + Vite, eigenes CSS | schnell, verbreitet, gut wartbar; keine UI-Bibliothek nötig |
| Scrollen | CSS Scroll-Snap + IntersectionObserver | nativ flüssig auf allen Handys, kein Ruckeln |
| Backend | Node.js + Express | ein einziger Prozess liefert API und App aus |
| Datenbank | SQLite (in Node eingebaut, `node:sqlite`) | eine Datei, kein DB-Server, versionierte Migrationen |
| Bilder | Upload → `sharp` → WebP (max. 1440 px) in `data/uploads/` | klein & schnell; Wikimedia-Bilder werden direkt von Wikimedia geladen |
| Quellen | Adapter in `server/sources/` | neue Quellen = neue Datei mit gleichem Rückgabeformat |

```
server/
  index.js            Start, statische Auslieferung
  api.js              REST-API (Feed, Beiträge, Profile, Kategorien, Import)
  db.js               Schema, Migrationen, Einstellungen
  importer.js         Auto-Import (Erststart, alle 6 h, wenn neue Beiträge knapp werden)
  sources/wikipedia.js, sources/nasa.js
client/src/
  components/Feed.jsx Der vertikale Feed
  pages/…             Detail, Kategorien, Gespeichert, Eigene, Editor, Profil, Willkommen
tests/e2e.mjs         Browser-Test aller Hauptfunktionen
```

## Online stellen

Alles, was dauerhaft ist, liegt in **`data/`** (Datenbank + hochgeladene Bilder). Sichern = diesen Ordner kopieren.

* **Docker** (z. B. auf einem kleinen VPS, Raspberry Pi, Synology):
  `docker build -t wissen . && docker run -d -p 3001:3001 -v wissen-data:/app/data -e APP_PASSWORD=geheim wissen`
* **Render / Railway / Fly.io**: Dockerfile verwenden und ein persistentes Volume auf `/app/data` hängen.
* Nicht geeignet: rein serverlose Hosts wie Vercel/Netlify (dort gibt es kein dauerhaftes Dateisystem für SQLite).

### Umgebungsvariablen

| Variable | Bedeutung |
|---|---|
| `PORT` | Port (Standard 3001) |
| `DATA_DIR` | Ort für Datenbank und Bilder (Standard `./data`) |
| `APP_PASSWORD` | Wenn gesetzt, fragt die App einmalig nach diesem Passwort – empfohlen, sobald sie online ist |
| `WIKI_USER_AGENT` | Eigene Kennung für Wikimedia, idealerweise mit Kontakt-E-Mail (Wikimedia bittet darum) |
| `NO_IMPORT=1` | Automatischen Import beim Start abschalten |

Hinter einem Firmen-Proxy braucht Node `NODE_USE_ENV_PROXY=1`, damit `fetch` den Proxy nutzt.

## Hinweise & bekannte Grenzen (Version 0.1)

* Profile haben kein eigenes Passwort – gedacht für dich und ein paar Freunde. Schutz nach außen über `APP_PASSWORD`.
  Eigene Beiträge kann nur ihr:e Autor:in bearbeiten/löschen; importierte Beiträge darf jedes Profil entfernen.
* Wikimedia begrenzt die Anzahl der Anfragen pro IP. Der Importer wartet dann automatisch und versucht es erneut.
* Noch **nicht umgesetzt**: Kommentare, Benachrichtigungen, Offline-Modus, weitere Quellen
  (NASA Image Library, „Schon gewusst?“), Volltextsuche im Detailtext (die Suche durchsucht Titel und Teaser).
