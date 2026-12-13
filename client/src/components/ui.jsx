import { useEffect, useState } from 'react';
import { useT } from '../lib/i18n';
import { onBusy } from '../lib/busy';

const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  burger: 'M4 7h16M4 12h16M4 17h16',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M3 3l18 18M10.6 5.6q.7-.1 1.4-.1c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.9 3.6M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5q2.4 0 4.4-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  home: 'M4 10.5 12 4l8 6.5M6 9v11h12V9M10 20v-5h4v5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  up: 'M12 19V5M6 11l6-6 6 6',
  instagram: 'M7.5 3h9A4.5 4.5 0 0 1 21 7.5v9a4.5 4.5 0 0 1-4.5 4.5h-9A4.5 4.5 0 0 1 3 16.5v-9A4.5 4.5 0 0 1 7.5 3zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.3 6.7h.01',
  facebook: 'M15 3.5h-2.5A3.5 3.5 0 0 0 9 7v3H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7.5a1 1 0 0 1 1-1H15z',
  whatsapp: 'M3.5 20.5l1.4-4.2a8.5 8.5 0 1 1 3.2 3zM9 8.2c-.4 3.2 3.4 7 6.8 6.8l.9-1.7-2.2-1.1-1 .9a5 5 0 0 1-2.6-2.6l.9-1-1.1-2.2z',
  call: 'M21 16.4v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.6 5.2 2 2 0 0 1 4.6 3h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.6 10.8a16 16 0 0 0 4.6 4.6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
  check: 'M5 12.5l4.5 4.5L19 7',
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  concierge: 'M3 19h18M5 16a7 7 0 0 1 14 0zM12 6.5V9M10 6h4',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  water: 'M12 3s6 7 6 11.5a6 6 0 0 1-12 0C6 10 12 3 12 3z',
  flame: 'M12 3c.8 4 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.8 1.8-3.8 2.2-6 1 .8 1.8 2 1.8 3.2C11 8.4 11.4 5.4 12 3z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  tables: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  book: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5M9 7h6',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM18 14h2M14 18.5v1.5h2M18 18h2v2h-2zM6.5 6.5h1v1h-1zM16.5 6.5h1v1h-1zM6.5 16.5h1v1h-1z',
  chart: 'M4 20V11M10 20V5M16 20v-7M2.5 20h19',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  volume: 'M4 9h4l5-4v14l-5-4H4zM16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10',
  mute: 'M4 9h4l5-4v14l-5-4H4zM16.5 9.5l5 5M21.5 9.5l-5 5',
  printer: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
  chef: 'M7 13.5a3.7 3.7 0 1 1 1.6-7A3.8 3.8 0 0 1 15.4 6.5a3.7 3.7 0 1 1 1.6 7V19H7zM7 16h10',
  bag: 'M5 8h14l-1.2 12H6.2zM9 8V7a3 3 0 0 1 6 0v1',
  refresh: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14a6 6 0 0 1 3.5 6',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  power: 'M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  phone: 'M7 2h10v20H7zM11 18h2',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  dish: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7',
  leaf: 'M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l8-8',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.5 9h17M3.5 15h17M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3z',
};

export function Icon({ name, size = 20, stroke = 2, className, ...rest }) {
  return (
    <svg
      width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      className={className} {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The FSSAI-style square mark every Indian diner looks for first. */
export function DietMark({ diet = 'veg', size = 16 }) {
  const { t } = useT();
  const label = t(`diet.${diet}`);
  return (
    <span className={`diet diet-${diet}`} style={{ '--s': `${size}px` }} title={label} role="img" aria-label={label}>
      <span />
    </span>
  );
}

export function Spice({ level }) {
  const { t } = useT();
  if (!level) return null;
  const label = t(`spice.${level}`);
  return (
    <span className="spice" title={label} aria-label={label}>
      {Array.from({ length: level }, (_, i) => <Icon key={i} name="flame" size={13} stroke={2.2} />)}
    </span>
  );
}

export function Switch({ checked, onChange, label, tone, disabled }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      className={`switch ${checked ? 'on' : ''} ${tone ? `switch-${tone}` : ''}`}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
    >
      <span />
    </button>
  );
}

export function Sheet({ open, onClose, children, className = '', label }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className={`sheet ${className}`} role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        {children}
      </div>
    </div>
  );
}

let pushToast;
export function toast(message, tone = 'info') {
  pushToast?.({ id: Math.random(), message, tone });
}

export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    pushToast = (t) => {
      setItems((list) => [...list.slice(-2), t]);
      setTimeout(() => setItems((list) => list.filter((x) => x.id !== t.id)), 3200);
    };
    return () => { pushToast = undefined; };
  }, []);
  return (
    <div className="toaster" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <Icon name={{ error: 'x', soon: 'clock' }[t.tone] || 'check'} size={16} />
          {t.message}
        </div>
      ))}
    </div>
  );
}

// While a button's API call runs: taps are blocked at once (no double orders), and if the call
// takes more than a moment a spinner shows in the middle of the screen. Mounted once in main.jsx.
export function BusyOverlay() {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => onBusy((n) => setBusy(n > 0)), []);
  useEffect(() => {
    if (!busy) { setShown(false); return; }
    const timer = setTimeout(() => setShown(true), 250); // quick calls finish without a flash
    return () => clearTimeout(timer);
  }, [busy]);
  if (!busy) return null;
  return (
    <div className={`busy ${shown ? 'show' : ''}`} role="status" aria-live="polite" aria-label={shown ? t('common.loading') : undefined}>
      {shown && <span className="busy-ring" />}
    </div>
  );
}

// page: the whole screen is loading, so the dots sit in the middle of the screen.
export function Spinner({ page = false }) {
  const { t } = useT();
  return <div className={`spinner ${page ? 'page' : ''}`} role="status" aria-label={t('common.loading')}><span /><span /><span /></div>;
}
