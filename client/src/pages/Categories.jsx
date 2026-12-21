import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from '../components/Icon.jsx';
import Feed from '../components/Feed.jsx';
import { Empty, PageHeader, PostTile } from '../components/bits.jsx';

export default function Categories() {
  const { categories, loadCategories, withPatch } = useApp();
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);

  useEffect(() => { loadCategories(); }, [loadCategories]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return; }
    const t = setTimeout(() => api.get(`/posts?q=${encodeURIComponent(q.trim())}&limit=40`).then(setResults).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [q]);

  const visible = categories.filter((c) => c.active);
  return (
    <div className="page">
      <PageHeader title="Kategorien" sub="Wissen nach Themen entdecken" />
      <label className="search">
        <Icon name="search" size={20} />
        <input placeholder="Beiträge durchsuchen …" value={q} onChange={(e) => setQ(e.target.value)} />
        {q && <button onClick={() => setQ('')} aria-label="Suche leeren"><Icon name="close" size={18} /></button>}
      </label>

      {results ? (
        results.length ? <div className="tile-grid">{results.map((p) => <PostTile key={p.id} post={withPatch(p)} />)}</div>
          : <Empty icon="search" title="Nichts gefunden" text={`Kein Beitrag passt zu „${q}“.`} />
      ) : (
        <div className="cat-grid">
          {visible.map((c) => (
            <Link key={c.id} to={`/kategorie/${c.slug}`} className="cat-tile" style={{ '--cat': c.color }}>
              <span className="cat-icon">{c.icon}</span>
              <span className="cat-name">{c.name}</span>
              <span className="cat-count">{c.postCount} {c.postCount === 1 ? 'Beitrag' : 'Beiträge'}</span>
            </Link>
          ))}
          <Link to="/profil#kategorien" className="cat-tile add">
            <Icon name="plus" size={26} />
            <span className="cat-name">Kategorien verwalten</span>
          </Link>
        </div>
      )}
    </div>
  );
}

export function CategoryFeed() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { categories } = useApp();
  const cat = categories.find((c) => c.slug === slug);
  return (
    <Feed key={slug} category={slug} header={
      <div className="feed-header">
        <button className="icon-btn glass" onClick={() => navigate(-1)} aria-label="Zurück"><Icon name="back" /></button>
        <span className="feed-header-title">{cat ? `${cat.icon} ${cat.name}` : slug}</span>
        <span style={{ width: 40 }} />
      </div>
    } />
  );
}
