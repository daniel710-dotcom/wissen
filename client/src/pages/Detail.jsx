import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { parseBlocks, renderBlock, readingMinutes } from '../lib/markdown.jsx';
import Icon from '../components/Icon.jsx';
import { ImageCredit, PostImage, PostTile, QualityBadge, SourceBadge, sharePost } from '../components/bits.jsx';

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

  const allBlocks = post ? parseBlocks(post.body) : [];
  // „Kurz gesagt“: Bei Wikipedia ist die Einleitung (alles vor der ersten Zwischenüberschrift) von den
  // Autor:innen als Zusammenfassung des ganzen Artikels geschrieben. Sie steht oben im Kasten, der Rest darunter.
  const firstHeading = allBlocks.findIndex((b) => b.type === 'h2' || b.type === 'h3');
  const hasSummary = post?.sourceType === 'wikipedia' && firstHeading >= 0;
  const introBlocks = hasSummary ? allBlocks.slice(0, firstHeading) : [];
  const blocks = hasSummary ? allBlocks.slice(firstHeading) : allBlocks;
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

      {error && <div className="detail-error"><p className="state-title">{error}</p><p className="muted">Vielleicht wurde der Beitrag entfernt, oder du bist offline.</p><button className="btn" onClick={close}>Zurück</button></div>}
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
              <SourceBadge post={post} long />
              <QualityBadge quality={post.quality} />
              {!post.fact?.articleError && <span className="chip subtle"><Icon name="book" size={13} /> {readingMinutes(post.teaser + ' ' + post.body)} Min.</span>}
              {post.language !== 'de' && <span className="chip subtle">{post.language.toUpperCase()}</span>}
            </div>
            {post.fact && <FactBox fact={post.fact} />}
            {!post.fact?.articleError && <h1 className="article-title">{post.title}</h1>}
            {post.subtitle && <p className="article-subtitle" title="Kurzbeschreibung aus Wikidata">{post.subtitle}</p>}
            <ImageCredit credit={post.imageCredit} />
            {hasSummary ? (
              <section className="summary">
                <h4><Icon name="sparkle" size={16} /> Kurz gesagt</h4>
                <p className="lead">{post.teaser}</p>
                {introBlocks.length > 0 && <div className="prose">{introBlocks.map((b, i) => renderBlock(b, `i${i}`))}</div>}
                {post.facts?.length > 0 && (
                  <div className="facts in-summary">
                    <h5>Auf einen Blick</h5>
                <ul>
                      {post.facts.map((f, i) => (
                        <li key={i}>
                          {f.k && <span className="fact-k">{f.k}</span>}
                          <span className="fact-v">{f.v}</span>
                          {f.ref && <a className="fact-ref" href={f.ref.url} target="_blank" rel="noopener noreferrer" title="Beleg">Beleg: {f.ref.label}</a>}
                        </li>
                      ))}
                    </ul>
                    {post.factsSource && <p className="facts-src">Fakten mit eigenem Beleg aus <a href={post.factsSource.url} target="_blank" rel="noopener noreferrer">{post.factsSource.label}</a></p>}
                  </div>
                )}
                <p className="summary-note">Die Einleitung des Wikipedia-Artikels. Die Autor:innen schreiben sie als Zusammenfassung des ganzen Artikels. Sie ist nicht automatisch gekürzt.</p>
                <button className="btn small" onClick={() => document.getElementById('ganzer-artikel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                  Ganzen Artikel lesen <Icon name="chevron-down" size={15} />
                </button>
              </section>
            ) : (
              <>
                <p className="lead">{post.teaser}</p>
                {post.facts?.length > 0 && (
                  <aside className="facts">
                    <h4><Icon name="sparkle" size={16} /> Auf einen Blick</h4>
                    <ul>
                      {post.facts.map((f, i) => (
                        <li key={i}>
                          {f.k && <span className="fact-k">{f.k}</span>}
                          <span className="fact-v">{f.v}</span>
                          {f.ref && <a className="fact-ref" href={f.ref.url} target="_blank" rel="noopener noreferrer" title="Beleg">Beleg: {f.ref.label}</a>}
                        </li>
                      ))}
                    </ul>
                    {post.factsSource && <p className="facts-src">Fakten mit eigenem Beleg aus <a href={post.factsSource.url} target="_blank" rel="noopener noreferrer">{post.factsSource.label}</a></p>}
                  </aside>
                )}
              </>
            )}

            {post.quality && (
              <p className="quality-note"><Icon name="star" size={15} fill /> Dieser Artikel wurde von der Wikipedia-Community in einem Review-Verfahren geprüft und als <strong>„{post.quality}“</strong> ausgezeichnet.</p>
            )}
            {post.sourceType === 'idw' && (
              <div className="press-note">
                <p><strong>Pressemitteilung</strong> einer Forschungseinrichtung. Hier steht nur die Kurzfassung. Die vollständige Meldung mit Ansprechpartner:innen und Originalstudie findest du beim idw.</p>
                <a className="btn primary small" href={post.sourceUrl} target="_blank" rel="noopener noreferrer">Ganze Meldung lesen <Icon name="external" size={14} /></a>
              </div>
            )}

            {hasSummary && <h2 className="full-heading" id="ganzer-artikel">Ganzer Artikel</h2>}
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
              <Icon name="heart" size={22} fill={post.liked} /> <span>{post.liked ? 'Gefällt' : 'Like'}</span>
            </button>
            <button className={`act ${post.saved ? 'on save' : ''}`} onClick={() => interact(post, { saved: !post.saved })}>
              <Icon name="bookmark" size={21} fill={post.saved} /> <span>{post.saved ? 'Gemerkt' : 'Merken'}</span>
            </button>
            <button className={`act ${post.read ? 'on read' : ''}`} onClick={() => { markedRead.current = true; interact(post, { read: !post.read }); }}>
              <Icon name="check" size={21} stroke={2.2} /> <span>Gelesen</span>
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
        <p>Eigener Beitrag von <strong>{post.author?.name || 'unbekannt'}</strong>, erstellt am {new Date(post.createdAt).toLocaleDateString('de-DE')}
          {post.updatedAt !== post.createdAt && <>, zuletzt bearbeitet am {new Date(post.updatedAt).toLocaleDateString('de-DE')}</>}. Gespeichert nur auf diesem Gerät.</p>
      </div>
    );
  }
  const lic = post.licenseUrl ? <a href={post.licenseUrl} target="_blank" rel="noopener noreferrer">{post.license}</a> : post.license;
  const text = {
    wikipedia: <>Text aus <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">{post.sourceName}</a>, verfasst von den Wikipedia-Autor:innen. Lizenz: {lic}. Originaltext unverändert übernommen, gekürzt um Literatur- und Linklisten. Bilder mit jeweils angegebener Lizenz.</>,
    'nasa-apod': <>Bild und Erklärung von der <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">NASA Astronomy Picture of the Day</a> (Originaltext, Englisch). {lic}. Übernommen werden nur gemeinfreie NASA-Bilder.</>,
    nasa: <>Bild und Beschreibung aus der <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">NASA Image and Video Library</a> (Originaltext, Englisch). {lic}.</>,
    idw: <>Kurzfassung der Pressemitteilung, veröffentlicht über den <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">Informationsdienst Wissenschaft (idw)</a>. Rechte bei der jeweiligen Einrichtung. Pressemitteilungen stellen Ergebnisse aus Sicht der Einrichtung dar.</>,
  }[post.sourceType] || <>Quelle: <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer">{post.sourceName}</a>. {lic}</>;
  return (
    <div className="license">
      <Icon name={post.sourceType === 'idw' ? 'flask' : post.sourceType?.startsWith('nasa') ? 'rocket' : 'globe'} size={18} />
      <p>{text}</p>
      {post.sourceUrl && <a className="btn ghost small" href={post.sourceUrl} target="_blank" rel="noopener noreferrer">Original öffnen <Icon name="external" size={14} /></a>}
    </div>
  );
}

