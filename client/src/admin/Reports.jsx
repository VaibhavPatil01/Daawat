import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useT } from '../lib/i18n';
import { rupee } from '../lib/format';
import { DietMark, Icon, Spinner, toast } from '../components/ui';

/* ---------- Periods ---------- */

// Local calendar dates as 'YYYY-MM-DD' (en-CA formats that way).
const keyOf = (d) => d.toLocaleDateString('en-CA');
const addDays = (key, n) => { const d = new Date(`${key}T12:00:00`); d.setDate(d.getDate() + n); return keyOf(d); };
const PRESETS = ['today', 'yesterday', '7d', '30d', 'month', 'custom'];

function presetPeriod(id) {
  const today = keyOf(new Date());
  switch (id) {
    case 'yesterday': { const y = addDays(today, -1); return { from: y, to: y }; }
    case '7d': return { from: addDays(today, -6), to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case 'month': return { from: `${today.slice(0, 8)}01`, to: today };
    default: return { from: today, to: today };
  }
}

const pct = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const shortRupee = (v) => (v >= 100000 ? `₹${+(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${+(v / 1000).toFixed(1)}k` : `₹${Math.round(v)}`);
const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

export default function Reports() {
  const { t, local, locale } = useT();
  const [preset, setPreset] = useState('today');
  const [period, setPeriod] = useState(() => presetPeriod('today'));
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(false);
    const asked = `${period.from}|${period.to}`;
    api(`/reports?from=${period.from}&to=${period.to}`)
      .then((d) => alive && setData({ ...d, asked }))
      .catch((e) => { if (alive) { setError(true); toast(e.message, 'error'); } });
    return () => { alive = false; };
  }, [period]);

  function choose(id) {
    setPreset(id);
    if (id !== 'custom') setPeriod(presetPeriod(id));
  }

  // Only show data that belongs to the period on screen (avoids drawing a new period with old numbers).
  const ready = data?.asked === `${period.from}|${period.to}` ? data : null;

  const dateFmt = useMemo(() => new Intl.DateTimeFormat(`${locale}-u-nu-latn`, { day: 'numeric', month: 'short', timeZone: 'UTC' }), [locale]);
  const fmtDay = (key) => dateFmt.format(new Date(`${key}T00:00:00Z`));
  const periodText = (from, to) => (from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}`);

  const today = keyOf(new Date());
  const span = ready?.days || 1;
  const prevTo = addDays(period.from, -1);
  const prevFrom = addDays(period.from, -span);
  const vsText = preset === 'today' ? t('rp.vsYesterday') : t('rp.vsPrev', { p: periodText(prevFrom, prevTo) });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">{t('nav.reports')}</h2>
          <p className="muted">{t('rp.sub')}</p>
        </div>
        <button className="btn btn-sm btn-ghost-dark" onClick={() => downloadCsv(period, t)} disabled={!ready || !ready.bills}>
          <Icon name="download" size={16} />{t('rp.csv')}
        </button>
      </div>

      <div className="rp-filters">
        <div className="seg rp-presets">
          {PRESETS.map((k) => <button key={k} className={preset === k ? 'on' : ''} onClick={() => choose(k)}>{t(`rp.p.${k}`)}</button>)}
        </div>
        {preset === 'custom' && (
          <RangePicker from={period.from} to={period.to} max={today} label={periodText(period.from, period.to)} openOnMount
            onChange={(from, to) => setPeriod({ from, to })} />
        )}
        {preset !== 'custom' && <span className="rp-period">{periodText(period.from, period.to)}</span>}
      </div>

      {error && !ready ? <p className="rp-empty">{t('rp.loadFail')}</p> : !ready ? <Spinner page /> : (
        <>
          {ready.openTables > 0 && period.to === today && (
            <p className="rp-live"><i />{t(ready.openTables === 1 ? 'rp.live_one' : 'rp.live', { amt: rupee(ready.running), n: ready.openTables })}</p>
          )}

          <div className="kpis">
            <Kpi hero label={t('rp.sales')} value={rupee(ready.sales)} delta={pct(ready.sales, ready.prev.sales)} vs={vsText} />
            <Kpi label={t('rp.bills')} value={ready.bills} delta={pct(ready.bills, ready.prev.bills)} vs={vsText} />
            <Kpi label={t('rp.avgBill')} value={rupee(ready.avgBill)} delta={pct(ready.avgBill, ready.prev.avgBill)} vs={vsText} />
            <Kpi label={t('rp.ordersCol')} value={ready.orders} delta={pct(ready.orders, ready.prev.orders)} vs={vsText}
              sub={[t('rp.dishesSold', { n: ready.itemsSold }), ready.rejected ? t('rp.rejected', { n: ready.rejected }) : null].filter(Boolean).join(' · ')} />
            <Kpi label={t('rp.kitchenTime')} value={ready.avgPrepMinutes == null ? '–' : t('common.min', { n: ready.avgPrepMinutes })} sub={t('rp.orderToReady')} />
          </div>

          <SalesCard data={ready} fmtDay={fmtDay} />

          <div className="report-cols">
            <DishesCard data={ready} local={local} />
            <BusyCard data={ready} />
          </div>

          <div className="report-cols">
            <CategoryCard data={ready} local={local} />
            <MoneyCard data={ready} />
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- Date range picker (themed; the browser's own picker cannot be styled) ---------- */

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const pad2 = (n) => String(n).padStart(2, '0');

function RangePicker({ from, to, max, label, onChange, openOnMount }) {
  const { t, locale } = useT();
  const [open, setOpen] = useState(!!openOnMount);
  const [month, setMonth] = useState(to.slice(0, 7));   // 'YYYY-MM' on screen
  const [start, setStart] = useState(null);             // first click, waiting for the second
  const [hover, setHover] = useState(null);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) { setOpen(false); setStart(null); } };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); setStart(null); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;             // Monday-first grid
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${pad2(i + 1)}`)];
  const shift = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(`${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`); };
  const title = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first);

  // While choosing, the range follows the pointer; otherwise it shows the current period.
  const [lo, hi] = start ? [start, hover || start].sort() : [from, to];

  function pickDay(k) {
    if (!start) { setStart(k); return; }
    const [a, b] = [start, k].sort();
    onChange(a, b);
    setStart(null);
    setOpen(false);
  }

  return (
    <div className="rp-range" ref={box}>
      <button className={`rp-range-btn ${open ? 'on' : ''}`} onClick={() => { setOpen(!open); setStart(null); }} aria-expanded={open}>
        <Icon name="calendar" size={16} />{label}<Icon name="down" size={14} />
      </button>
      {open && (
        <div className="cal" role="dialog" aria-label={t('rp.pickDates')}>
          <div className="cal-head">
            <button className="cal-nav" onClick={() => shift(-1)} aria-label={t('rp.prevMonth')}><Icon name="left" size={16} /></button>
            <b>{title}</b>
            <button className="cal-nav" onClick={() => shift(1)} disabled={month >= max.slice(0, 7)} aria-label={t('rp.nextMonth')}><Icon name="right" size={16} /></button>
          </div>
          <div className="cal-grid" onMouseLeave={() => setHover(null)}>
            {WEEK.map((d) => <span key={d} className="cal-wd">{t(`rp.wd.${d}`)}</span>)}
            {cells.map((k, i) => {
              if (!k) return <span key={`b${i}`} />;
              const cls = ['cal-day',
                k >= lo && k <= hi ? 'in' : '',
                k === lo ? 'lo' : '', k === hi ? 'hi' : '',
                k === max ? 'today' : ''].filter(Boolean).join(' ');
              return (
                <button key={k} className={cls} disabled={k > max} onClick={() => pickDay(k)} onMouseEnter={() => setHover(k)}>
                  {+k.slice(8)}
                </button>
              );
            })}
          </div>
          <p className="cal-hint">{start ? t('rp.pickEnd') : t('rp.pickStart')}</p>
        </div>
      )}
    </div>
  );
}

