import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, PageHeader, PostTile } from '../components/bits.jsx';

export default function Mine() {
  const { withPatch, showToast, categories } = useApp();
  const navigate = useNavigate();
  const [posts, setPosts] = useState(null);
  const [wiki, setWiki] = useState('');
  const [wikiCat, setWikiCat] = useState('');
  const [importing, setImporting] = useState(false);

  const load = () => api.get('/posts?mine=1&limit=200').then(setPosts).catch(() => setPosts([]));
  useEffect(() => { load(); }, []);

  const remove = async (p) => {
    if (!confirm(`„${p.title}“ wirklich löschen?`)) return;
    try { await api.del(`/posts/${p.id}`); setPosts((l) => l.filter((x) => x.id !== p.id)); showToast('Beitrag gelöscht'); }
    catch (e) { showToast(e.message, 'error'); }
  };

  const importWiki = async (e) => {
    e.preventDefault();
    if (!wiki.trim()) return;
    setImporting(true);
    try {
      const p = await api.post('/import/wikipedia', { input: wiki, categoryId: wikiCat || null });
      showToast(p.alreadyExisted ? 'Der Artikel war schon im Feed' : `„${p.title}“ wurde importiert`);
      setWiki('');
      navigate(`/beitrag/${p.id}`);
    } catch (e2) { showToast(e2.message, 'error'); }
    finally { setImporting(false); }
  };

  return (
    <div className="page">
      <PageHeader title="Eigene Beiträge" sub="Dein Wissen für den Feed"
        right={<Link to="/erstellen" className="btn primary small"><Icon name="plus" size={18} /> Neu</Link>} />

      {posts === null ? <div className="center pad"><div className="spinner" /></div>
        : posts.length === 0 ? (
          <Empty icon="feather" title="Noch keine eigenen Beiträge" text="Teile, was du weißt – mit Bild, Text und Quellen. Dein Beitrag erscheint sofort im Feed.">
            <Link className="btn primary" to="/erstellen"><Icon name="plus" size={18} /> Beitrag erstellen</Link>
          </Empty>
        ) : (
          <div className="tile-grid">
            {posts.map((p) => (
              <PostTile key={p.id} post={withPatch(p)} actions={<>
                <button className="mini-btn" onClick={() => navigate(`/bearbeiten/${p.id}`)}><Icon name="edit" size={14} /> Bearbeiten</button>
                <button className="mini-btn danger" onClick={() => remove(p)} aria-label="Löschen"><Icon name="trash" size={14} /></button>
              </>} />
            ))}
          </div>
        )}

      <section className="card">
        <h3><Icon name="globe" size={18} /> Wikipedia-Artikel übernehmen</h3>
        <p className="muted small">Füge einen Artikeltitel oder Link ein. Text und Bilder werden im Original übernommen, mit Quellen- und Lizenzangaben.</p>
        <form className="stack" onSubmit={importWiki}>
          <input className="input" placeholder="z. B. Photosynthese oder https://de.wikipedia.org/wiki/…" value={wiki} onChange={(e) => setWiki(e.target.value)} />
          <select className="input" value={wikiCat} onChange={(e) => setWikiCat(e.target.value)}>
            <option value="">Kategorie wählen (optional)</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
          <button className="btn" disabled={importing || !wiki.trim()}>{importing ? 'Wird geladen …' : 'Importieren'}</button>
        </form>
      </section>
    </div>
  );
}
