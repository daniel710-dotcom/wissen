import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

function applyTheme(theme) {
  const dark = theme === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : theme !== 'light';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0a0a0f' : '#f6f5f2');
}

export function AppProvider({ children }) {
  const [me, setMe] = useState(null); // {authRequired, authed, user}
  const [categories, setCategories] = useState([]);
  const [toast, setToast] = useState(null);
  // Beitrags-Änderungen (Like/Speichern/Bearbeiten) zwischen Ansichten teilen
  const [postPatches, setPostPatches] = useState({});
  const toastTimer = useRef();

  const loadMe = useCallback(async () => {
    const m = await api.get('/me');
    setMe(m);
    applyTheme(m.user?.theme || localStorage.getItem('theme') || 'dark');
    return m;
  }, []);

  const loadCategories = useCallback(async () => {
    try { setCategories(await api.get('/categories')); } catch { /* z.B. noch nicht angemeldet */ }
  }, []);

  useEffect(() => { loadMe().then((m) => m.authed && loadCategories()); }, [loadMe, loadCategories]);

  const showToast = useCallback((text, kind = 'info') => {
    clearTimeout(toastTimer.current);
    setToast({ text, kind, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    const on = (e) => showToast(e.detail.text, e.detail.kind);
    window.addEventListener('wissen-toast', on);
    return () => window.removeEventListener('wissen-toast', on);
  }, [showToast]);

  const setTheme = useCallback(async (theme) => {
    localStorage.setItem('theme', theme);
    applyTheme(theme);
    setMe((m) => ({ ...m, user: { ...m.user, theme } }));
    await api.patch('/me', { theme }).catch(() => {});
  }, []);

  const patchPost = useCallback((post) => setPostPatches((p) => ({ ...p, [post.id]: post })), []);
  const withPatch = useCallback((post) => (postPatches[post.id] ? { ...post, ...postPatches[post.id] } : post), [postPatches]);

  /** Like / Speichern / Gelesen umschalten – mit sofortiger Rückmeldung in der Oberfläche. */
  const interact = useCallback(async (post, change) => {
    patchPost({ ...post, ...change });
    try {
      const updated = await api.post(`/posts/${post.id}/interact`, change);
      patchPost(updated);
      return updated;
    } catch (e) {
      patchPost(post);
      showToast(e.message, 'error');
    }
  }, [patchPost, showToast]);

  const value = useMemo(() => ({
    me, loadMe, user: me?.user, categories, loadCategories, toast, showToast, setTheme, interact, patchPost, withPatch,
  }), [me, loadMe, categories, loadCategories, toast, showToast, setTheme, interact, patchPost, withPatch]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
