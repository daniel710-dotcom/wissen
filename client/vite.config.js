import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' -> funktioniert unter jeder Adresse, z. B. https://<name>.github.io/<repo>/
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true, fs: { allow: ['..'] } },
});
