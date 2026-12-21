import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import './index.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);

// Offline-Fähigkeit & Installierbarkeit (nur im fertigen Build)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Automatische Updates: Eine App auf dem Home-Bildschirm lädt sonst erst neu, wenn man sie ganz schließt.
// Beim Zurückkehren in die App (und alle 30 Minuten) wird geprüft, ob eine neue Version online ist.
if (import.meta.env.PROD) {
  // Fingerabdruck der Version: Namen aller gebauten Dateien (Skript und Design), sie ändern sich bei jeder Änderung
  const fingerprint = (srcs) => [...new Set(srcs.map((x) => x.split('/').pop()))].sort().join(',');
  const current = () => fingerprint([...document.querySelectorAll('script[src*="assets/"], link[rel="stylesheet"][href*="assets/"]')].map((el) => el.getAttribute('src') || el.getAttribute('href')));
  let lastCheck = 0;
  const checkForUpdate = async () => {
    if (Date.now() - lastCheck < 60_000) return;
    lastCheck = Date.now();
    try {
      const html = await (await fetch(`./index.html?v=${Date.now()}`, { cache: 'no-store' })).text();
      const online = fingerprint([...html.matchAll(/(?:src|href)="([^"]*assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]));
      // Pro Version nur einmal neu laden (falls ein Zwischenspeicher noch die alte Seite liefert)
      if (online && current() && online !== current() && sessionStorage.getItem('wissen-reloaded-for') !== online) {
        sessionStorage.setItem('wissen-reloaded-for', online);
        const reg = await navigator.serviceWorker?.getRegistration();
        await reg?.update().catch(() => {});
        location.reload();
      }
    } catch { /* offline: später erneut */ }
  };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkForUpdate());
  setInterval(() => document.visibilityState === 'visible' && checkForUpdate(), 30 * 60_000);
  window.addEventListener('load', () => setTimeout(checkForUpdate, 3000));
}
