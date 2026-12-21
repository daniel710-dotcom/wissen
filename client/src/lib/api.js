// Alle Daten-Anfragen der Oberfläche laufen über die lokale „API“ im Browser (lib/local/backend.js).
import { handle } from './local/backend.js';

async function request(method, url, body) {
  try {
    return await handle(method, url, body);
  } catch (e) {
    const err = new Error(e.message || 'Unbekannter Fehler');
    err.status = e.status || 500;
    if (err.status >= 500) console.error(e);
    throw err;
  }
}

export const api = {
  get: (u) => request('GET', u),
  post: (u, b) => request('POST', u, b ?? {}),
  put: (u, b) => request('PUT', u, b),
  patch: (u, b) => request('PATCH', u, b),
  del: (u) => request('DELETE', u),
};
