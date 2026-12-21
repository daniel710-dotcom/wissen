import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, PageHeader, PostTile } from '../components/bits.jsx';

export default function Saved() {
  const { withPatch, interact } = useApp();
  const [tab, setTab] = useState('saved');
  const [posts, setPosts] = useState(null);

  useEffect(() => {
    setPosts(null);
    api.get(`/posts?${tab}=1&limit=200`).then(setPosts).catch(() => setPosts([]));
  }, [tab]);

  // Entfernte (entmerkte) Beiträge sofort ausblenden
  const list = (posts || []).map(withPatch).filter((p) => (tab === 'saved' ? p.saved : p.liked));

  return (
    <div className="page">
      <PageHeader title="Gespeichert" sub="Deine Wissenssammlung" />
      <div className="segmented">
        <button className={tab === 'saved' ? 'on' : ''} onClick={() => setTab('saved')}><Icon name="bookmark" size={17} /> Gemerkt</button>
        <button className={tab === 'liked' ? 'on' : ''} onClick={() => setTab('liked')}><Icon name="heart" size={17} /> Gefällt mir</button>
      </div>
      {posts === null ? <div className="center pad"><div className="spinner" /></div>
        : list.length === 0 ? (
          <Empty icon={tab === 'saved' ? 'bookmark' : 'heart'} title={tab === 'saved' ? 'Noch nichts gemerkt' : 'Noch keine Likes'}
            text={tab === 'saved' ? 'Tippe im Feed auf das Lesezeichen, um Beiträge für später aufzuheben.' : 'Doppeltippe im Feed auf einen Beitrag oder tippe auf das Herz.'}>
            <Link className="btn" to="/">Zum Feed</Link>
          </Empty>
        ) : (
          <div className="tile-grid">
            {list.map((p) => (
              <PostTile key={p.id} post={p} actions={
                <button className="mini-btn" onClick={() => interact(p, tab === 'saved' ? { saved: false } : { liked: false })}>
                  <Icon name="close" size={14} /> Entfernen
                </button>
              } />
            ))}
          </div>
        )}
    </div>
  );
}
