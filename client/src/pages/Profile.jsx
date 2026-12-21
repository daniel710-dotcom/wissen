import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from '../components/Icon.jsx';
import { PageHeader } from '../components/bits.jsx';

export default function Profile() {
  const { user, loadMe, setTheme, showToast } = useApp();
  const { hash } = useLocation();
  const [stats, setStats] = useState(null);
  const [editName, setEditName] = useState(null);

  useEffect(() => { api.get('/me/stats').then(setStats).catch(() => {}); }, []);
  useEffect(() => { if (hash) setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 200); }, [hash]);

  const saveName = async (e) => {
    e.preventDefault();
    if (!editName?.trim()) return;
    await api.patch('/me', { name: editName });
    await loadMe();
    setEditName(null);
    showToast('Name gespeichert');
  };

  return (
    <div className="page">
      <PageHeader title="Profil" />
      <section className="profile-head">
        <span className="avatar big">{user.name[0].toUpperCase()}</span>
        {editName === null ? (
          <div>
            <h2>{user.name}</h2>
            <button className="link-btn" onClick={() => setEditName(user.name)}><Icon name="edit" size={15} /> Name ändern</button>
          </div>
        ) : (
          <form className="row-gap grow" onSubmit={saveName}>
            <input className="input grow" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={40} autoFocus />
            <button className="btn primary small">Speichern</button>
          </form>
        )}
      </section>
      {stats && (
        <div className="stats">
          <div><strong>{stats.read || 0}</strong><span>gelesen</span></div>
          <div><strong>{stats.saved || 0}</strong><span>gemerkt</span></div>
          <div><strong>{stats.liked || 0}</strong><span>Likes</span></div>
          <div><strong>{stats.own || 0}</strong><span>eigene</span></div>
        </div>
      )}

      <section className="card">
        <h3>Darstellung</h3>
        <div className="segmented">
          {[['dark', 'moon', 'Dunkel'], ['light', 'sun', 'Hell'], ['system', 'sparkle', 'System']].map(([v, ic, l]) => (
            <button key={v} className={user.theme === v ? 'on' : ''} onClick={() => setTheme(v)}><Icon name={ic} size={17} /> {l}</button>
          ))}
        </div>
      </section>

      <Interests />
      <Sources />
      <CategoryManager />
      <Backup />
      <p className="muted small center pad">WISSEN 0.2 · Version vom {__BUILD__} · Inhalte aus Wikipedia, Wikidata, NASA und idw · keine KI-generierten Texte · deine Daten bleiben auf diesem Gerät</p>
    </div>
  );
}

function Interests() {
  const { categories, showToast } = useApp();
  const [picked, setPicked] = useState(null);
  useEffect(() => { api.get('/me/interests').then((ids) => setPicked(new Set(ids))); }, []);
  const toggle = async (id) => {
    const n = new Set(picked);
    n.has(id) ? n.delete(id) : n.add(id);
    setPicked(n);
    try { await api.put('/me/interests', { categoryIds: [...n] }); } catch (e) { showToast(e.message, 'error'); }
  };
  if (!picked) return null;
  return (
    <section className="card">
      <h3>Meine Interessen</h3>
      <p className="muted small">Ausgewählte Themen erscheinen im Feed häufiger. Was du likest und merkst, fließt zusätzlich ein.</p>
      <div className="chip-wrap">
        {categories.filter((c) => c.active).map((c) => (
          <button key={c.id} className={`chip toggle ${picked.has(c.id) ? 'on' : ''}`} style={{ '--cat': c.color }} onClick={() => toggle(c.id)}>
            {c.icon} {c.name}
          </button>
        ))}
      </div>
    </section>
  );
}

const SOURCES = [
  { key: 'wikipedia', icon: 'globe', name: 'Wikipedia (Deutsch)', text: 'Bevorzugt Artikel mit dem Prädikat „exzellent“ oder „lesenswert“, die die Community geprüft hat. Originaltext unter CC BY-SA 4.0, Bilder von Wikimedia Commons mit Urheber und Lizenz.' },
  { key: 'wikidata', icon: 'sparkle', name: 'Wikidata', text: 'Fakten wie Entdeckungsjahr, Masse oder Einwohnerzahl. Nur Angaben mit eigenem Beleg, nicht bloß aus Wikipedia kopiert.' },
  { key: 'nasa', icon: 'rocket', name: 'NASA', text: 'Astronomy Picture of the Day und NASA-Bildarchiv. Nur gemeinfreie Bilder, Texte auf Englisch.' },
  { key: 'idw', icon: 'flask', name: 'idw – Informationsdienst Wissenschaft', text: 'Aktuelle Pressemitteilungen deutscher Hochschulen und Institute. Nur Überschrift und Kurzfassung, mit Link zur ganzen Meldung. Werden nach 60 Tagen entfernt.' },
];

