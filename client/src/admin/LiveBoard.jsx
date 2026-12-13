import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useSocket } from '../lib/socket';
import { useT } from '../lib/i18n';
import { CANCEL_ASKED, billName, clock, minutesSince, useNow } from '../lib/format';
import { DietMark, Icon, Spinner, toast } from '../components/ui';
import { useKotPrinter } from './Kot';
import OrderPad from './OrderPad';

// Two steps, the way a small Indian kitchen works: someone accepts the order (KOT goes in), and the
// waiter marks it served when the plates reach the table. A separate "ready" tap is skipped:
// in a small place the cook just calls out, and an extra tap per order is not worth it.
// Older 'ready' orders still show in the kitchen lane.
const COLUMNS = ['placed', 'preparing'];
const LANE_OF = (s) => (s === 'ready' ? 'preparing' : s);
// Minutes after which a ticket turns amber, then red.
const LIMITS = { placed: [3, 6], preparing: [15, 25], ready: [15, 25] };
// A long ticket shows this many dishes, then "+N more".
const SHORT = 5;
const REJECT_REASONS = ['rr.finished', 'rr.closing', 'rr.duplicate', 'rr.cancelled'];
// Already cooking: usually the guest changed their mind, so that reason comes first.
const CANCEL_REASONS = ['rr.cancelled', 'rr.finished', 'rr.duplicate'];
// "Customer cancelled" is saved as a fixed text so the guest's phone shows "Cancelled as you asked".
const reasonText = (t, r) => (r === 'rr.cancelled' ? CANCEL_ASKED : t(r));
const EMPTY_ICON = { placed: 'bell', preparing: 'flame' };
const REQUEST_ICON ={ waiter: 'concierge', water: 'water', bill: 'receipt' };

const byCreated = (a, b) => new Date(a.createdAt) - new Date(b.createdAt);

export default function LiveBoard() {
  const { t } = useT();
  const [orders, setOrders] = useState(null);
  const [requests, setRequests] = useState([]);
  const [fresh, setFresh] = useState(() => new Set());
  const [taking, setTaking] = useState(false);
  const [printKot, kotNode] = useKotPrinter();
  const now = useNow(15_000);

  const load = useCallback(() =>
    Promise.all([api('/orders/active'), api('/requests')]).then(([o, r]) => { setOrders(o); setRequests(r); }), []);
  useEffect(() => { load(); }, [load]);

  const upsert = (o) => setOrders((list) => {
    const rest = (list || []).filter((x) => x._id !== o._id);
    return ['served', 'rejected'].includes(o.status) ? rest : [...rest, o].sort(byCreated);
  });

  useSocket(null, {
    connect: load,
    'order:new': (o) => {
      upsert(o);
      setFresh((s) => new Set(s).add(o._id));
      setTimeout(() => setFresh((s) => { const n = new Set(s); n.delete(o._id); return n; }), 6000);
    },
    'order:updated': upsert,
    'request:new': (r) => setRequests((list) => [...list.filter((x) => x._id !== r._id), r]),
    'request:done': (r) => setRequests((list) => list.filter((x) => x._id !== r._id)),
    'session:closed': load,
  });

  async function move(order, status, reason) {
    try {
      upsert(await api(`/orders/${order._id}/status`, { method: 'PATCH', body: { status, reason } }));
      if (status === 'served') toast(t('tk.servedToast', { t: order.tableLabel }));
    } catch (e) {
      toast(e.message, 'error');
      load();
    }
  }

  async function doneRequest(r) {
    try {
      await api(`/requests/${r._id}/done`, { method: 'PATCH' });
      setRequests((list) => list.filter((x) => x._id !== r._id));
    } catch (e) { toast(e.message, 'error'); }
  }

  const goFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

  if (!orders) return <Spinner page />;
  return (
    <div className="page board-page">
      <div className="page-head">
        <div>
          <h2 className="page-title">{t('nav.live')}</h2>
          <p className="muted">{t('lb.sub')}</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-ghost btn-sm kitchen-btn" onClick={goFullscreen}><Icon name="external" size={16} />{t('lb.kitchenScreen')}</button>
          <button className="btn btn-sm" onClick={() => setTaking(true)}><Icon name="plus" size={16} />{t('op.new')}</button>
        </div>
      </div>

      {requests.length > 0 && (
        <div className="alerts">
          {requests.map((r) => (
            <div key={r._id} className={`alert alert-${r.type}`}>
              <span className="alert-icon"><Icon name={REQUEST_ICON[r.type]} size={18} /></span>
              <span>{t(`req.${r.type}`, { t: billName(r.tableLabel, r.letter) })}{r.by && <em className="alert-by"> · {r.by}</em>}</span>
              <small>{minutesSince(r.createdAt, now)}m</small>
              {r.type === 'bill'
                ? <Link className="btn btn-sm btn-haldi" to={`/admin/tables?open=${r.table}${r.session ? `&bill=${r.session}` : ''}`}>{t('lb.openBill')}</Link>
                : <button className="btn btn-sm btn-haldi" onClick={() => doneRequest(r)}><Icon name="check" size={16} />{t('lb.done')}</button>}
            </div>
          ))}
        </div>
      )}

      <div className="board">
        {COLUMNS.map((status) => {
          const list = orders.filter((o) => LANE_OF(o.status) === status);
          return (
            <section key={status} className={`lane lane-${status}`}>
              <h3 className="lane-head"><span>{t(`lane.${status}`)}</span><b>{list.length}</b></h3>
              <div className="lane-body">
                {list.length === 0 && <p className="lane-empty"><i><Icon name={EMPTY_ICON[status]} size={22} /></i>{t(`lane.${status}.empty`)}</p>}
                {list.map((o) => <Ticket key={o._id} order={o} now={now} fresh={fresh.has(o._id)} onMove={move} onPrint={printKot} />)}
              </div>
            </section>
          );
        })}
      </div>
      <OrderPad open={taking} onClose={() => setTaking(false)} onPlaced={(o) => { setTaking(false); upsert(o); }} />
      {kotNode}
    </div>
  );
}

