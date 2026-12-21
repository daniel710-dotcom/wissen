import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/store.jsx';
import Icon from './Icon.jsx';

export const toastEvent = (text, kind) => window.dispatchEvent(new CustomEvent('wissen-toast', { detail: { text, kind } }));

export async function sharePost(post) {
  // Eigene Beiträge liegen nur auf diesem Gerät -> Text statt Link teilen
  const url = post.sourceType === 'own' || post.isLocal ? (post.sourceUrl || undefined) : `${location.origin}${location.pathname}#/beitrag/${encodeURIComponent(post.id)}`;
  try {
    if (navigator.share) await navigator.share({ title: post.title, text: post.teaser, url });
    else if (!url) { await navigator.clipboard.writeText(`${post.title}\n\n${post.teaser}`); toastEvent('Text kopiert'); }
    else { await navigator.clipboard.writeText(url); toastEvent('Link kopiert'); }
  } catch { /* abgebrochen */ }
}

/** Bild mit Fallback (Farbverlauf + Kategorie-Symbol), wenn kein Bild vorhanden ist oder es nicht lädt */
export function PostImage({ post, className = '', eager = false, skip = false }) {
  const [failed, setFailed] = useState(false);
  if (!post.imageUrl || failed) {
    return (
      <div className={`${className} img-fallback`} style={{ '--cat': post.category?.color || 'var(--accent)' }}>
        <span>{post.category?.icon || '✨'}</span>
      </div>
    );
  }
  if (skip) return <div className={`${className} img-placeholder`} />;
  return <img className={className} src={post.imageUrl} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />;
}

/** Bildnachweis – bei frei lizenzierten Bildern Pflicht (Urheber + Lizenz + Link) */
export function ImageCredit({ credit, compact = false }) {
  if (!credit) return null;
  const lic = credit.licenseUrl
    ? <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer">{credit.license}</a>
    : credit.license;
  return (
    <p className={`img-credit ${compact ? 'compact' : ''}`} onClick={(e) => e.stopPropagation()}>
      Bild: {credit.sourceUrl ? <a href={credit.sourceUrl} target="_blank" rel="noopener noreferrer">{credit.author}</a> : credit.author}
      {credit.license ? <> · {lic}</> : null}
    </p>
  );
}

const SOURCE_SHORT = { 'schon-gewusst': 'Schon gewusst?', 'wikidata-quiz': 'Quiz', wikipedia: 'Wikipedia', 'nasa-apod': 'NASA', nasa: 'NASA', idw: 'Forschung · idw' };

export function SourceBadge({ post, long = false }) {
  if (post.sourceType === 'own') return <span className="chip subtle"><Icon name="feather" size={13} /> {post.author?.name || 'Eigener Beitrag'}</span>;
  const icon = post.type === 'quiz' || post.type === 'fact' ? 'sparkle' : post.sourceType === 'idw' ? 'flask' : post.sourceType?.startsWith('nasa') ? 'rocket' : 'globe';
  return <span className="chip subtle"><Icon name={icon} size={13} /> {long ? post.sourceName : SOURCE_SHORT[post.sourceType] || post.sourceName}</span>;
}

/** Prädikat der Wikipedia-Community: in einem Review-Verfahren geprüfte Artikel */
export function QualityBadge({ quality }) {
  if (!quality) return null;
  return (
    <span className={`chip quality ${quality}`} title={quality === 'exzellent' ? 'Von der Wikipedia-Community als „exzellent“ ausgezeichnet' : 'Von der Wikipedia-Community als „lesenswert“ ausgezeichnet'}>
      <Icon name="star" size={13} fill /> {quality}
    </span>
  );
}

/** Kachel für Listen (Gespeichert, Kategorien, Verwandte Beiträge) */
export function PostTile({ post, actions = null }) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div className="tile" onClick={() => navigate(`/beitrag/${post.id}`, { state: { bg: location } })}>
      <div className="tile-img"><PostImage post={post} className="cover" /></div>
      <div className="tile-body">
        {post.category && <span className="tile-cat" style={{ color: post.category.color }}>{post.category.icon} {post.category.name}</span>}
        <h3>{post.title}</h3>
        {actions && <div className="tile-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>}
      </div>
      {post.read && <span className="tile-read" title="Gelesen"><Icon name="check" size={13} stroke={2.6} /></span>}
    </div>
  );
}

export function TabBar() {
  const tabs = [
    { to: '/', icon: 'compass', label: 'Entdecken', end: true },
    { to: '/kategorien', icon: 'grid', label: 'Kategorien' },
    { to: '/gespeichert', icon: 'bookmark', label: 'Gespeichert' },
    { to: '/meine', icon: 'feather', label: 'Eigene' },
    { to: '/profil', icon: 'user', label: 'Profil' },
  ];
  return (
    <nav className="tabbar">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>
          <Icon name={t.icon} size={24} />
          <span>{t.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export function Toast() {
  const { toast } = useApp();
  if (!toast) return null;
  return <div key={toast.id} className={`toast ${toast.kind}`}>{toast.text}</div>;
}

export function PageHeader({ title, back = false, right = null, sub = null }) {
  const navigate = useNavigate();
  return (
    <header className="page-header">
      {back && <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Zurück"><Icon name="back" /></button>}
      <div className="page-title">
        <h1>{title}</h1>
        {sub && <p className="muted small">{sub}</p>}
      </div>
      <div className="page-header-right">{right}</div>
    </header>
  );
}

export function Empty({ icon, title, text, children }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={34} /></div>
      <p className="state-title">{title}</p>
      {text && <p className="muted">{text}</p>}
      {children}
    </div>
  );
}
