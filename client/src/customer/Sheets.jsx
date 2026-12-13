import { useState } from 'react';
import { DietMark, Icon, Sheet, Spinner, toast } from '../components/ui';
import { useT } from '../lib/i18n';
import { CANCEL_BY_GUEST, CANCEL_ASKED, clock, rupee } from '../lib/format';

// Same two staff steps as the kitchen board: accepted (cooking), then served. 'ready' is legacy.
const STEP_OF = { placed: 0, preparing: 1, ready: 1, served: 2, rejected: -1 };
const STEPS = [
  { key: 'step.sent', icon: 'check' },
  { key: 'step.cooking', icon: 'flame' },
  { key: 'step.served', icon: 'star' },
];

function estimate(subtotal, r) {
  const service = (subtotal * (r.serviceChargePercent || 0)) / 100;
  const tax = ((subtotal + service) * (r.taxPercent || 0)) / 100;
  return { service, tax, total: Math.round(subtotal + service + tax) };
}

function SheetHead({ kicker, title, onClose }) {
  const { t } = useT();
  return (
    <div className="sheet-head">
      <div>
        {kicker && <p className="sheet-kicker">{kicker}</p>}
        <h2 className="sheet-title">{title}</h2>
      </div>
      <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Icon name="x" /></button>
    </div>
  );
}

