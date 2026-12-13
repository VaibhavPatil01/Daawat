import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useOutletContext } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from '../lib/api';
import { defaultBaseUrl, menuUrl } from '../lib/bill';
import { useT } from '../lib/i18n';
import { brandVars } from '../lib/brand';
import { Icon, Spinner, toast } from '../components/ui';

// Soft QR: small rounded tiles for data and rounded corner eyes. Pure circles looked nice but
// failed to scan at large sizes in testing; 90% tiles with soft corners scan at every size.
function qrSvg(text, ink = '#24160e') {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'Q' });
  const n = modules.size;
  const eye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const w = 0.9, o = (1 - w) / 2, k = 0.32, s = w - 2 * k;
  const tile = (x, y) => `M${x + o + k} ${y + o}h${s}a${k} ${k} 0 0 1 ${k} ${k}v${s}a${k} ${k} 0 0 1 ${-k} ${k}h${-s}a${k} ${k} 0 0 1 ${-k} ${-k}v${-s}a${k} ${k} 0 0 1 ${k} ${-k}z`;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (modules.get(r, c) && !eye(r, c)) d += tile(c + 1, r + 1);
  }
  const eyes = [[0, 0], [0, n - 7], [n - 7, 0]].map(([r, c]) => {
    const cx = c + 4.5, cy = r + 4.5;
    return `<rect x="${c + 1.5}" y="${r + 1.5}" width="6" height="6" rx="2" fill="none" stroke="${ink}" stroke-width="1"/><rect x="${c + 3}" y="${r + 3}" width="3" height="3" rx="1.1" fill="${ink}"/>`;
  }).join('');
  const size = n + 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><path fill="${ink}" d="${d}"/>${eyes}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// Common table-stand sizes (width × height in mm). The card is designed at CARD_PX wide and
// scaled with CSS zoom when printing, so it comes out at exactly the chosen size.
const SIZES = [
  { id: 'a6', name: 'A6', w: 105, h: 148 },
  { id: '4x6', name: '4 × 6 in', w: 102, h: 152 },
  { id: 'small', name: 'Small', w: 75, h: 105 },
  { id: 'a5', name: 'A5', w: 148, h: 210 },
];
const CARD_PX = 296;
const MM_PX = 96 / 25.4;
const SIZE_KEY = 'mezbaan.qrSize';
// The design needs a card at least this tall for its width; a wider stand gets the card's
// height raised to fit, and the page says so.
const MIN_RATIO = 1.4;

function loadSize() {
  try {
    const v = JSON.parse(localStorage.getItem(SIZE_KEY));
    if (v && v.w > 0 && v.h > 0) return v;
  } catch { /* ignore */ }
  return { id: 'a6', w: 105, h: 148 };
}
const cm = (mm) => +(mm / 10).toFixed(1);

// Fit as many cards as possible on an A4 sheet: try portrait and landscape, keep the better one.
const PAGE_MARGIN = 6, GAP = 4;
function sheetLayout(w, h) {
  // +1mm slack per card so rounding in the browser never pushes a row onto the next page.
  const fit = (pw, ph) => Math.floor((pw - 2 * PAGE_MARGIN + GAP) / (w + GAP + 1)) * Math.floor((ph - 2 * PAGE_MARGIN + GAP) / (h + GAP + 1));
  const portrait = fit(210, 297), landscape = fit(297, 210);
  return landscape > portrait ? { orient: 'landscape', n: landscape } : { orient: 'portrait', n: Math.max(1, portrait) };
}