function Sources() {
  const { showToast, loadCategories } = useApp();
  const [st, setSt] = useState(null);
  const [log, setLog] = useState(null);
  const load = () => api.get('/import/status').then(setSt).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!st?.running) return;
    const t = setInterval(() => load().then(loadCategories), 2500);
    return () => clearInterval(t);
  }, [st?.running, loadCategories]);

  if (!st) return null;
  const c = st.catalog;
  const counts = { wikipedia: c.counts.wikipedia || 0, nasa: (c.counts['nasa-apod'] || 0) + (c.counts.nasa || 0), idw: c.counts.idw || 0 };
  const run = async () => { await api.post('/import/run', {}); showToast('Katalog wird aktualisiert'); load(); };

  return (
    <section className="card" id="quellen">
      <h3>Wissensquellen</h3>
      <p className="muted small">
        {c.missing ? 'Der gemeinsame Wissenskatalog wird gerade erstellt.' : <>Gemeinsamer Katalog: <strong>{c.total}</strong> Beiträge{c.generatedAt ? `, aktualisiert am ${new Date(c.generatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}. Er wächst jeden Tag automatisch.</>}
        {st.localImports > 0 && <> Dazu {st.localImports} Artikel, die du selbst übernommen hast.</>}
      </p>
      {SOURCES.map((s) => (
        <div className="source-item" key={s.key}>
          <span className="source-icon"><Icon name={s.icon} size={18} /></span>
          <div className="grow">
            <strong>{s.name}</strong>
            <p className="muted small">{s.text}</p>
          </div>
          {counts[s.key] !== undefined && <span className="chip on-chip">{counts[s.key]}</span>}
        </div>
      ))}
      <div className="import-status">
        <span>{st.running ? <>⏳ Lädt{st.current ? ` · ${st.current}` : ''} · {st.imported} neu</> : 'Neue Beiträge kommen täglich. Eigene Kategorien füllt die App direkt aus Wikipedia.'}</span>
        <button className="btn small" onClick={run} disabled={st.running}><Icon name="refresh" size={16} /> Aktualisieren</button>
      </div>
      {st.lastError && <p className="error-text small">Letzter Fehler: {st.lastError}</p>}
      <button className="link-btn" onClick={() => (log ? setLog(null) : api.get('/import/log').then(setLog))}>{log ? 'Protokoll ausblenden' : 'Protokoll eigener Importe'}</button>
      {log && (
        <ul className="log">
          {log.map((l, i) => <li key={i}><span className={`dot ${l.status}`} />{l.item_key} <span className="muted">· {l.status}{l.message ? ` – ${l.message}` : ''}</span></li>)}
          {!log.length && <li className="muted">Noch keine Einträge</li>}
        </ul>
      )}
    </section>
  );
}

function CategoryManager() {
  const { categories, loadCategories, showToast } = useApp();
  const [editing, setEditing] = useState(null);

  const save = async (c) => {
    try {
      if (c.id) await api.patch(`/categories/${c.id}`, c);
      else { await api.post('/categories', c); showToast('Kategorie angelegt – passende Wikipedia-Artikel werden geladen'); }
      await loadCategories();
      setEditing(null);
    } catch (e) { showToast(e.message, 'error'); }
  };
  const remove = async (c) => {
    if (!confirm(`Kategorie „${c.name}“ löschen? Beiträge bleiben erhalten, aber ohne Kategorie.`)) return;
    await api.del(`/categories/${c.id}`);
    await loadCategories();
    setEditing(null);
  };

  return (
    <section className="card" id="kategorien">
      <div className="card-head">
        <h3>Kategorien verwalten</h3>
        <button className="btn small" onClick={() => setEditing({ name: '', icon: '✨', color: '#7c5cff', active: true, wikiCategories: [], seedTitles: [] })}><Icon name="plus" size={16} /> Neu</button>
      </div>
      {editing && !editing.id && <CategoryForm cat={editing} onSave={save} onCancel={() => setEditing(null)} />}
      <ul className="cat-list">
        {categories.map((c) => (
          <li key={c.id}>
            {editing?.id === c.id ? <CategoryForm cat={editing} onSave={save} onCancel={() => setEditing(null)} onDelete={() => remove(c)} /> : (
              <button className="cat-row" onClick={() => setEditing(c)}>
                <span className="cat-dot" style={{ background: c.color }}>{c.icon}</span>
                <span className="grow">{c.name} {!c.active && <span className="muted small">(ausgeblendet)</span>}{!c.builtIn && <span className="muted small"> · eigene</span>}</span>
                <span className="muted small">{c.postCount}</span>
                <Icon name="chevron" size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CategoryForm({ cat, onSave, onCancel, onDelete }) {
  const [c, setC] = useState({ ...cat, wiki: (cat.wikiCategories || []).join('\n'), seeds: (cat.seedTitles || []).join('\n') });
  const set = (k) => (e) => setC((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const submit = (e) => {
    e.preventDefault();
    onSave({ id: c.id, name: c.name, icon: c.icon, color: c.color, active: c.active,
      wikiCategories: c.wiki.split('\n').map((s) => s.trim()).filter(Boolean), seedTitles: c.seeds.split('\n').map((s) => s.trim()).filter(Boolean) });
  };
  return (
    <form className="cat-form" onSubmit={submit}>
      <div className="row-gap">
        <input className="input icon-input" value={c.icon} onChange={set('icon')} maxLength={8} aria-label="Symbol (Emoji)" />
        <input className="input grow" value={c.name} onChange={set('name')} placeholder="Name, z. B. Musik" required />
        <input type="color" className="color-input" value={c.color} onChange={set('color')} aria-label="Farbe" />
      </div>
      <label className="check"><input type="checkbox" checked={c.active} onChange={set('active')} /> Im Feed anzeigen</label>
      {c.builtIn ? (
        <p className="muted small">Standard-Kategorie: Ihre Beiträge kommen aus dem gemeinsamen Katalog. Name, Symbol und Farbe kannst du hier für dich anpassen.</p>
      ) : (
        <>
          <p className="muted small">Die App sucht automatisch ausgezeichnete Wikipedia-Artikel zum Namen der Kategorie. Zusätzlich kannst du angeben:</p>
          <label className="field"><span>Bestimmte Wikipedia-Artikel (einer pro Zeile)</span>
            <textarea className="input" rows={3} value={c.seeds} onChange={set('seeds')} placeholder={'z. B. Violine\nJohann Sebastian Bach'} /></label>
          <label className="field"><span>Wikipedia-Kategorien (eine pro Zeile)</span>
            <textarea className="input" rows={2} value={c.wiki} onChange={set('wiki')} placeholder="z. B. Musikinstrument" /></label>
        </>
      )}
      <div className="row-gap end">
        {onDelete && <button type="button" className="btn ghost danger small" onClick={onDelete}><Icon name="trash" size={16} /> Löschen</button>}
        <button type="button" className="btn ghost small" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary small">Speichern</button>
      </div>
    </form>
  );
}

function Backup() {
  const { showToast } = useApp();
  const fileRef = useRef();
  const exportData = async () => {
    const data = await api.get('/backup');
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `wissen-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    showToast('Sicherung heruntergeladen');
  };
  const importData = async (file) => {
    if (!file) return;
    if (!confirm('Sicherung wiederherstellen? Die aktuellen Daten auf diesem Gerät werden ersetzt.')) return;
    try {
      const r = await api.post('/backup', JSON.parse(await file.text()));
      showToast(`Wiederhergestellt (${r.posts} Beiträge)`);
      setTimeout(() => location.reload(), 800);
    } catch (e) { showToast(e.message || 'Datei konnte nicht gelesen werden', 'error'); }
  };
  return (
    <section className="card" id="sicherung">
      <h3>Sicherung</h3>
      <p className="muted small">Likes, Gespeichertes, Interessen, Kategorien und eigene Beiträge (mit Bildern) liegen nur auf diesem Gerät. Mit einer Sicherungsdatei nimmst du sie auf ein neues Handy mit.</p>
      <div className="row-gap">
        <button className="btn small" onClick={exportData}><Icon name="download" size={16} /> Sicherung speichern</button>
        <button className="btn ghost small" onClick={() => fileRef.current.click()}><Icon name="upload" size={16} /> Wiederherstellen</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => importData(e.target.files[0])} />
      </div>
    </section>
  );
}
