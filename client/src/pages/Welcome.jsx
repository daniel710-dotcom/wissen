import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from '../components/Icon.jsx';

export function PasswordGate() {
  const { loadMe, loadCategories } = useApp();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post('/auth', { password: pw }); const m = await loadMe(); if (m.authed) loadCategories(); }
    catch (e2) { setErr(e2.message); }
  };
  return (
    <div className="welcome">
      <Logo />
      <form className="welcome-card" onSubmit={submit}>
        <p className="muted">Diese WISSEN-Instanz ist privat.</p>
        <input className="input" type="password" placeholder="Passwort" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        {err && <p className="error-text">{err}</p>}
        <button className="btn primary block">Weiter</button>
      </form>
    </div>
  );
}

export function Logo({ small = false }) {
  return <div className={`logo ${small ? 'small' : ''}`}><span className="logo-mark">W</span>WISSEN</div>;
}

/** Profil wählen/anlegen und Interessen festlegen */
export default function Welcome() {
  const { loadMe, categories, loadCategories } = useApp();
  const [users, setUsers] = useState([]);
  const [name, setName] = useState('');
  const [step, setStep] = useState('profile');
  const [picked, setPicked] = useState(new Set());
  const [err, setErr] = useState(null);

  useEffect(() => { api.get('/users').then(setUsers).catch(() => {}); loadCategories(); }, [loadCategories]);

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try { await api.post('/users', { name }); setStep('interests'); } catch (e2) { setErr(e2.message); }
  };
  const select = async (u) => { await api.post(`/users/${u.id}/select`); await loadMe(); };
  const finish = async () => { await api.put('/me/interests', { categoryIds: [...picked] }); await loadMe(); };
  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  if (step === 'interests') {
    return (
      <div className="welcome">
        <Logo small />
        <div className="welcome-card wide">
          <h2>Was interessiert dich?</h2>
          <p className="muted">Wähle ein paar Themen – dein Feed zeigt sie bevorzugt. Du kannst das jederzeit im Profil ändern.</p>
          <div className="interest-grid">
            {categories.map((c) => (
              <button key={c.id} className={`interest ${picked.has(c.id) ? 'on' : ''}`} style={{ '--cat': c.color }} onClick={() => toggle(c.id)}>
                <span className="interest-icon">{c.icon}</span>{c.name}
                {picked.has(c.id) && <Icon name="check" size={16} stroke={2.6} className="interest-check" />}
              </button>
            ))}
          </div>
          <button className="btn primary block" onClick={finish}>{picked.size ? `Los geht's (${picked.size})` : 'Überspringen'}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="welcome">
      <Logo />
      <p className="tagline">Endlos scrollen.<br />Wirklich etwas lernen.</p>
      <div className="welcome-card">
        {users.length > 0 && (
          <>
            <p className="label">Wer schaut gerade?</p>
            <div className="profile-list">
              {users.map((u) => (
                <button key={u.id} className="profile-pill" onClick={() => select(u)}>
                  <span className="avatar">{u.name[0].toUpperCase()}</span>{u.name}
                </button>
              ))}
            </div>
            <div className="divider"><span>oder</span></div>
          </>
        )}
        <form onSubmit={create} className="stack">
          <input className="input" placeholder="Dein Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          {err && <p className="error-text">{err}</p>}
          <button className="btn primary block" disabled={!name.trim()}>Neues Profil anlegen</button>
        </form>
      </div>
      <p className="muted small center">Profile trennen Likes, Gespeichertes und Interessen – praktisch, wenn Freunde die App mitnutzen.</p>
    </div>
  );
}
