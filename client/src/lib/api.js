import { deviceId } from './device';
import { startBusy } from './busy';

// Where the API lives. Empty in development (Vite proxies /api to localhost:5000); on Vercel set
// VITE_API_URL to the backend's address, e.g. https://daawat-api.onrender.com
export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

const TOKEN_KEY = 'mezbaan_token';

export const auth = {
  get token() {
    return localStorage.getItem(TOKEN_KEY);
  },
  set(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  },
};

// busy: show the centre spinner while this call runs. On by default for anything that changes data
// (a button was pressed); pass busy: true for a GET started by a button, busy: false to keep a write quiet.
export async function api(path, { method = 'GET', body, busy = method !== 'GET' } = {}) {
  const done = busy ? startBusy() : null;
  try {
    return await send(path, method, body, busy);
  } finally {
    done?.();
  }
}

async function send(path, method, body, busy) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = auth.token;
  if (token && !path.startsWith('/public')) headers.Authorization = `Bearer ${token}`;
  // Customer calls carry this phone's id: it decides which bill on the table is theirs.
  if (path.startsWith('/public')) headers['X-Device'] = deviceId();

  // A busy call blocks the screen, so it must not hang for ever. 60s leaves room for a free
  // server that is waking up (about 50s).
  const ctrl = busy ? new AbortController() : null;
  const timer = ctrl && setTimeout(() => ctrl.abort(), 60_000);
  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl?.signal });
  } catch {
    throw new Error(ctrl?.signal.aborted ? 'Server jawab nahi de raha, dobara try karein' : 'Internet connection check karein');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('auth:expired'));
    const err = new Error(data.error || 'Kuch gadbad ho gayi');
    err.status = res.status;
    throw err;
  }
  return data;
}
