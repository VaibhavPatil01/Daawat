import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { computeBill } from '../lib/bill';
import { useSocket } from '../lib/socket';
import { useT } from '../lib/i18n';
import { CANCEL_ASKED, ago, billName, clock, minutesSince, rupee, useNow } from '../lib/format';
import { DietMark, Icon, Sheet, Spinner, toast } from '../components/ui';
import { useKotPrinter } from './Kot';
import OrderPad from './OrderPad';

const METHODS = ['upi', 'cash', 'card'];
const STATUS = { free: 'tp.free', busy: 'tp.stBusy', bill: 'tp.stBill' };

export default function TablesPage() {
  const { isOwner, restaurant } = useOutletContext();
  const { t } = useT();
  const [tables, setTables] = useState(null);
  const [filter, setFilter] = useState('all');
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [ordering, setOrdering] = useState(null);
  const now = useNow(30_000);

  const load = useCallback(() => api('/tables').then(setTables).catch((e) => toast(e.message, 'error')), []);
  useEffect(() => { load(); }, [load]);
  useSocket(null, {
    connect: load, 'order:new': load, 'order:updated': load, 'request:new': load, 'request:done': load, 'session:closed': load,
  });

  // ?open=<table> shows that table; &bill=<bill> one of its bills. A table with one bill goes
  // straight to it; with several, a list of its bills comes first.
  const openTable = tables?.find((x) => x._id === params.get('open'));
  const bills = openTable?.sessions || [];
  const openBill = bills.find((b) => b._id === params.get('bill')) || (bills.length === 1 ? bills[0] : null);
  const setOpen = (tableId, billId) => setParams(tableId ? { open: tableId, ...(billId ? { bill: billId } : {}) } : {});
  const tapTable = (x) => {
    if (!x.sessions.length) setOrdering({ table: x });
    else setOpen(x._id, x.sessions.length === 1 ? x.sessions[0]._id : null);
  };

  if (!tables) return <Spinner page />;
  // One grid of all tables (no area sections for now).
  const visible = tables.filter((x) => filter === 'all' || (filter === 'busy' ? x.sessions.length : !x.sessions.length));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">{t('nav.tables')}</h2>
          <p className="muted">{t('tp.sub')}</p>
        </div>
        <div className="head-actions">
          <div className="seg">
            {[['all', 'tp.all'], ['busy', 'tp.occupied'], ['free', 'tp.free']].map(([k, l]) => (
              <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{t(l)}</button>
            ))}
          </div>
          {isOwner && <button className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{t('tp.addTable')}</button>}
        </div>
      </div>

      {visible.length === 0 && (
        <div className="tables-empty">
          <i><Icon name="tables" size={26} /></i>
          <p>{t(tables.length ? 'tp.noneHere' : 'tp.none')}</p>
          {!tables.length && isOwner && <button className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{t('tp.addTable')}</button>}
        </div>
      )}
      <div className="floor-grid">
        {visible.map((x) => {
          const s = sumBills(x.sessions);
          const state = !s ? 'free' : s.billRequested ? 'bill' : s.pending ? 'new' : 'busy';
          return (
            <button key={x._id} className={`tcard tcard-${state}`} onClick={() => tapTable(x)}>
              {/* Top: table name, and its state in words (so no colour legend is needed) */}
              <div className="tcard-top">
                <span className={`tcard-label ${x.label.length > 3 ? 'long' : ''}`}><small>{t('common.table')}</small><b>{x.label}</b></span>
                <span className={`tstatus tstatus-${state}`}><i />{state === 'new' ? t('tp.nNew', { n: s.pending }) : t(STATUS[state])}</span>
              </div>
              {s ? (
                <div className="tcard-foot">
                  <b className="tcard-amt">{rupee(s.total)}</b>
                  <span className="tcard-sub">
                    <Icon name="receipt" size={13} />{s.bills > 1 ? t('tp.nBills', { n: s.bills }) : t('common.orders', { n: s.orderCount })}
                    <Icon name="clock" size={13} />{t('common.min', { n: minutesSince(s.openedAt, now) })}
                  </span>
                  {(s.cooking > 0 || x.requests.some((r) => r !== 'bill')) && (
                    <div className="tcard-flags">
                      {s.cooking > 0 && <span className="flag">{t('tp.nCooking', { n: s.cooking })}</span>}
                      {x.requests.filter((r) => r !== 'bill').map((r) => <span key={r} className="flag flag-call">{t(r === 'water' ? 'tp.water' : 'tp.calling')}</span>)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="tcard-foot">
                  {x.requests.length > 0 && <span className="flag flag-call">{t('tp.calling')}</span>}
                  <span className="tcard-hint"><Icon name="plus" size={14} />{t('op.take')}</span>
                  {isOwner && (
                    <span
                      className="tcard-edit" role="button" tabIndex={0} aria-label={t('tp.editTable')} title={t('tp.editTable')}
                      onClick={(e) => { e.stopPropagation(); setEditing(x); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); setEditing(x); } }}
                    ><Icon name="edit" size={14} /></span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {openTable && openBill && (
        <BillDrawer
          key={openBill._id} table={openTable} session={openBill} tables={tables} restaurant={restaurant} isOwner={isOwner}
          onBack={bills.length > 1 ? () => setOpen(openTable._id) : null}
          onClose={() => setOpen(null)} onClosed={() => { setOpen(bills.length > 1 ? openTable._id : null); load(); }}
          onAddItems={() => setOrdering({ table: openTable, session: openBill })}
          onMoved={(tableId, billId) => { load(); setOpen(tableId, billId); }}
        />
      )}
      {openTable && !openBill && bills.length > 1 && (
        <TableBills
          table={openTable} now={now} onClose={() => setOpen(null)}
          onPick={(b) => setOpen(openTable._id, b._id)} onNewBill={() => setOrdering({ table: openTable, newBill: true })}
        />
      )}
      <OrderPad
        open={!!ordering} table={ordering?.table} session={ordering?.session} newBill={ordering?.newBill}
        onClose={() => setOrdering(null)}
        onPlaced={(o) => { setOrdering(null); load(); setOpen(o.table, o.session); }}
      />
      <TableEditor table={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      <AddTable open={adding} tables={tables} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />
    </div>
  );
}

// One figure per table card, summed over its bills.
function sumBills(bills) {
  if (!bills.length) return null;
  return {
    bills: bills.length,
    total: bills.reduce((n, b) => n + b.total, 0),
    orderCount: bills.reduce((n, b) => n + b.orderCount, 0),
    pending: bills.reduce((n, b) => n + b.pending, 0),
    cooking: bills.reduce((n, b) => n + b.cooking, 0),
    billRequested: bills.some((b) => b.billRequested),
    openedAt: bills.map((b) => b.openedAt).sort()[0],
  };
}

/** A table with several bills (strangers sharing it): pick one, or start another for a waiter order. */
function TableBills({ table, now, onClose, onPick, onNewBill }) {
  const { t } = useT();
  const total = table.sessions.reduce((n, b) => n + b.total, 0);
  return (
    <Sheet open onClose={onClose} label={t('common.tableN', { n: table.label })} className="drawer drawer-sm">
      <DrawerHead kicker={`${t('tp.nBills', { n: table.sessions.length })} · ${rupee(total)}`} title={t('common.tableN', { n: table.label })} onClose={onClose} />
      <div className="bill-list">
        {table.sessions.map((b) => (
          <button key={b._id} className={`bill-row ${b.billRequested ? 'asked' : b.pending ? 'new' : ''}`} onClick={() => onPick(b)}>
            <span className="bill-tag">{billName(table.label, b.letter)}</span>
            <span className="bill-who">
              <b>{b.name || t(b.byWaiter ? 'tp.waiterBill' : 'tp.guest')}</b>
              <small>{t('common.orders', { n: b.orderCount })} · {t('common.min', { n: minutesSince(b.openedAt, now) })}</small>
            </span>
            <span className="bill-right">
              <b>{rupee(b.total)}</b>
              {b.billRequested ? <span className="flag flag-bill">{t('tp.stBill')}</span>
                : b.pending ? <span className="flag flag-new">{t('tp.nNew', { n: b.pending })}</span>
                : b.cooking ? <span className="flag">{t('tp.nCooking', { n: b.cooking })}</span> : null}
            </span>
            <Icon name="right" size={16} />
          </button>
        ))}
      </div>
      <div className="drawer-actions">
        <button className="btn btn-ghost-dark btn-block" onClick={onNewBill}><Icon name="plus" size={18} />{t('tp.newBill')}</button>
      </div>
    </Sheet>
  );
}

function DrawerHead({ kicker, title, onClose, onBack }) {
  const { t } = useT();
  return (
    <div className="drawer-head">
      {onBack && <button type="button" className="icon-btn" onClick={onBack} aria-label={t('tp.allBills')} title={t('tp.allBills')}><Icon name="left" /></button>}
      <div className="drawer-head-text">
        {kicker && <p className="sheet-kicker">{kicker}</p>}
        <h2 className="drawer-title">{title}</h2>
      </div>
      <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Icon name="x" /></button>
    </div>
  );
}

function BillDrawer({ table, session, tables, restaurant, isOwner, onBack, onClose, onClosed, onAddItems, onMoved }) {
  const name = billName(table.label, session.letter);
  const { t, local } = useT();
  const [data, setData] = useState(null);
  const [discount, setDiscount] = useState('');
  const [method, setMethod] = useState('upi');
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(null);
  const [moving, setMoving] = useState(false);
  const [printKot, kotNode] = useKotPrinter();

  const load = useCallback(() => api(`/sessions/${session._id}`).then(setData).catch((e) => toast(e.message, 'error')), [session._id]);
  useEffect(() => { load(); }, [load, session]);

  const bill = data && computeBill(data.orders, restaurant, discount);

  function print() {
    setPrinting({ bill, orders: data.orders, method });
    setTimeout(() => { window.print(); setPrinting(null); }, 80);
  }

  // Take a dish off the bill (sent by mistake, guest changed mind, kitchen ran out). Owners only.
  async function voidLine(order, index) {
    const it = order.items[index];
    let qty = 1;
    if (it.qty > 1) {
      const answer = prompt(t('tp.voidHowMany', { name: local(it), n: it.qty }), String(it.qty));
      if (answer === null) return;
      qty = Math.min(it.qty, Math.max(1, parseInt(answer, 10) || 0));
      if (!qty) return;
    } else if (!confirm(t('tp.voidConfirm', { name: local(it) }))) return;
    try {
      await api(`/orders/${order._id}/void`, { method: 'POST', body: { index, qty } });
      toast(t('tp.voided', { n: qty, name: local(it) }));
      load();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function cancelOrder(order) {
    if (!confirm(t('tp.cancelConfirm', { n: order.orderNo }))) return;
    try {
      await api(`/orders/${order._id}/status`, { method: 'PATCH', body: { status: 'rejected', reason: CANCEL_ASKED } });
      load();
    } catch (e) { toast(e.message, 'error'); }
  }

  // The bill moves on its own; if guests already sit there, it becomes one more bill on that table.
  async function moveTo(target) {
    if (!confirm(t('tp.moveConfirm', { from: name, to: target.label }))) return;
    try {
      const res = await api(`/sessions/${session._id}/move`, { method: 'POST', body: { tableId: target._id } });
      toast(t('tp.moved', { from: name, to: billName(target.label, res.letter) }));
      setMoving(false);
      onMoved(res.tableId, res.sessionId);
    } catch (e) { toast(e.message, 'error'); }
  }

  async function close() {
    setBusy(true);
    try {
      const res = await api(`/sessions/${session._id}/close`, { method: 'POST', body: { method, discount: Number(discount) || 0 } });
      toast(t('tp.closedToast', { t: name, amt: rupee(res.bill.total), m: t(`pay.${method}`) }));
      onClosed();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} label={t('common.tableN', { n: name })} className="drawer">
      <DrawerHead
        kicker={t('tp.since', { time: clock(session.openedAt), ago: ago(t, session.openedAt) })}
        title={t('common.tableN', { n: name })} onClose={onClose} onBack={onBack}
      />
      {!data ? <Spinner /> : (
        <>
          <div className="drawer-orders">
            {data.orders.map((o) => (
              <div key={o._id} className={`dorder is-${o.status}`}>
                <div className="dorder-head">
                  <b>{t('tk.kot', { n: o.orderNo })}</b><span>{clock(o.createdAt)}{o.customerName ? ` · ${o.customerName}` : ''}{o.source === 'staff' ? ` · ${t('tk.waiter')}` : o.source === 'web' ? ` · ${t('tk.web')}` : ''}</span>
                  <span className={`pill pill-${o.status}`}>{t(`pill.${o.status}`)}</span>
                  {o.status !== 'rejected' && <button className="dorder-icon" onClick={() => printKot(o)} title={t('tk.printKot')} aria-label={t('tk.printKot')}><Icon name="printer" size={15} /></button>}
                </div>
                <ul>{o.items.map((it, i) => (
                  <li key={i}>
                    <DietMark diet={it.diet} size={11} /><span className="dorder-line">{it.qty} × {local(it)}</span>
                    {isOwner && o.status !== 'rejected' && (
                      <button className="dorder-void" onClick={() => voidLine(o, i)} title={t('tp.void')} aria-label={t('tp.void')}><Icon name="x" size={13} /></button>
                    )}
                  </li>
                ))}</ul>
                {o.status === 'rejected' && o.rejectReason && <p className="dorder-why">{o.rejectReason}</p>}
                {['placed', 'preparing', 'ready'].includes(o.status) && (
                  <button className="link-btn dorder-cancel" onClick={() => cancelOrder(o)}>{t('tp.cancelOrder')}</button>
                )}
              </div>
            ))}
          </div>

          <div className="drawer-tools">
            <button className="btn btn-sm btn-ghost-dark" onClick={onAddItems}><Icon name="plus" size={16} />{t('tp.addItems')}</button>
            <button className="btn btn-sm btn-ghost-dark" onClick={() => setMoving(!moving)}><Icon name="tables" size={16} />{t('tp.moveTable')}</button>
          </div>
          {moving && (
            <div className="move-box">
              <p className="drawer-label">{t('tp.moveHint')}</p>
              <div className="pad-tables">
                {tables.filter((x) => x._id !== table._id).map((x) => (
                  <button key={x._id} className={`pad-table ${x.sessions.length ? 'busy' : ''}`} onClick={() => moveTo(x)}>
                    <b>{x.label}</b><small>{x.sessions.length ? t('tp.nBills', { n: x.sessions.length }) : t('tp.free')}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="receipt-box">
            {bill.items.map((l, i) => (
              <div key={i} className="rline"><span>{l.qty} × {local(l)}</span><span>{rupee(l.amount)}</span></div>
            ))}
            <hr />
            <div className="rline"><span>{t('common.subtotal')}</span><span>{rupee(bill.subtotal)}</span></div>
            <label className="rline rline-input">
              <span>{t('tp.discountRs')}</span>
              <input className="input" inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" />
            </label>
            {bill.serviceCharge > 0 && <div className="rline"><span>{t('common.serviceCharge')}</span><span>{rupee(bill.serviceCharge)}</span></div>}
            {bill.tax > 0 && <div className="rline"><span>{t('tp.gst', { p: restaurant.taxPercent })}</span><span>{rupee(bill.tax)}</span></div>}
            {bill.roundOff !== 0 && <div className="rline"><span>{t('common.roundOff')}</span><span>{rupee(bill.roundOff)}</span></div>}
            <div className="rline rtotal"><span>{t('common.total')}</span><span>{rupee(bill.total)}</span></div>
          </div>

          <p className="drawer-label">{t('tp.paidBy')}</p>
          <div className="seg seg-wide">
            {METHODS.map((k) => <button key={k} className={method === k ? 'on' : ''} onClick={() => setMethod(k)}>{t(`pay.${k}`)}</button>)}
          </div>
          <div className="drawer-actions">
            <button className="btn btn-ghost-dark btn-lg" onClick={print}><Icon name="printer" />{t('tp.print')}</button>
            <button className="btn btn-veg btn-lg" onClick={close} disabled={busy}>
              <Icon name="check" />{bill.total > 0 ? t('tp.paidClose', { amt: rupee(bill.total) }) : t('tp.clearTable')}
            </button>
          </div>
        </>
      )}
      {printing && createPortal(<Receipt restaurant={restaurant} tableName={name} {...printing} />, document.body)}
      {kotNode}
    </Sheet>
  );
}

/** 80mm thermal-printer bill. Only this is visible when printing. */
function Receipt({ restaurant, tableName, bill, orders, method }) {
  const { t, local, locale } = useT();
  const money = (n) => n.toFixed(2);
  return (
    <div className="print-only receipt">
      <h1>{restaurant.name}</h1>
      {restaurant.address && <p>{restaurant.address}</p>}
      {restaurant.phone && <p>{t('r.phone')}: {restaurant.phone}</p>}
      {restaurant.gstin && <p>GSTIN: {restaurant.gstin}</p>}
      <hr />
      <p className="r-row"><span>{t('common.tableN', { n: tableName })}</span><span>{new Date().toLocaleString(`${locale}-u-nu-latn`, { dateStyle: 'short', timeStyle: 'short' })}</span></p>
      <p className="r-row"><span>KOT {orders.filter((o) => o.status !== 'rejected').map((o) => `#${o.orderNo}`).join(', ')}</span></p>
      <hr />
      {bill.items.map((l, i) => <p key={i} className="r-row"><span>{l.qty} x {local(l)}</span><span>{money(l.amount)}</span></p>)}
      <hr />
      <p className="r-row"><span>{t('common.subtotal')}</span><span>{money(bill.subtotal)}</span></p>
      {bill.discount > 0 && <p className="r-row"><span>{t('common.discount')}</span><span>-{money(bill.discount)}</span></p>}
      {bill.serviceCharge > 0 && <p className="r-row"><span>{t('common.serviceCharge')}</span><span>{money(bill.serviceCharge)}</span></p>}
      {bill.tax > 0 && <>
        <p className="r-row"><span>CGST {restaurant.taxPercent / 2}%</span><span>{money(bill.tax / 2)}</span></p>
        <p className="r-row"><span>SGST {restaurant.taxPercent / 2}%</span><span>{money(bill.tax / 2)}</span></p>
      </>}
      {bill.roundOff !== 0 && <p className="r-row"><span>{t('common.roundOff')}</span><span>{money(bill.roundOff)}</span></p>}
      <p className="r-row r-total"><span>{t('r.total')}</span><span>₹ {bill.total}</span></p>
      <p className="r-row"><span>{t('tp.paidBy')}</span><span>{t(`pay.${method}`)}</span></p>
      <hr />
      <p className="r-center">{t('r.thanks')}</p>
    </div>
  );
}

function TableEditor({ table, onClose, onSaved }) {
  const { t } = useT();
  const [form, setForm] = useState(null);
  useEffect(() => { setForm(table && { label: table.label }); }, [table]);
  if (!table || !form) return null;
  const save = async () => {
    try { await api(`/tables/${table._id}`, { method: 'PATCH', body: form }); toast(t('tp.saved')); onSaved(); } catch (e) { toast(e.message, 'error'); }
  };
  const remove = async () => {
    if (!confirm(t('tp.deleteConfirm', { t: table.label }))) return;
    try { await api(`/tables/${table._id}`, { method: 'DELETE' }); toast(t('tp.deleted')); onSaved(); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Sheet open onClose={onClose} label={t('tp.editTable')} className="drawer drawer-sm">
      <DrawerHead title={t('common.tableN', { n: table.label })} onClose={onClose} />
      <div className="form-grid">
        <label className="field span-2">{t('tp.tableName')}<input className="input" maxLength={12} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></label>
      </div>
      <div className="drawer-actions">
        <button className="btn btn-ghost-dark" onClick={remove}><Icon name="trash" size={18} />{t('common.delete')}</button>
        <button className="btn" onClick={save}>{t('common.save')}</button>
      </div>
    </Sheet>
  );
}

// Add one table: just its name/number (the next free number is filled in).
function AddTable({ open, tables, onClose, onSaved }) {
  const { t } = useT();
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (!open) return;
    const next = Math.max(0, ...tables.map((x) => Number(x.label)).filter(Number.isFinite)) + 1;
    setForm({ label: String(next) });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !form) return null;
  const save = async (e) => {
    e.preventDefault();
    try {
      const [made] = await api('/tables', { method: 'POST', body: { label: form.label } });
      toast(t('tp.added1', { t: made.label }));
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  };
  return (
    <Sheet open onClose={onClose} label={t('tp.addTable')} className="drawer drawer-sm">
      <DrawerHead title={t('tp.addTable')} onClose={onClose} />
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="field span-2">{t('tp.tableName')}<input className="input" required autoFocus maxLength={12} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder={t('tp.tableNamePh')} /></label>
        </div>
        <div className="drawer-actions"><button className="btn btn-block"><Icon name="plus" />{t('tp.addTable')}</button></div>
      </form>
    </Sheet>
  );
}
