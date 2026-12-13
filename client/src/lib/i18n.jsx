import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { STRINGS } from './strings';

export const LANGS = [
  { code: 'en', label: 'English', hint: 'English', locale: 'en-IN' },
  { code: 'hi', label: 'हिंदी', hint: 'Hindi', locale: 'hi-IN' },
  { code: 'mr', label: 'मराठी', hint: 'Marathi', locale: 'mr-IN' },
];
const INDEX = { en: 0, hi: 1, mr: 2 };
const KEY = 'mezbaan:lang';

// The language switch is hidden for now, so the app stays in English.
// To bring it back: set this to true and un-comment <LangSwitch /> in Landing, MenuPage, AdminLayout and Login.
export const LANG_SWITCH_ON = false;

function initialLang() {
  if (!LANG_SWITCH_ON) return 'en';
  const saved = localStorage.getItem(KEY);
  if (INDEX[saved] !== undefined) return saved;
  // First visit: follow the phone's language if it is Hindi or Marathi.
  const nav = (navigator.language || '').slice(0, 2);
  return INDEX[nav] !== undefined ? nav : 'en';
}

/**
 * t('c.items', { n: 3 }) → "3 items". With n === 1 a "<key>_one" entry wins if it exists.
 * Missing translations fall back to English, then to the key itself.
 */
export function translate(lang, key, vars) {
  const entry = (vars?.n === 1 && STRINGS[`${key}_one`]) || STRINGS[key];
  let s = entry ? entry[INDEX[lang]] ?? entry[0] : key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

const LangContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);

  const setLang = useCallback((code) => {
    localStorage.setItem(KEY, code);
    setLangState(code);
  }, []);

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  // Keep other tabs, and the demo phone inside the landing page, in the same language.
  useEffect(() => {
    const onStorage = (e) => LANG_SWITCH_ON && e.key === KEY && INDEX[e.newValue] !== undefined && setLangState(e.newValue);
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(() => {
    const locale = LANGS.find((l) => l.code === lang).locale;
    return {
      lang,
      setLang,
      locale,
      t: (key, vars) => translate(lang, key, vars),
      /** Dish or category name in the chosen language, falling back to English. */
      local: (obj) => (lang !== 'en' && obj?.nameLocal) || obj?.name || '',
      /** The other name, shown small under the main one. */
      other: (obj) => (lang !== 'en' && obj?.nameLocal ? obj.name : obj?.nameLocal) || '',
    };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useT = () => useContext(LangContext);