export function CatalogSheet({ open, onClose, sections, active, onPick }) {
  const { t, local, other } = useT();
  return (
    <Sheet open={open} onClose={onClose} label={t('c.sections')} className="catalog-sheet">
      <h2 className="sheet-title">{t('c.menu')}</h2>
      <ul className="catalog">
        <li>
          <button className={active === 'all' ? 'on' : ''} onClick={() => onPick('all')}>
            <span>{t('c.all')}</span>
            <b>{sections.reduce((n, s) => n + s.items.length, 0)}</b>
          </button>
        </li>
        {sections.map((s) => (
          <li key={s._id}>
            <button className={active === s._id ? 'on' : ''} onClick={() => onPick(s._id)}>
              <span>{local(s)}{other(s) && <small>{other(s)}</small>}</span>
              <b>{s.items.length}</b>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function CartSheet({ open, onClose, lines, restaurant, tableLabel, suggestions, onAdd, onDec, onNote, onPlace, web, onPickTable }) {
  const { t, local } = useT();
  const [note, setNote] = useState('');
  const [name, setName] = useState(() => localStorage.getItem('mezbaan:name') || '');
  const [noteFor, setNoteFor] = useState(null);
  const [placing, setPlacing] = useState(false);

  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);
  const est = estimate(subtotal, restaurant);
  const blocked = lines.some((l) => !l.item.isAvailable);

  async function submit() {
    setPlacing(true);
    try {
      localStorage.setItem('mezbaan:name', name.trim());
      await onPlace({ note, customerName: name });
      setNote('');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setPlacing(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} label={t('c.yourOrder')} className="cart-sheet">
      <SheetHead kicker={tableLabel ? t('common.tableN', { n: tableLabel }) : t('c.noTableYet')} title={t('c.yourOrder')} onClose={onClose} />

      {lines.length === 0 ? (
        <div className="empty"><p className="empty-big">{t('c.emptyCartTitle')}</p><p>{t('c.emptyCart')}</p></div>
      ) : (
        <>
          <ul className="cart-lines">
            {lines.map((l) => (
              <li key={l.item._id} className={l.item.isAvailable ? '' : 'gone'}>
                <div className="cart-line">
                  <DietMark diet={l.item.diet} size={14} />
                  <div className="cart-line-name">
                    <b>{local(l.item)}</b>
                    {l.item.isAvailable ? <span>{rupee(l.item.price)}</span> : <span className="warn">{t('c.justSoldOut')}</span>}
                  </div>
                  <div className="stepper stepper-sm">
                    <button onClick={() => onDec(l.item._id)} aria-label={t('c.removeOneShort')}><Icon name="minus" size={14} stroke={2.6} /></button>
                    <span key={l.qty} className="stepper-n">{l.qty}</span>
                    <button onClick={() => onAdd(l.item._id)} disabled={!l.item.isAvailable} aria-label={t('c.addOneShort')}><Icon name="plus" size={14} stroke={2.6} /></button>
                  </div>
                  <b className="cart-line-amt">{rupee(l.item.price * l.qty)}</b>
                </div>
                {noteFor === l.item._id || l.note ? (
                  <input
                    className="input input-note" autoFocus={noteFor === l.item._id} maxLength={120}
                    placeholder={t('c.notePh')} value={l.note} onChange={(e) => onNote(l.item._id, e.target.value)}
                  />
                ) : (
                  <button className="link-btn" onClick={() => setNoteFor(l.item._id)}><Icon name="note" size={14} />{t('c.addNote')}</button>
                )}
              </li>
            ))}
          </ul>

          {suggestions.length > 0 && (
            <div className="upsell">
              <p className="upsell-title">{t('c.goesWell')}</p>
              <div className="upsell-row">
                {suggestions.map((s) => (
                  <button key={s._id} className="upsell-card" onClick={() => onAdd(s._id)} aria-label={t('c.addName', { name: local(s) })}>
                    <DietMark diet={s.diet} size={12} />
                    <b>{local(s)}</b>
                    <span>{rupee(s.price)}</span>
                    <i><Icon name="plus" size={14} stroke={3} /></i>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="cart-fields">
            <label className="field">{t('c.kitchenNote')}
              <textarea className="input" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('c.kitchenNotePh')} />
            </label>
            <label className="field">{t('c.yourName')}
              <input className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('c.yourNamePh')} />
            </label>
          </div>

          <div className="bill-box">
            <div><span>{t('common.itemTotal')}</span><span>{rupee(subtotal)}</span></div>
            {est.service > 0 && <div><span>{t('common.serviceChargeP', { p: restaurant.serviceChargePercent })}</span><span>{rupee(Math.round(est.service * 100) / 100)}</span></div>}
            {est.tax > 0 && <div><span>{t('common.gstP', { p: restaurant.taxPercent })}</span><span>{rupee(Math.round(est.tax * 100) / 100)}</span></div>}
            <div className="bill-total"><span>{t('c.approxTotal')}</span><span>{rupee(est.total)}</span></div>
          </div>

          {/* Website order: the guest says where they are sitting (from a QR scan it is already known). */}
          {web && (
            <button className={`cart-table ${tableLabel ? '' : 'missing'}`} onClick={onPickTable || undefined} disabled={!onPickTable}>
              <span className="cart-table-icon"><Icon name="tables" size={20} /></span>
              <span className="cart-table-text">
                <small>{t('c.yourSeat')}</small>
                <b>{tableLabel ? t('common.tableN', { n: tableLabel }) : t('c.pickTable')}</b>
              </span>
              {onPickTable && <span className="cart-table-cta">{tableLabel ? t('c.change') : t('c.choose')}<Icon name="right" size={16} /></span>}
            </button>
          )}
          <button className="btn btn-lg btn-block place-btn" onClick={web && !tableLabel ? onPickTable : submit} disabled={placing || blocked || !restaurant.isAcceptingOrders}>
            {placing ? t('c.sending')
              : web && !tableLabel ? <>{t('c.tableFirst')}<Icon name="arrow" size={18} /></>
              : <>{t('c.placeOrder')}<span className="place-amt">{rupee(est.total)}</span></>}
          </button>
          <p className="pay-note"><Icon name="receipt" size={15} />{t('c.noAdvance')}</p>
        </>
      )}
    </Sheet>
  );
}

function Tracker({ status }) {
  const { t } = useT();
  const step = STEP_OF[status];
  return (
    <ol className="tracker" aria-label={t(`status.${status}.title`)}>
      {STEPS.map((s, i) => (
        <li key={s.key} className={i < step ? 'done' : i === step ? 'now' : ''}>
          <span className="tracker-dot"><Icon name={i < step ? 'check' : s.icon} size={14} stroke={2.6} /></span>
          <small>{t(s.key)}</small>
        </li>
      ))}
    </ol>
  );
}

export function OrdersSheet({ open, onClose, state, restaurant, onRequestBill, onOrderMore, onCancel }) {
  const { t, local } = useT();
  const [cancelling, setCancelling] = useState(null);
  async function cancel(o) {
    if (!confirm(t('c.cancelConfirm', { n: o.orderNo }))) return;
    setCancelling(o._id);
    try { await onCancel(o); } catch (e) { toast(e.message, 'error'); } finally { setCancelling(null); }
  }
  const { orders, bill, session } = state;
  const billAsked = session?.billRequested || state.requests.some((r) => r.type === 'bill');
  return (
    <Sheet open={open} onClose={onClose} label={t('c.yourTable')} className="orders-sheet">
      <SheetHead kicker={t('c.liveKicker')} title={t('c.yourTable')} onClose={onClose} />

      {orders.length === 0 && <div className="empty"><p className="empty-big">{t('c.noOrdersTitle')}</p><p>{t('c.noOrders')}</p></div>}

      <div className="order-cards">
        {[...orders].reverse().map((o) => (
          <article key={o._id} className={`order-card is-${o.status}`}>
            <header>
              <div><b>{t('common.orderNo', { n: o.orderNo })}</b><span>{clock(o.createdAt)}{o.customerName ? ` · ${o.customerName}` : ''}</span></div>
              <span className="order-status">{o.status === 'rejected' && [CANCEL_BY_GUEST, CANCEL_ASKED].includes(o.rejectReason) ? t('c.cancelledTitle') : t(`status.${o.status}.title`)}</span>
            </header>
            {o.status === 'rejected' && o.rejectReason === CANCEL_BY_GUEST ? (
              <p className="order-reject">{t('c.cancelledMsg')}</p>
            ) : o.status === 'rejected' && o.rejectReason === CANCEL_ASKED ? (
              <p className="order-reject">{t('c.cancelledAskMsg')}</p>
            ) : o.status === 'rejected' ? (
              <p className="order-reject">
                {t('c.rejectedMsg')}
                {o.rejectReason && <><br />{t('c.reason', { r: o.rejectReason })}</>}
              </p>
            ) : (
              <>
                <Tracker status={o.status} />
                <p className="order-sub">{t(`status.${o.status}.sub`)}</p>
                {o.status === 'placed' && (
                  <button className="link-btn order-cancel" disabled={cancelling === o._id} onClick={() => cancel(o)}>
                    <Icon name="x" size={14} />{t('c.cancelOrder')}
                  </button>
                )}
              </>
            )}
            <ul className="order-items">
              {o.items.map((it, i) => (
                <li key={i}><DietMark diet={it.diet} size={12} /><span>{it.qty} × {local(it)}{it.note && <em> · {it.note}</em>}</span></li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      {bill && bill.items.length > 0 && (
        <div className="bill-box bill-running">
          <p className="bill-head">{t('c.runningBill')}</p>
          {bill.items.map((l, i) => <div key={i}><span>{l.qty} × {local(l)}</span><span>{rupee(l.amount)}</span></div>)}
          <hr />
          <div><span>{t('common.itemTotal')}</span><span>{rupee(bill.subtotal)}</span></div>
          {bill.serviceCharge > 0 && <div><span>{t('common.serviceCharge')}</span><span>{rupee(bill.serviceCharge)}</span></div>}
          {bill.tax > 0 && <div><span>{t('common.gstP', { p: restaurant.taxPercent })}</span><span>{rupee(bill.tax)}</span></div>}
          {bill.roundOff !== 0 && <div><span>{t('common.roundOff')}</span><span>{rupee(bill.roundOff)}</span></div>}
          <div className="bill-total"><span>{t('c.toPay')}</span><span>{rupee(bill.total)}</span></div>
        </div>
      )}

      {session && (
        <div className="orders-actions">
          <button className="btn btn-ghost btn-lg" onClick={onOrderMore}><Icon name="plus" />{t('c.orderMore')}</button>
          <button className="btn btn-lg" onClick={onRequestBill} disabled={billAsked}>
            {billAsked ? <><Icon name="check" />{t('c.billRequested')}</> : <><Icon name="receipt" />{t('c.askBill')}</>}
          </button>
        </div>
      )}
      {session && <p className="pay-note">{t('c.payMethods')}</p>}
    </Sheet>
  );
}

const SERVICES = [
  { type: 'waiter', icon: 'concierge' },
  { type: 'water', icon: 'water' },
  { type: 'bill', icon: 'receipt' },
];

export function ServiceSheet({ open, onClose, openRequests, hasOrders, onRequest }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} label={t('c.callStaff')} className="service-sheet">
      <SheetHead kicker={t('c.noWave')} title={t('c.howHelp')} onClose={onClose} />
      <div className="service-grid">
        {SERVICES.map((s) => {
          const pending = openRequests.includes(s.type);
          const needsOrder = s.type === 'bill' && !hasOrders;
          return (
            <button key={s.type} className={`service-tile ${pending ? 'pending' : ''}`} disabled={pending || needsOrder} onClick={() => onRequest(s.type)}>
              <span className="service-icon"><Icon name={s.icon} size={26} /></span>
              <b>{t(`svc.${s.type}.title`)}</b>
              <small>{t(pending ? 'c.requested' : needsOrder ? 'c.orderFirst' : `svc.${s.type}.sub`)}</small>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

/** Website ordering: which table is the guest sitting at? (A QR scan already knows.) */
export function TablePickerSheet({ open, onClose, tables, current, onPick }) {
  const { t } = useT();
  return (
    <Sheet open={open} onClose={onClose} label={t('c.pickTable')} className="tables-sheet">
      <SheetHead kicker={t('c.pickKicker')} title={t('c.pickTable')} onClose={onClose} />
      <p className="picker-note"><Icon name="qr" size={16} />{t('c.pickSub')}</p>
      {!tables ? <Spinner /> : (
        <div className="picker-grid">
          {tables.map((x) => (
            <button key={x._id} className={current === x._id ? 'on' : ''} onClick={() => onPick(x._id)} aria-pressed={current === x._id}>
              <b>{x.label}</b>{x.area && <small>{x.area}</small>}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