/** Der Fakt bzw. die Quizfrage, über die man auf die Seite kam – mit eigener Quelle */
function FactBox({ fact }) {
  const quiz = fact.type === 'quiz';
  return (
    <section className={`fact-box ${quiz ? 'quiz' : ''}`}>
      <h4>{quiz ? '❓ Quizfrage' : '💡 Schon gewusst?'}</h4>
      <p className="fact-text">{fact.text}</p>
      {quiz && <p className="fact-answer">{fact.answer}</p>}
      {quiz && fact.note && <p className="fact-note">{fact.note}</p>}
      <p className="fact-src">
        {quiz ? 'Frage aus einer festen Vorlage, Antwort aus ' : 'Aus der Rubrik '}
        <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer">{quiz ? 'Wikidata' : '„Schon gewusst?“ der Wikipedia-Hauptseite'}</a>
        {fact.license && <> · {fact.licenseUrl ? <a href={fact.licenseUrl} target="_blank" rel="noopener noreferrer">{fact.license}</a> : fact.license}</>}
      </p>
      {fact.articleError ? (
        <>
          <p className="fact-note">Der ausführliche Artikel konnte gerade nicht geladen werden (offline oder Wikipedia ausgelastet).</p>
          {fact.articleTitle && <a className="btn small" href={`https://de.wikipedia.org/wiki/${encodeURIComponent(fact.articleTitle.replace(/ /g, '_'))}`} target="_blank" rel="noopener noreferrer">„{fact.articleTitle}“ auf Wikipedia lesen</a>}
        </>
      ) : <p className="fact-more">Mehr dazu im Wikipedia-Artikel „{fact.articleTitle}“:</p>}
    </section>
  );
}
