import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { UPLOAD_DIR } from './db.js';
import { api } from './api.js';
import { startScheduler } from './importer.js';

const app = express();
app.disable('x-powered-by');

app.use('/api', api);
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));

// Gebautes Frontend ausliefern (npm run build); im Dev-Modus übernimmt Vite das.
const dist = path.resolve('client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`WISSEN läuft auf http://localhost:${port}`);
  if (process.env.NO_IMPORT !== '1') startScheduler();
});