function Ticket({ order, now, fresh, onMove, onPrint }) {
  const { t, local } = useT();
  const [struck, setStruck] = useState(() => new Set());
  const [rejecting, setRejecting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const count = order.items.reduce((s, l) => s + l.qty, 0);
  // Long tickets fold so a 12-dish order does not push the rest of the lane off screen.
  const folded = !expanded && order.items.length > SHORT + 1;
  const shown = folded ? order.items.slice(0, SHORT) : order.items;
  const since = order.history.findLast?.((h) => h.status === order.status)?.at || order.createdAt;
  const age = minutesSince(since, now);
  const [warn, late] = LIMITS[order.status];
  const ageClass = age >= late ? 'late' : age >= warn ? 'warn' : '';
  const toggle = (i) => setStruck((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });

  return (
    <article className={`ticket ${fresh ? 'fresh' : ''} ${ageClass}`}>
      <header className="ticket-head">
        <div className="ticket-table"><small>{t('common.table')}</small><b>{billName(order.tableLabel, order.bill)}</b></div>
        <div className="ticket-meta">
          <span>{t('tk.kot', { n: order.orderNo })} · {t('tk.items', { n: count })}</span>
          <span>{clock(order.createdAt)}{order.source === 'staff' && <> · {t('tk.waiter')}</>}{order.source === 'web' && <> · {t('tk.web')}</>}</span>
        </div>
        <span className="ticket-timer" title={t('tk.stageMinutes')}><Icon name="clock" size={13} stroke={2.5} />{age}m</span>
        <button className="ticket-print" onClick={() => onPrint(order)} title={t('tk.printKot')} aria-label={t('tk.printKot')}><Icon name="printer" size={15} /></button>
      </header>
      {order.customerName && <p className="ticket-who">{t('tk.for', { name: order.customerName })}</p>}
      <ul className="ticket-items">
        {shown.map((it, i) => (
          <li key={i} className={struck.has(i) ? 'struck' : ''} onClick={() => toggle(i)}>
            <span className="ticket-qty">{it.qty}</span>
            <span className="ticket-name"><DietMark diet={it.diet} size={11} />{local(it)}{it.note && <em>{it.note}</em>}</span>
          </li>
        ))}
      </ul>
      {order.items.length > SHORT + 1 && (
        <button className="ticket-more" onClick={() => setExpanded(!expanded)}>
          {expanded ? t('tk.less') : t('tk.more', { n: order.items.length - SHORT })}
        </button>
      )}
      {order.note && <p className="ticket-note"><Icon name="note" size={14} />{order.note}</p>}

      {rejecting ? (
        <div className="reject-box">
          <p>{t(order.status === 'placed' ? 'tk.rejectWhy' : 'tk.cancelWhy')}</p>
          <div className="reject-reasons">
            {(order.status === 'placed' ? REJECT_REASONS : CANCEL_REASONS).map((r) => (
              <button key={r} onClick={() => onMove(order, 'rejected', reasonText(t, r))}>{t(r)}</button>
            ))}
          </div>
          <button className="link-btn" onClick={() => setRejecting(false)}>{t(order.status === 'placed' ? 'common.cancel' : 'tk.keepCooking')}</button>
        </div>
      ) : (
        <footer className="ticket-actions">
          {order.status === 'placed' && (
            <>
              <button className="btn btn-sm btn-ghost-dark" onClick={() => setRejecting(true)}>{t('tk.reject')}</button>
              <button className="btn btn-sm btn-go" onClick={() => onMove(order, 'preparing')}><Icon name="check" size={16} />{t('tk.accept')}</button>
            </>
          )}
          {['preparing', 'ready'].includes(order.status) && (
            <>
              <button className="btn btn-sm btn-ghost-dark" onClick={() => setRejecting(true)}>{t('tk.cancel')}</button>
              <button className="btn btn-sm btn-veg wide" onClick={() => onMove(order, 'served')}><Icon name="check" size={16} />{t('tk.served')}</button>
            </>
          )}
        </footer>
      )}
    </article>
  );
}
