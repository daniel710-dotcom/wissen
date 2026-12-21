import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' -> funktioniert unter jeder Adresse, z. B. https://<name>.github.io/<repo>/
export default defineConfig({
  base: './',
  plugins: [react()],
  // Versionsstempel (Build-Zeitpunkt), sichtbar im Profil – so sieht man, ob ein Update angekommen ist
  define: { __BUILD__: JSON.stringify(new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' })) },
  server: { host: true, fs: { allow: ['..'] } },
});