export default function QRStudio() {
  const { restaurant } = useOutletContext();
  const { t } = useT();
  const [tables, setTables] = useState(null);
  const [base, setBase] = useState('');
  const [qrs, setQrs] = useState({});
  const [size, setSize] = useState(loadSize);
  const printH = Math.max(size.h, Math.ceil(size.w * MIN_RATIO));
  const sheet = sheetLayout(size.w, printH);

  // Print every card, or just one: the others get no-print for the length of the print dialog.
  const [only, setOnly] = useState(null);
  function printCards(id) {
    flushSync(() => setOnly(id));
    window.print();
    setOnly(null);
  }

  function pickSize(next) {
    setSize(next);
    localStorage.setItem(SIZE_KEY, JSON.stringify(next));
  }
  function setCustom(key, val) {
    const mm = Math.round(Math.min(30, Math.max(5, Number(val) || 0)) * 10);
    pickSize({ ...size, id: 'custom', [key]: mm });
  }

  useEffect(() => {
    Promise.all([api('/tables'), api('/public/host-info').catch(() => ({ lan: [] }))]).then(([list, host]) => {
      setTables(list);
      setBase(defaultBaseUrl(restaurant, host.lan));
    });
  }, [restaurant]);

  useEffect(() => {
    if (!tables || !base) return;
    setQrs(Object.fromEntries(tables.map((x) => [x._id, qrSvg(menuUrl(base, restaurant.slug, x.code))])));
  }, [tables, base, restaurant.slug]);

  async function newCode(x) {
    if (!confirm(t('qr.newConfirm', { t: x.label }))) return;
    try {
      const updated = await api(`/tables/${x._id}/new-code`, { method: 'POST' });
      setTables((list) => list.map((y) => (y._id === x._id ? { ...y, code: updated.code } : y)));
      toast(t('qr.newDone', { t: x.label }));
    } catch (e) { toast(e.message, 'error'); }
  }

  if (!tables) return <Spinner page />;

  return (
    <div className="page">
      <div className="page-head no-print">
        <div>
          <h2 className="page-title">{t('nav.qr')}</h2>
          <p className="muted">{t('qr.sub')}</p>
        </div>
        <div className="qr-actions">
          <select className="input" value={size.id} aria-label={t('qr.size')} title={`${t('qr.sizeHint')} ${t('qr.perSheet', { n: sheet.n })}`} onChange={(e) => {
            const p = SIZES.find((x) => x.id === e.target.value);
            pickSize(p ? { id: p.id, w: p.w, h: p.h } : { ...size, id: 'custom' });
          }}>
            {SIZES.map((x) => <option key={x.id} value={x.id}>{x.name} · {cm(x.w)} × {cm(x.h)} cm</option>)}
            <option value="custom">{t('qr.custom')}</option>
          </select>
          {size.id === 'custom' && (
            <div className="qr-custom">
              <input className="input" type="number" min="5" max="30" step="0.5" defaultValue={cm(size.w)} onChange={(e) => setCustom('w', e.target.value)} aria-label={t('qr.w')} />
              <span>×</span>
              <input className="input" type="number" min="5" max="30" step="0.5" defaultValue={cm(size.h)} onChange={(e) => setCustom('h', e.target.value)} aria-label={t('qr.h')} />
              <span>cm</span>
            </div>
          )}
          <button className="btn btn-sm" onClick={() => printCards(null)} disabled={!Object.keys(qrs).length}><Icon name="printer" size={16} />{t('qr.printAll', { n: tables.length })}</button>
        </div>
      </div>
      {printH > size.h && <p className="qr-size-warn no-print">{t('qr.tooWide', { h: cm(printH) })}</p>}
      <style>{`@media print { @page { size: A4 ${sheet.orient}; margin: ${PAGE_MARGIN}mm; } }`}</style>

      <div className="qr-grid" style={{ '--qr-ratio': `${size.w} / ${printH}`, '--qr-zoom': (size.w * MM_PX) / CARD_PX, '--qr-card': `${CARD_PX}px` }}>
        {tables.map((x) => (
          <div key={x._id} className={`qr-wrap${only && only !== x._id ? ' no-print' : ''}`}>
            <div className="qr-card" style={brandVars(restaurant.brandColor)}>
              <span className="qr-rest logo-mark" role="img" aria-label={restaurant.name} />
              <h3 className="qr-title">{t('qr.title')}</h3>
              <p className="qr-kicker">{t('qr.kicker')}</p>
              <div className="qr-stage">
                <i className="qr-leaf" aria-hidden="true" />
                <div className="qr-code">
                  {qrs[x._id] ? <img src={qrs[x._id]} alt={t('qr.alt', { t: x.label })} /> : <Spinner />}
                </div>
                <i className="qr-leaf qr-leaf-r" aria-hidden="true" />
              </div>
              <p className="qr-hinglish">{t('qr.tagline')}</p>
              <div className="qr-base">
                <svg viewBox="0 0 300 28" preserveAspectRatio="none" aria-hidden="true"><path d="M0 28V14C60 -2 110 26 170 14S260 0 300 10V28Z" /></svg>
                <p className="qr-table"><small>{t('common.table')}</small>{x.label}</p>
                <p className="qr-note">{t('qr.note')}</p>
              </div>
            </div>
            <div className="qr-tools no-print">
              <a className="icon-chip" href={menuUrl(base, restaurant.slug, x.code)} target="_blank" rel="noreferrer" title={t('qr.open')} aria-label={t('qr.open')}><Icon name="external" size={16} /></a>
              <button className="icon-chip" onClick={() => printCards(x._id)} disabled={!qrs[x._id]} title={t('qr.printOne', { t: x.label })} aria-label={t('qr.printOne', { t: x.label })}><Icon name="printer" size={16} /></button>
              <button className="icon-chip" onClick={() => newCode(x)} title={t('qr.regen')} aria-label={t('qr.regen')}><Icon name="refresh" size={16} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
