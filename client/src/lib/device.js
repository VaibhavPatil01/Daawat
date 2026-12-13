// A random id this browser keeps forever, so the same phone always lands on its own bill at a
// table: no login, no phone number. (crypto.getRandomValues also works on plain http over Wi-Fi,
// where crypto.randomUUID does not.)
const KEY = 'mezbaan:device';

export function deviceId() {
  let id = localStorage.getItem(KEY);
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY, id);
  }
  return id;
}
