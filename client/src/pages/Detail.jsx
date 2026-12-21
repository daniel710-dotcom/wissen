import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { parseBlocks, renderBlock, readingMinutes } from '../lib/markdown.jsx';
import Icon from '../components/Icon.jsx';
import { ImageCredit, PostImage, PostTile, SourceBadge, sharePost } from '../components/bits.jsx';

export default function Detail({ overlay = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { interact, withPatch, user } = useApp();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [closing, setClosing] = useState(false);
  const scroller = useRef(null);
  const markedRead = useRef(false);

  useEffect(() => {
    setData(null); setError(null); markedRead.current = false;
    scroller.current?.scrollTo({ top: 0 });
    api.get(`/posts/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);

  const post = data ? withPatch(data) : null;

  // Automatisch als gelesen markieren, wenn man gut die Hälfte gelesen hat
  const onScroll = () => {
    const el = scroller.current;
    if (!el || !post || markedRead.current || post.read || !user) return;
    if (el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight) > 0.55) {
      markedRead.current = true;
      interact(post, { read: true });
    }
  };

  const close = () => {
    if (!overlay) return navigate('/');
    setClosing(true);
    setTimeout(() => navigate(-1), 180);
  };

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const blocks = post ? parseBlocks(post.body) : [];
  // Galeriebilder zwischen die Abschnitte verteilen
  const content = [];
  let h2 = 0;
  let gi = 0;
  blocks.forEach((b, i) => {
    if (b.type === 'h2') {
      h2++;
      if (h2 >= 2 && post.gallery[gi]) content.push(<Figure key={`g${gi}`} img={post.gallery[gi++]} />);
    }
    content.push(renderBlock(b, `b${i}`));
  });
  const restGallery = post ? post.gallery.slice(gi) : [];

  return (
    <div className={`detail ${overlay ? 'overlay' : ''} ${closing ? 'closing' : ''}`} ref={scroller} onScroll={onScroll}>
      <div className="detail-topbar">
        <button className="icon-btn glass" onClick={close} aria-label="Zurück"><Icon name={overlay ? 'close' : 'back'} /></button>
        <div className="row-gap">
          {post?.canEdit && <button className="icon-btn glass" onClick={() => navigate(`/bearbeiten/${post.id}`)} aria-label="Bearbeiten"><Icon name="edit" /></button>}
          {post && <button className="icon-btn glass" onClick={() => sharePost(post)} aria-label="Teilen"><Icon name="share" /></button>}
        </div>
      </div>

      {error && <div className="detail-error"><p className="state-title">{error}</p><button className="btn" onClick={close}>Zurück</button></div>}
      {!post && !error && <div className="detail-loading"><div className="spinner" /></div>}

      {post && (
        <>
          <div className="detail-hero" style={{ '--cat': post.category?.color || 'var(--accent)' }}>
            <PostImage post={post} className="cover" eager />
            <div className="hero-shade" />
          </div>
          <article className="article">
            <div className="feed-meta">
              {post.category && <Link to={`/kategorie/${post.category.slug}`} className="chip cat-chip" style={{ '--cat': post.category.color }}>{post.category.icon} {post.category.name}</Link>}
              <SourceBadge post={post} />
              <span className="chip subtle"><Icon name="book" size={13} /> {readingMinutes(post.teaser + ' ' + post.body)} Min.</span>
              {post.language !== 'de' && <span className="chip subtle">{post.language.toUpperCase()}</span>}
            </div>
            <h1 className="article-title">{post.title}</h1>
            <ImageCredit credit={post.imageCredit} />
            <p className="lead">{post.teaser}</p>

            {post.facts?.length > 0 && (
              <aside className="facts">
                <h4><Icon name="sparkle" size={16} /> Auf einen Blick</h4>
                <ul>{post.facts.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </aside>
            )}

            <div className="prose">{content}</div>

            {restGallery.length > 0 && (
              <div className="gallery">{restGallery.map((g, i) => <Figure key={i} img={g} />)}</div>
            )}

            <section className="sources">
              <h2>Quellen</h2>
              {post.sources?.length ? (
                <ol>
                  {post.sources.map((s, i) => (
                    <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.label} <Icon name="external" size={13} /></a> : s.label}</li>
                  ))}
                </ol>
              ) : <p className="muted">Für diesen Beitrag wurden keine Quellen angegeben.</p>}
            </section>

            <LicenseNote post={post} />
          </article>

          {post.related?.length > 0 && (
            <section className="related">
              <h2>Mehr zum Thema</h2>
              <div className="related-row">{post.related.map((r) => <PostTile key={r.id} post={withPatch(r)} />)}</div>
            </section>
          )}
          <div className="detail-spacer" />

          <div className="detail-actions">
            <button className={`act ${post.liked ? 'on like' : ''}`} onClick={() => interact(post, { liked: !post.liked })}>
              <Icon name="heart" size={22} fill={post.liked} /> <span>{post.liked ? 'Gefällt dir' : 'Gefällt mir'}</span>
            </button>
            <button className={`act ${post.saved ? 'on save' : ''}`} onClick={() => interact(post, { saved: !post.saved })}>
              <Icon name="bookmark" size={21} fill={post.saved} /> <span>{post.saved ? 'Gemerkt' : 'Merken'}</span>
            </button>
            <button className={`act ${post.read ? 'on read' : ''}`} onClick={() => { markedRead.current = true; interact(post, { read: !post.read }); }}>
              <Icon name="check" size={21} stroke={2.2} /> <span>{post.read ? 'Gelesen' : 'Als gelesen'}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Figure({ img }) {
  return (
    <figure>
      <img src={img.url} alt={img.caption || ''} loading="lazy" decoding="async" />
      {img.caption && <figcaption>{img.caption}</figcaption>}
      <ImageCredit credit={img} />
    </figure>
  );
}

function LicenseNote({ post }) {
  if (post.sourceType === 'own') {
    return (
      <div className="license">
        <Icon name="feather" size={18} />
        <p>Eigener Beitrag von <strong>{post.author?.name || 'unbekannt'}</strong>, erstellt am {new Date(post.createdAt + 'Z').toLocaleDateString('de-DE')}
          {post.updatedAt !== post.createdAt && <>, zuletzt bearbeitet am {new Date(post.updatedAt + 'Z').toLocaleDateString('de-DE')}</>}.</p>
      </div>
    );
  }
  return (
    <div className="license">
      <Icon name="globe" size={18} />
      <p>
        Text aus <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">{post.sourceName}</a>
        {post.sourceType === 'wikipedia' && <> – verfasst von den Wikipedia-Autor:innen</>}.
        Lizenz: {post.licenseUrl ? <a href={post.licenseUrl} target="_blank" rel="noopener noreferrer">{post.license}</a> : post.license}.
        {post.sourceType === 'wikipedia' && ' Originaltext unverändert übernommen, gekürzt um Literatur- und Linklisten.'}
        {' '}Bilder mit jeweils angegebener Lizenz.
      </p>
      <a className="btn ghost small" href={post.sourceUrl} target="_blank" rel="noopener noreferrer">Original öffnen <Icon name="external" size={14} /></a>
    </div>
  );
}
