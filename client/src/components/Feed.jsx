import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import Icon from './Icon.jsx';
import { ImageCredit, PostImage, QualityBadge, SourceBadge, sharePost } from './bits.jsx';
import { feedSnippet } from '../lib/snippet.js';

const seenThisSession = new Set();

export default function Feed({ category = null, header = null, visible = true }) {
  const { user, interact, withPatch, showToast } = useApp();
  const [posts, setPosts] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | empty | end | error
  const [active, setActive] = useState(0);
  const [error, setError] = useState(null);
  const [importInfo, setImportInfo] = useState(null);
  const loadingRef = useRef(false);
  const shownIds = useRef([]);
  const scroller = useRef(null);
  const [pull, setPull] = useState(0);            // Zieh-Weg in px (für die Anzeige)
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);

  const loadMore = useCallback(async (reset = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      if (reset) shownIds.current = [];
      const r = await api.post('/feed', { exclude: shownIds.current, category, limit: 8 });
      shownIds.current.push(...r.posts.map((p) => p.id));
      setPosts((prev) => (reset ? r.posts : [...prev, ...r.posts]));
      if (reset) { setActive(0); scroller.current?.scrollTo({ top: 0 }); }
      setState((s) => {
        if (r.posts.length) return 'ready';
        if (reset || s === 'loading') return r.total === 0 ? 'empty' : 'end';
        return 'end';
      });
    } catch (e) {
      setError(e.message);
      setState('error');
    } finally {
      loadingRef.current = false;
    }
  }, [category]);

  useEffect(() => { setPosts([]); setState('loading'); loadMore(true); }, [loadMore]);

  // Leerer Feed: Import-Status abfragen, bis Beiträge da sind
  useEffect(() => {
    if (state !== 'empty') return;
    let stop = false;
    const tick = async () => {
      try {
        const s = await api.get('/import/status');
        if (stop) return;
        setImportInfo(s);
        if (s.totalImported > 0) await loadMore(true);
      } catch { /* ignorieren */ }
    };
    tick();
    const t = setInterval(tick, 4000);
    return () => { stop = true; clearInterval(t); };
  }, [state, loadMore]);

  // Aktiven Beitrag bestimmen
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number(e.target.dataset.index));
    }, { root, threshold: 0.6 });
    root.querySelectorAll('[data-index]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [posts]);

  // Nachladen + "gesehen" markieren (nach 1,5 s Sichtbarkeit)
  useEffect(() => {
    if (state === 'ready' && active >= posts.length - 3) loadMore();
    const p = posts[active];
    if (!p || !user || !visible || seenThisSession.has(p.id)) return;
    const t = setTimeout(() => { seenThisSession.add(p.id); api.post(`/posts/${p.id}/interact`, { seen: true }).catch(() => {}); }, 1500);
    return () => clearTimeout(t);
  }, [active, posts, state, loadMore, user, visible]);

  // Tastatur (Desktop): Pfeiltasten / j k
  useEffect(() => {
    if (!visible) return;
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select')) return;
      const dir = ['ArrowDown', 'j', 'PageDown'].includes(e.key) ? 1 : ['ArrowUp', 'k', 'PageUp'].includes(e.key) ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      scroller.current?.scrollBy({ top: dir * scroller.current.clientHeight, behavior: 'smooth' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  // Ziehen zum Neuladen: Ganz oben im Feed weiter nach unten ziehen -> neuer Feed
  const PULL_TRIGGER = 70;
  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    const started = Date.now();
    try {
      await api.post('/import/refresh', {}).catch(() => {});
      await loadMore(true);
    } finally {
      setTimeout(() => { refreshingRef.current = false; setRefreshing(false); }, Math.max(0, 600 - (Date.now() - started)));
    }
  }, [loadMore]);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !visible) return;
    let startY = null;
    let dist = 0;
    let wheel = 0;
    let wheelTimer;
    const atTop = () => el.scrollTop <= 0;
    const onStart = (e) => { startY = atTop() && !refreshingRef.current ? e.touches[0].clientY : null; dist = 0; };
    const onMove = (e) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 0 || el.scrollTop > 0) { if (dist) { dist = 0; setPull(0); } return; }
      dist = Math.min(130, dy * 0.5);          // mit Widerstand
      setPull(dist);
    };
    const onEnd = () => {
      if (startY !== null && dist >= PULL_TRIGGER) refresh();
      startY = null; dist = 0; setPull(0);
    };
    // Desktop: Mausrad/Trackpad nach oben, wenn man schon ganz oben ist
    const onWheel = (e) => {
      if (!atTop() || e.deltaY >= 0 || refreshingRef.current) { wheel = 0; return; }
      wheel += -e.deltaY;
      setPull(Math.min(130, wheel / 3));
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => { wheel = 0; setPull(0); }, 250);
      if (wheel > PULL_TRIGGER * 3) { wheel = 0; setPull(0); refresh(); }
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('wheel', onWheel);
      clearTimeout(wheelTimer);
    };
  }, [visible, refresh]);

  const startImport = async () => {
    try { await api.post('/import/run', {}); showToast('Import gestartet – neue Beiträge kommen gleich'); setState('empty'); }
    catch (e) { showToast(e.message, 'error'); }
  };

  return (
    <div className="feed-wrap">
      {header}
      {(pull > 0 || refreshing) && (
        <div className={`ptr ${refreshing ? 'spinning' : ''} ${pull >= PULL_TRIGGER ? 'ready' : ''}`}
          style={{ '--pull': refreshing ? PULL_TRIGGER : pull }} aria-live="polite" aria-label={refreshing ? 'Feed wird neu geladen' : 'Zum Neuladen loslassen'}>
          <Icon name="refresh" size={22} stroke={2.3} />
        </div>
      )}
      <div className="feed" ref={scroller}>
        {posts.map((p, i) => (
          <FeedCard key={p.id} post={withPatch(p)} index={i} active={i === active} near={Math.abs(i - active) <= 2} onInteract={interact} />
        ))}
        {state === 'loading' && <div className="feed-card feed-state"><div className="spinner" /></div>}
        {state === 'error' && (
          <div className="feed-card feed-state">
            <p className="state-title">Feed konnte nicht geladen werden</p>
            <p className="muted">{error}</p>
            <button className="btn" onClick={() => loadMore(true)}>Erneut versuchen</button>
          </div>
        )}
        {state === 'empty' && (
          <div className="feed-card feed-state">
            <div className="spinner" />
            <p className="state-title">{category ? 'Noch keine Beiträge in dieser Kategorie' : 'Noch keine Wissensbeiträge'}</p>
            <p className="muted">
              {importInfo?.running
                ? `Beiträge werden aus Wikipedia geladen${importInfo.current ? ` (${importInfo.current})` : ''} …`
                : importInfo?.catalog?.offline ? 'Du bist offline und der Katalog ist noch nicht gespeichert.'
                : importInfo?.catalog?.missing && !category ? 'Der Wissenskatalog wird gerade auf GitHub erstellt. Schau in ein paar Minuten wieder vorbei.'
                : importInfo?.lastError ? `Import-Problem: ${importInfo.lastError}` : 'Lade Beiträge oder erstelle einen eigenen Beitrag.'}
            </p>
            {!importInfo?.running && <button className="btn" onClick={startImport}><Icon name="download" size={18} /> Beiträge importieren</button>}
          </div>
        )}
        {state === 'end' && (
          <div className="feed-card feed-state">
            <Icon name="sparkle" size={44} />
            <p className="state-title">Du hast alles gesehen!</p>
            <p className="muted">Neue Beiträge werden im Hintergrund nachgeladen.</p>
            <div className="row-gap">
              <button className="btn" onClick={() => loadMore(true)}><Icon name="refresh" size={18} /> Von vorn</button>
              <button className="btn ghost" onClick={startImport}><Icon name="download" size={18} /> Mehr importieren</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Quizkarte: erst die Frage, ein Tipp zeigt die Antwort */
function QuizBody({ post, open }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <h2 className="feed-title quiz-q">{post.title}</h2>
      {shown ? (
        <div className="quiz-answer" onClick={open}>
          <span className="quiz-a">{post.answer}</span>
          {post.teaser && <span className="quiz-note">{post.teaser}</span>}
        </div>
      ) : (
        <button className="quiz-reveal" onClick={() => setShown(true)}>Antwort zeigen</button>
      )}
      {shown && <button className="more-btn" onClick={open}>Mehr über {post.articleTitle} <Icon name="chevron" size={16} stroke={2.4} /></button>}
    </>
  );
}

function FeedCard({ post, index, active, near, onInteract }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [burst, setBurst] = useState(0);
  const lastTap = useRef(0);
  const open = () => navigate(`/beitrag/${post.id}`, { state: { bg: location } });

  const onTap = (e) => {
    if (e.target.closest('button, a')) return;
    const now = Date.now();
    if (now - lastTap.current < 300) {
      // Doppeltipp = Gefällt mir
      lastTap.current = 0;
      setBurst((b) => b + 1);
      if (!post.liked) onInteract(post, { liked: true });
    } else lastTap.current = now;
  };

  return (
    <article className={`feed-card ${active ? 'is-active' : ''}`} data-index={index} data-id={post.id} onClick={onTap}
      style={{ '--cat': post.category?.color || 'var(--accent)' }}>
      <PostImage post={post} className="feed-img" eager={index < 2} skip={!near} />
      <div className="feed-shade" />
      {burst > 0 && <div key={burst} className="heart-burst"><Icon name="heart" size={110} fill stroke={0} /></div>}

      <div className="feed-content">
        <div className="feed-meta">
          {post.category && <span className="chip cat-chip">{post.category.icon} {post.category.name}</span>}
          <SourceBadge post={post} />
          <QualityBadge quality={post.quality} />
          {post.language && post.language !== 'de' && <span className="chip subtle">{post.language.toUpperCase()}</span>}
          {post.read && <span className="chip subtle"><Icon name="check" size={14} /> gelesen</span>}
        </div>
        {post.type === 'fact' ? (
          <>
            <p className="feed-fact" onClick={open}>{post.title}</p>
            <button className="more-btn" onClick={open}>Mehr über {post.articleTitle} <Icon name="chevron" size={16} stroke={2.4} /></button>
          </>
        ) : post.type === 'quiz' ? (
          <QuizBody post={post} open={open} />
        ) : (
          <>
            <h2 className="feed-title" onClick={open}>{post.title}</h2>
            {post.subtitle && <p className="feed-subtitle" onClick={open}>{post.subtitle}</p>}
            <p className="feed-teaser" onClick={open}>{post.sourceType === 'wikipedia' ? feedSnippet(post.teaser) : post.teaser}</p>
            <button className="more-btn" onClick={open}>Mehr erfahren <Icon name="chevron" size={16} stroke={2.4} /></button>
          </>
        )}
        <ImageCredit credit={post.imageCredit} compact />
      </div>

      <div className="feed-rail">
        <button className={`rail-btn ${post.liked ? 'on like' : ''}`} onClick={() => onInteract(post, { liked: !post.liked })} aria-label="Gefällt mir">
          <Icon name="heart" size={30} fill={post.liked} />
          <span>{post.liked ? 'Gefällt' : 'Like'}</span>
        </button>
        <button className={`rail-btn ${post.saved ? 'on save' : ''}`} onClick={() => onInteract(post, { saved: !post.saved })} aria-label="Speichern">
          <Icon name="bookmark" size={28} fill={post.saved} />
          <span>{post.saved ? 'Gemerkt' : 'Merken'}</span>
        </button>
        <button className="rail-btn" onClick={() => sharePost(post)} aria-label="Teilen">
          <Icon name="share" size={28} />
          <span>Teilen</span>
        </button>
      </div>
    </article>
  );
}