/* ---------- KPI tile ---------- */

function Kpi({ label, value, sub, hero, delta, vs }) {
  const { t } = useT();
  return (
    <div className={`kpi ${hero ? 'kpi-hero' : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
      {delta != null && (
        <small className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`} title={vs}>
          {delta > 0 ? '▲' : delta < 0 ? '▼' : '='} {t('rp.delta', { n: Math.abs(delta) })} <em>{vs}</em>
        </small>
      )}
      {sub && <small>{sub}</small>}
    </div>
  );
}

/* ---------- Sales over time ---------- */

function SalesCard({ data, fmtDay }) {
  const { t } = useT();
  const [asTable, setAsTable] = useState(false);
  const hourly = data.days === 1;
  const raw = hourly ? trimHours(data.series) : data.series;
  const series = raw.map((s) => ({
    key: s.key,
    label: hourly ? hourLabel(+s.key) : fmtDay(s.key),
    value: s.value,
    tip: [t('rp.salesAmt', { amt: rupee(s.value) }), t(s.orders === 1 ? 'common.orders_one' : 'common.orders', { n: s.orders })],
  }));
  const best = data.series.reduce((b, s) => (s.value > (b?.value || 0) ? s : b), null);

  return (
    <section className="card chart-card">
      <div className="card-head">
        <h3>{hourly ? t('rp.byHour') : t('rp.byDay')}</h3>
        {best && <span className="muted small">{t(hourly ? 'rp.bestHour' : 'rp.bestDay', { p: hourly ? hourLabel(+best.key) : fmtDay(best.key), amt: rupee(best.value) })}</span>}
        <button className="link-btn" onClick={() => setAsTable(!asTable)}>{t(asTable ? 'rp.showChart' : 'rp.showTable')}</button>
      </div>
      {!data.sales ? <p className="rp-empty">{t('rp.noSales')}</p>
        : asTable ? <SeriesTable series={raw.map((s, i) => ({ ...s, label: series[i].label }))} />
          : <BarChart series={series} fmt={shortRupee} aria={t('rp.chartAria')} />}
    </section>
  );
}

