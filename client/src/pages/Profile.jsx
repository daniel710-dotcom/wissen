import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from '../components/Icon.jsx';
import { PageHeader } from '../components/bits.jsx';

export default function Profile() {
  const { user, loadMe, setTheme } = useApp();
  const { hash } = useLocation();
  const [stats, setStats] = useState(null);

  useEffect(() => { api.get('/me/stats').then(setStats).catch(() => {}); }, []);
  useEffect(() => { if (hash) setTimeout(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }), 200); }, [hash]);

  const logout = async () => { await api.post('/logout'); await loadMe(); };

  return (
    <div className="page">
      <PageHeader title="Profil" />
      <section className="profile-head">
        <span className="avatar big">{user.name[0].toUpperCase()}</span>
        <div>
          <h2>{user.name}</h2>
          <button className="link-btn" onClick={logout}><Icon name="logout" size={16} /> Profil wechseln</button>
        </div>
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
      <p className="muted small center pad">WISSEN 0.1 · Inhalte aus Wikipedia (CC BY-SA 4.0) und eigenen Beiträgen · keine KI-generierten Texte</p>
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

function Sources() {
  const { showToast, loadCategories } = useApp();
  const [st, setSt] = useState(null);
  const [log, setLog] = useState(null);
  const load = () => api.get('/import/status').then(setSt).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!st?.running) return;
    const t = setInterval(() => load().then(loadCategories), 3000);
    return () => clearInterval(t);
  }, [st?.running, loadCategories]);

  if (!st) return null;
  const s = st.settings;
  const update = async (patch) => {
    try { const ns = await api.patch('/settings', patch); setSt((x) => ({ ...x, settings: ns })); }
    catch (e) { showToast(e.message, 'error'); }
  };
  const run = async () => { await api.post('/import/run', {}); showToast('Import gestartet'); load(); };

  return (
    <section className="card" id="quellen">
      <h3>Wissensquellen</h3>
      <div className="source-item">
        <div>
          <strong>Wikipedia ({s.wikipediaLang})</strong>
          <p className="muted small">Originaltexte unter CC BY-SA 4.0, Bilder von Wikimedia Commons mit Urheber- und Lizenzangabe. Aktiv.</p>
        </div>
        <span className="chip on-chip">aktiv</span>
      </div>
      <div className="source-item">
        <div>
          <strong>NASA – Astronomy Picture of the Day</strong>
          <p className="muted small">Nur gemeinfreie NASA-Bilder. Texte auf Englisch. Kostenloser Schlüssel (DEMO_KEY reicht für den Anfang, eigener Schlüssel auf api.nasa.gov).</p>
        </div>
        <Switch on={s.nasaEnabled} onChange={(v) => update({ nasaEnabled: v })} />
      </div>
      <div className="source-item">
        <div>
          <strong>Automatisch nachladen</strong>
          <p className="muted small">Holt alle 6 Stunden und wenn dir die neuen Beiträge ausgehen frische Artikel (je {s.importPerCategory} pro Kategorie).</p>
        </div>
        <Switch on={s.autoImport} onChange={(v) => update({ autoImport: v })} />
      </div>
      <div className="import-status">
        <span>{st.running ? <>⏳ Import läuft{st.current ? ` · ${st.current}` : ''} · {st.imported} neu</> : <>{st.totalImported} importierte Beiträge{st.finishedAt ? ` · zuletzt ${new Date(st.finishedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</>}</span>
        <button className="btn small" onClick={run} disabled={st.running}><Icon name="refresh" size={16} /> Jetzt importieren</button>
      </div>
      {st.lastError && <p className="error-text small">Letzter Fehler: {st.lastError}</p>}
      <button className="link-btn" onClick={() => (log ? setLog(null) : api.get('/import/log').then(setLog))}>{log ? 'Protokoll ausblenden' : 'Import-Protokoll anzeigen'}</button>
      {log && (
        <ul className="log">
          {log.map((l, i) => <li key={i}><span className={`dot ${l.status}`} />{l.item_key} <span className="muted">· {l.status}{l.message ? ` – ${l.message}` : ''}</span></li>)}
          {!log.length && <li className="muted">Noch keine Einträge</li>}
        </ul>
      )}
      <p className="muted small">Weitere Quellen (z. B. NASA Image Library, Wikimedia „Schon gewusst?“) sind <strong>noch nicht umgesetzt</strong> – die Architektur ist dafür vorbereitet (server/sources/).</p>
    </section>
  );
}

const Switch = ({ on, onChange }) => (
  <button className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch" aria-checked={on}><span /></button>
);

function CategoryManager() {
  const { categories, loadCategories, showToast } = useApp();
  const [editing, setEditing] = useState(null); // Kategorie-Objekt oder {} für neu

  const save = async (c) => {
    try {
      if (c.id) await api.patch(`/categories/${c.id}`, c); else await api.post('/categories', c);
      await loadCategories();
      setEditing(null);
      showToast('Kategorie gespeichert');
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
                <span className="grow">{c.name} {!c.active && <span className="muted small">(ausgeblendet)</span>}</span>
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
  const [c, setC] = useState({ ...cat, wiki: cat.wikiCategories.join('\n'), seeds: cat.seedTitles.join('\n') });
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
        <input className="input grow" value={c.name} onChange={set('name')} placeholder="Name" required />
        <input type="color" className="color-input" value={c.color} onChange={set('color')} aria-label="Farbe" />
      </div>
      <label className="check"><input type="checkbox" checked={c.active} onChange={set('active')} /> Im Feed anzeigen</label>
      <label className="field"><span>Wikipedia-Kategorien für den Auto-Import (eine pro Zeile)</span>
        <textarea className="input" rows={2} value={c.wiki} onChange={set('wiki')} placeholder="z. B. Astronomie" /></label>
      <label className="field"><span>Bestimmte Wikipedia-Artikel (eine pro Zeile)</span>
        <textarea className="input" rows={3} value={c.seeds} onChange={set('seeds')} placeholder="z. B. Schwarzes Loch" /></label>
      <div className="row-gap end">
        {onDelete && <button type="button" className="btn ghost danger small" onClick={onDelete}><Icon name="trash" size={16} /> Löschen</button>}
        <button type="button" className="btn ghost small" onClick={onCancel}>Abbrechen</button>
        <button className="btn primary small">Speichern</button>
      </div>
    </form>
  );
}
