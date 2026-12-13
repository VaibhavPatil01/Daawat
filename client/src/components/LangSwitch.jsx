import { useEffect, useRef, useState } from 'react';
import { LANGS, useT } from '../lib/i18n';
import { Icon } from './ui';

/** tone: "glass" on the coloured menu header, "dark" in the staff app, "light" on paper pages. */
export default function LangSwitch({ tone = 'light' }) {
  const { lang, setLang, t } = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const away = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const current = LANGS.find((l) => l.code === lang);
  return (
    <div className={`lang lang-${tone}`} ref={ref}>
      <button
        type="button" className="lang-btn" onClick={() => setOpen(!open)}
        aria-haspopup="listbox" aria-expanded={open} aria-label={`${t('lang.label')}: ${current.label}`}
      >
        <Icon name="globe" size={16} />
        <span>{current.label}</span>
        <Icon name="down" size={14} />
      </button>
      {open && (
        <ul className="lang-menu" role="listbox" aria-label={t('lang.label')}>
          {LANGS.map((l) => (
            <li key={l.code}>
              <button
                type="button" role="option" aria-selected={l.code === lang} className={l.code === lang ? 'on' : ''}
                onClick={() => { setLang(l.code); setOpen(false); }}
              >
                <b>{l.label}</b>
                {l.hint !== l.label && <small>{l.hint}</small>}
                {l.code === lang && <Icon name="check" size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