/* ---------- Dishes ---------- */

function DishesCard({ data, local }) {
  const { t } = useT();
  const [by, setBy] = useState('qty');
  const [all, setAll] = useState(false);
  const [showUnsold, setShowUnsold] = useState(false);
  const rows = [...data.items].sort((a, b) => b[by] - a[by]);
  const list = all ? rows : rows.slice(0, 8);
  const max = rows[0]?.[by] || 1;

  return (
    <section className="card">
      <div className="card-head">
        <h3>{t('rp.topDishes')}</h3>
        <div className="seg seg-sm">
          <button className={by === 'qty' ? 'on' : ''} onClick={() => setBy('qty')}>{t('rp.plates')}</button>
          <button className={by === 'amount' ? 'on' : ''} onClick={() => setBy('amount')}>{t('rp.sales')}</button>
        </div>
      </div>
      {rows.length === 0 ? <p className="rp-empty">{t('rp.noOrders')}</p> : (
        <ol className="top-items">
          {list.map((it, i) => (
            <li key={`${it.name}-${i}`}>
              <span className="rank">{i + 1}</span>
              <div className="top-body">
                <div className="top-line">
                  <span><DietMark diet={it.diet} size={11} />{local(it)}</span>
                  <b>{by === 'qty' ? it.qty : rupee(it.amount)}<small className="muted"> · {by === 'qty' ? rupee(it.amount) : t('rp.platesN', { n: it.qty })}</small></b>
                </div>
                <div className="meter"><span style={{ width: `${(it[by] / max) * 100}%` }} /></div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {rows.length > 8 && <button className="link-btn rp-more" onClick={() => setAll(!all)}>{all ? t('rp.showLess') : t('rp.showAll', { n: rows.length })}</button>}

      {data.notSold.length > 0 && (
        <div className="rp-unsold">
          <button className="rp-unsold-head" onClick={() => setShowUnsold(!showUnsold)} aria-expanded={showUnsold}>
            <span><b>{t(data.notSold.length === 1 ? 'rp.notSold_one' : 'rp.notSold', { n: data.notSold.length })}</b> {t('rp.notSoldHint')}</span>
            <Icon name="down" size={16} />
          </button>
          {showUnsold && <p>{data.notSold.map((m) => local(m)).join(' · ')}</p>}
        </div>
      )}
    </section>
  );
}

/* ---------- Busy times ---------- */

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function BusyCard({ data }) {
  const { t } = useT();
  const canWeek = data.days >= 7;
  const [view, setView] = useState('hours');
  const mode = canWeek ? view : 'hours';

  let series, note = null;
  if (mode === 'hours') {
    const hours = trimHours(data.busyHours.map((n, h) => ({ key: String(h), value: n, orders: n })));
    series = hours.map((s) => ({ key: s.key, label: hourLabel(+s.key), value: s.value, tip: [t(s.value === 1 ? 'common.orders_one' : 'common.orders', { n: s.value })] }));
    const peak = data.busyHours.indexOf(Math.max(...data.busyHours));
    if (data.busyHours[peak]) note = t('rp.peakHour', { h: `${hourLabel(peak)}–${hourLabel((peak + 1) % 24)}` });
  } else {
    // Monday first, as a restaurant week reads; values are average sales on that weekday.
    const order = [1, 2, 3, 4, 5, 6, 0];
    series = order.map((d) => {
      const w = data.weekdays[d];
      const avg = w.days ? Math.round(w.sales / w.days) : 0;
      return { key: String(d), label: t(`rp.wd.${WEEKDAYS[d]}`), value: avg, tip: [t('rp.avgSales', { amt: rupee(avg) }), t('rp.overDays', { n: w.days })] };
    });
    const best = series.reduce((b, s) => (s.value > (b?.value || 0) ? s : b), null);
    if (best) note = t('rp.bestWeekday', { d: best.label });
  }
  const empty = !series.some((s) => s.value);

  return (
    <section className="card">
      <div className="card-head">
        <h3>{t('rp.busy')}</h3>
        {canWeek && (
          <div className="seg seg-sm">
            <button className={mode === 'hours' ? 'on' : ''} onClick={() => setView('hours')}>{t('rp.hours')}</button>
            <button className={mode === 'week' ? 'on' : ''} onClick={() => setView('week')}>{t('rp.weekdays')}</button>
          </div>
        )}
      </div>
      <p className="muted small rp-note">{mode === 'hours' ? t('rp.busyHoursSub') : t('rp.busyWeekSub')}</p>
      {empty ? <p className="rp-empty">{t('rp.noOrders')}</p> : (
        <>
          <BarChart series={series} fmt={mode === 'hours' ? (v) => String(Math.round(v)) : shortRupee} aria={t('rp.busy')} compact />
          {note && <p className="rp-insight"><Icon name="bolt" size={14} />{note}</p>}
        </>
      )}
    </section>
  );
}

/* ---------- Categories ---------- */

function CategoryCard({ data, local }) {
  const { t } = useT();
  const sum = data.byCategory.reduce((a, c) => a + c.amount, 0);
  return (
    <section className="card">
      <div className="card-head"><h3>{t('rp.byCategory')}</h3><span className="muted small">{t('rp.beforeTax')}</span></div>
      {data.byCategory.length === 0 ? <p className="rp-empty">{t('rp.noOrders')}</p> : data.byCategory.map((c) => {
        const share = sum ? Math.round((c.amount / sum) * 100) : 0;
        return (
          <div key={c.name} className="pay-row">
            <div className="top-line"><span>{local(c)}</span><span><b>{rupee(c.amount)}</b><small className="muted"> · {share}%</small></span></div>
            <div className="meter"><span style={{ width: `${share}%` }} /></div>
          </div>
        );
      })}
    </section>
  );
}

/* ---------- Payments & bill details ---------- */

function MoneyCard({ data }) {
  const { t } = useT();
  const methodTotal = Object.values(data.byMethod).reduce((a, b) => a + b, 0);
  const topTables = data.byTable.slice(0, 3);
  return (
    <section className="card">
      <div className="card-head"><h3>{t('rp.howPaid')}</h3></div>
      {['upi', 'cash', 'card'].map((k) => {
        const share = methodTotal ? Math.round((data.byMethod[k] / methodTotal) * 100) : 0;
        return (
          <div key={k} className="pay-row">
            <div className="top-line"><span>{t(`pay.${k}`)}</span><span><b>{rupee(data.byMethod[k])}</b><small className="muted"> · {share}%</small></span></div>
            <div className="meter"><span style={{ width: `${share}%` }} /></div>
          </div>
        );
      })}
      <dl className="rp-facts">
        <div><dt>{t('rp.taxCollected')}</dt><dd>{rupee(data.tax)}</dd></div>
        <div><dt>{t('rp.discounts')}</dt><dd>{rupee(data.discount)}</dd></div>
        {topTables.length > 0 && <div><dt>{t('rp.topTables')}</dt><dd>{topTables.map((x) => `${x.label} (${shortRupee(x.sales)})`).join(', ')}</dd></div>}
      </dl>
    </section>
  );
}

/* ---------- Chart ---------- */

// Show only hours that had activity (with a little padding), not 24 empty slots.
function trimHours(series) {
  const active = series.map((s, i) => (s.value || s.orders ? i : -1)).filter((i) => i >= 0);
  if (!active.length) return series.slice(11, 24);
  return series.slice(Math.max(0, active[0] - 1), Math.min(24, active[active.length - 1] + 2));
}

// Pick a round step for 4 grid intervals (e.g. 6k → 0, 6k, 12k, 18k, 24k), so tick labels read cleanly.
const TICKS = 4;
function niceMax(v) {
  if (v <= 0) return 4;
  const raw = v / TICKS;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * p >= raw) * p * TICKS;
}

// Drawn at the box's real pixel width, so text stays 11px and bars stay thin on any screen.
function useWidth(fallback) {
  const ref = useRef(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function BarChart({ series, fmt, aria, compact }) {
  const [hover, setHover] = useState(null);
  const [ref, W] = useWidth(compact ? 520 : 760);
  const H = compact ? 200 : 240, pad = { l: 48, r: 8, t: 16, b: 30 };
  const max = niceMax(Math.max(...series.map((s) => s.value)));
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const step = iw / series.length;
  const bw = Math.max(3, Math.min(compact ? 28 : 34, step * 0.62));
  const y = (v) => pad.t + ih - (v / max) * ih;
  const ticks = Array.from({ length: TICKS + 1 }, (_, i) => (i * max) / TICKS);
  const labelEvery = Math.ceil(series.length / Math.max(3, Math.floor(iw / 64)));

  return (
    <div className="chart" ref={ref} onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={aria}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="axis">{fmt(v)}</text>
          </g>
        ))}
        {series.map((s, i) => {
          const x = pad.l + i * step + (step - bw) / 2;
          const h = Math.max(0, pad.t + ih - y(s.value));
          const r = Math.min(4, h / 2, bw / 2);
          return (
            <g key={s.key} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}>
              <rect x={pad.l + i * step} y={pad.t} width={step} height={ih} fill="transparent" />
              {h > 0 && (
                <path
                  className={`bar ${hover === i ? 'on' : ''}`}
                  d={`M${x},${pad.t + ih} V${y(s.value) + r} Q${x},${y(s.value)} ${x + r},${y(s.value)} H${x + bw - r} Q${x + bw},${y(s.value)} ${x + bw},${y(s.value) + r} V${pad.t + ih} Z`}
                />
              )}
              {i % labelEvery === 0 && <text x={x + bw / 2} y={H - 8} textAnchor="middle" className="axis">{s.label}</text>}
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} className="baseline" />
      </svg>
      {hover !== null && (
        <div className="tooltip" style={{ left: `${((pad.l + hover * step + step / 2) / W) * 100}%`, top: `${(y(series[hover].value) / H) * 100}%` }}>
          <b>{series[hover].label}</b>
          {series[hover].tip.map((line) => <span key={line}>{line}</span>)}
        </div>
      )}
    </div>
  );
}

function SeriesTable({ series }) {
  const { t } = useT();
  const rows = series.filter((s) => s.value || s.orders);
  return (
    <table className="data-table">
      <thead><tr><th>{t('rp.period')}</th><th>{t('rp.sales')}</th><th>{t('rp.ordersCol')}</th></tr></thead>
      <tbody>{rows.map((s) => <tr key={s.key}><td>{s.label}</td><td>{rupee(s.value)}</td><td>{s.orders}</td></tr>)}</tbody>
    </table>
  );
}

/* ---------- CSV ---------- */

async function downloadCsv(period, t) {
  try {
    const bills = await api(`/reports/bills?from=${period.from}&to=${period.to}`, { busy: true });
    const head = ['Date', 'Time', 'Table', 'Payment', 'Subtotal', 'Discount', 'Service charge', 'Tax', 'Round off', 'Total'];
    const cell = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
    const lines = bills.map((b) => {
      const d = new Date(b.closedAt);
      return [keyOf(d), d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }), b.table, b.method,
        b.subtotal, b.discount || 0, b.serviceCharge || 0, b.tax || 0, b.roundOff || 0, b.total].map(cell).join(',');
    });
    const blob = new Blob([`﻿${[head.join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `bills_${period.from}_to_${period.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { toast(e.message || t('rp.loadFail'), 'error'); }
}
