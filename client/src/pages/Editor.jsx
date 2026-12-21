import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Markdown } from '../lib/markdown.jsx';
import Icon from '../components/Icon.jsx';
import { PageHeader } from '../components/bits.jsx';

const empty = { title: '', teaser: '', body: '', categoryId: '', facts: '', sources: [{ label: '', url: '' }] };

export default function Editor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { categories, showToast, patchPost } = useApp();
  const [f, setF] = useState(empty);
  const [image, setImage] = useState(null);       // neue Datei
  const [preview, setPreview] = useState(null);   // Vorschau-URL
  const [removeImage, setRemoveImage] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState(null);
  const fileRef = useRef();

  useEffect(() => {
    if (!id) return;
    api.get(`/posts/${id}`).then((p) => {
      if (!p.canEdit) { setError('Diesen Beitrag kannst du nicht bearbeiten.'); return; }
      setF({
        title: p.title, teaser: p.teaser, body: p.body, categoryId: p.category?.id || '',
        facts: (p.facts || []).join('\n'),
        sources: p.sources.length ? p.sources.map((s) => ({ label: s.label, url: s.url || '' })) : [{ label: '', url: '' }],
      });
      setPreview(p.imageUrl);
    }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [id]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setSource = (i, k, v) => setF((x) => ({ ...x, sources: x.sources.map((s, j) => (j === i ? { ...s, [k]: v } : s)) }));

  const pickImage = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return showToast('Bitte eine Bilddatei wählen', 'error');
    setImage(file);
    setRemoveImage(false);
    setPreview(URL.createObjectURL(file));
  };

  const save = async (e) => {
    e.preventDefault();
    setError(null);
    const fd = new FormData();
    fd.append('title', f.title);
    fd.append('teaser', f.teaser);
    fd.append('body', f.body);
    fd.append('categoryId', f.categoryId);
    fd.append('facts', JSON.stringify(f.facts.split('\n').map((s) => s.trim()).filter(Boolean)));
    fd.append('sources', JSON.stringify(f.sources.filter((s) => s.label.trim() || s.url.trim())));
    if (image) fd.append('image', image);
    if (removeImage) fd.append('removeImage', '1');
    setSaving(true);
    try {
      const p = id ? await api.put(`/posts/${id}`, fd) : await api.post('/posts', fd);
      patchPost(p);
      showToast(id ? 'Änderungen gespeichert' : 'Beitrag veröffentlicht – er erscheint jetzt im Feed');
      navigate(`/beitrag/${p.id}`, { replace: true });
    } catch (e2) {
      setError(e2.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally { setSaving(false); }
  };

  if (loading) return <div className="page center pad"><div className="spinner" /></div>;

  return (
    <div className="page">
      <PageHeader back title={id ? 'Beitrag bearbeiten' : 'Beitrag erstellen'} />
      {error && <p className="error-box">{error}</p>}
      <form className="editor" onSubmit={save}>
        <div className={`dropzone ${preview && !removeImage ? 'has-img' : ''}`} onClick={() => fileRef.current.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pickImage(e.dataTransfer.files[0]); }}>
          {preview && !removeImage ? <img src={preview} alt="Vorschau" /> : (
            <div className="dz-empty"><Icon name="image" size={36} /><span>Bild hochladen</span><span className="muted small">Tippen oder hierher ziehen · JPG, PNG, WebP, HEIC</span></div>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files[0])} />
        </div>
        {preview && !removeImage && (
          <button type="button" className="link-btn" onClick={() => { setRemoveImage(true); setImage(null); }}>Bild entfernen</button>
        )}

        <label className="field">
          <span>Überschrift <em>{f.title.length}/160</em></span>
          <input className="input big" value={f.title} onChange={set('title')} maxLength={160} placeholder="Was passiert, wenn …?" required />
        </label>
        <label className="field">
          <span>Kurztext für den Feed <em>{f.teaser.length}/500</em></span>
          <textarea className="input" rows={3} value={f.teaser} onChange={set('teaser')} maxLength={500} placeholder="Ein bis zwei Sätze, die neugierig machen." required />
        </label>
        <label className="field">
          <span>Kategorie</span>
          <select className="input" value={f.categoryId} onChange={set('categoryId')}>
            <option value="">Keine Kategorie</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
        </label>
        <div className="field">
          <span className="field-head">Ausführlicher Text
            <button type="button" className="link-btn" onClick={() => setShowPreview((v) => !v)}>{showPreview ? 'Bearbeiten' : 'Vorschau'}</button>
          </span>
          {showPreview ? <div className="prose preview-box"><Markdown text={f.body || '*Noch kein Text*'} /></div> : (
            <textarea className="input" rows={12} value={f.body} onChange={set('body')}
              placeholder={'## Zwischenüberschrift\n\nAbsatz mit **fettem** Text und [Link](https://…).\n\n- Aufzählung\n- noch ein Punkt'} />
          )}
          <span className="hint">Formatierung: <code>## Überschrift</code>, <code>**fett**</code>, <code>*kursiv*</code>, <code>- Liste</code>, <code>[Text](https://link)</code></span>
        </div>
        <label className="field">
          <span>Kurzfakten (optional, ein Fakt pro Zeile)</span>
          <textarea className="input" rows={3} value={f.facts} onChange={set('facts')} placeholder={'Erscheint als Box „Auf einen Blick“'} />
        </label>

        <div className="field">
          <span>Quellen & Links</span>
          {f.sources.map((s, i) => (
            <div key={i} className="source-row">
              <input className="input" placeholder="Bezeichnung, z. B. NASA – Black Holes" value={s.label} onChange={(e) => setSource(i, 'label', e.target.value)} />
              <input className="input" placeholder="https://…" type="url" value={s.url} onChange={(e) => setSource(i, 'url', e.target.value)} />
              {f.sources.length > 1 && (
                <button type="button" className="icon-btn" onClick={() => setF((x) => ({ ...x, sources: x.sources.filter((_, j) => j !== i) }))} aria-label="Quelle entfernen"><Icon name="close" size={18} /></button>
              )}
            </div>
          ))}
          <button type="button" className="link-btn" onClick={() => setF((x) => ({ ...x, sources: [...x.sources, { label: '', url: '' }] }))}>
            <Icon name="plus" size={16} /> Weitere Quelle
          </button>
        </div>

        <div className="editor-actions">
          <button type="button" className="btn ghost" onClick={() => navigate(-1)}>Abbrechen</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Speichert …' : id ? 'Speichern' : 'Veröffentlichen'}</button>
        </div>
      </form>
    </div>
  );
}
