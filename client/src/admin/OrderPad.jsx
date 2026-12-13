import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { useT } from '../lib/i18n';
import { billName, rupee } from '../lib/format';
import { DietMark, Icon, Sheet, Spinner, toast } from '../components/ui';

/**
 * A waiter takes an order at the table: for guests without a phone, elders, a parcel at the counter,
 * or a group that would rather just tell someone. It goes straight to the kitchen (no "accept" step:
 * the waiter is the restaurant) and on the same bill as the table's QR orders.
 * Pass `table` to skip the table choice, and `session` (a bill) or `newBill` to skip the bill choice.
 * A table can carry several bills (strangers sharing it), so the waiter says which one.
 */
// One bill on the table: add to it. None: a new one. Several: the waiter must choose.
const defaultBill = (table) => (!table.sessions?.length ? 'new' : table.sessions.length === 1 ? table.sessions[0]._id : null);

export default function OrderPad({ open, table: fixed, session: fixedBill, newBill, onClose, onPlaced }) {
  const { t, local } = useT();
  const [menu, setMenu] = useState(null);
  const [tables, setTables] = useState(null);
  const [table, setTable] = useState(null);
  const [bill, setBill] = useState(null); // a bill's id, 'new', or null = not chosen yet
  const [cart, setCart] = useState({});
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('all');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCart({}); setQuery(''); setCat('all'); setNote(''); setTable(fixed || null);
    setBill(fixedBill?._id || (newBill ? 'new' : fixed ? defaultBill(fixed) : null));
    api('/menu').then(setMenu).catch((e) => toast(e.message, 'error'));
    if (!fixed) api('/tables').then(setTables).catch((e) => toast(e.message, 'error'));
    // Keyed on the id: the tables list reloads on every socket event and must not wipe the order.
  }, [open, fixed?._id, fixedBill?._id, newBill]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(() => {
    if (!menu) return [];
    const q = query.trim().toLowerCase();
    return menu.items.filter((i) => (cat === 'all' || i.category === cat)
      && (!q || i.name.toLowerCase().includes(q) || i.nameLocal?.includes(query.trim())));
  }, [menu, query, cat]);

  if (!open) return null;
  const byId = new Map((menu?.items || []).map((i) => [i._id, i]));
  const lines = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ item: byId.get(id), qty })).filter((l) => l.item);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.item.price, 0);
  const chosen = table?.sessions?.find((b) => b._id === bill);
  const title = !table ? t('op.pickTable') : t('common.tableN', { n: chosen ? billName(table.label, chosen.letter) : table.label });
  const step = (id, d) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(25, (c[id] || 0) + d)) }));

  async function send() {
    setSending(true);
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: {
          tableId: table._id, note, items: lines.map((l) => ({ itemId: l.item._id, qty: l.qty })),
          ...(bill === 'new' ? { newBill: true } : { sessionId: bill }),
        },
      });
      toast(t('op.sent', { n: order.orderNo, t: billName(order.tableLabel, order.bill) }));
      onPlaced?.(order);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <Sheet open onClose={onClose} label={t('op.new')} className="drawer drawer-pad">
      <div className="drawer-head">
        <div>
          <p className="sheet-kicker">{t('op.kicker')}</p>
          <h2 className="drawer-title">{title}{bill === 'new' && table?.sessions?.length > 0 && <small className="pad-newbill"> · {t('tp.newBill')}</small>}</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Icon name="x" /></button>
      </div>

      {!table ? (
        !tables ? <Spinner /> : (
          <div className="pad-tables">
            {tables.map((x) => (
              <button key={x._id} className={`pad-table ${x.sessions.length ? 'busy' : ''}`} onClick={() => { setTable(x); setBill(defaultBill(x)); }}>
                <b>{x.label}</b><small>{x.sessions.length > 1 ? t('tp.nBills', { n: x.sessions.length }) : x.sessions.length ? rupee(x.sessions[0].total) : t('tp.free')}</small>
              </button>
            ))}
          </div>
        )
      ) : !menu ? <Spinner /> : (
        <>
          {!fixed && <button className="link-btn pad-change" onClick={() => setTable(null)}><Icon name="left" size={14} />{t('op.changeTable')}</button>}
          {/* Several bills on this table: which one does this order go on? */}
          {!fixedBill && !newBill && table.sessions?.length > 1 && (
            <div className="pad-bills">
              <p>{t('op.whichBill')}</p>
              <div>
                {table.sessions.map((b) => (
                  <button key={b._id} className={bill === b._id ? 'on' : ''} onClick={() => setBill(b._id)}>
                    <b>{billName(table.label, b.letter)}</b>{b.name && <small>{b.name}</small>}
                  </button>
                ))}
                <button className={bill === 'new' ? 'on' : ''} onClick={() => setBill('new')}><Icon name="plus" size={14} />{t('tp.newBill')}</button>
              </div>
            </div>
          )}
          <label className="pad-search">
            <Icon name="search" size={17} />
            <input className="input" autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('op.search')} />
          </label>
          <div className="pad-cats">
            <button className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>{t('tp.all')}</button>
            {menu.categories.map((c) => <button key={c._id} className={cat === c._id ? 'on' : ''} onClick={() => setCat(c._id)}>{local(c)}</button>)}
          </div>
          <ul className="pad-items">
            {items.length === 0 && <li className="muted pad-none">{t('op.noMatch')}</li>}
            {items.map((i) => {
              const qty = cart[i._id] || 0;
              return (
                <li key={i._id} className={`${i.isAvailable ? '' : 'off'} ${qty ? 'in' : ''}`}>
                  <DietMark diet={i.diet} size={12} />
                  <span className="pad-name">{local(i)}<small>{i.isAvailable ? rupee(i.price) : t('common.soldOut')}</small></span>
                  {i.isAvailable && (qty ? (
                    <span className="pad-step">
                      <button onClick={() => step(i._id, -1)} aria-label={t('c.removeOneShort')}><Icon name="minus" size={14} stroke={2.6} /></button>
                      <b>{qty}</b>
                      <button onClick={() => step(i._id, 1)} aria-label={t('c.addOneShort')}><Icon name="plus" size={14} stroke={2.6} /></button>
                    </span>
                  ) : (
                    <button className="pad-add" onClick={() => step(i._id, 1)}>{t('c.add')}</button>
                  ))}
                </li>
              );
            })}
          </ul>
          <div className="pad-foot">
            <input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('op.notePh')} />
            <button className="btn btn-go btn-block" disabled={!count || !bill || sending} onClick={send}>
              <Icon name="flame" size={18} />
              {!bill ? t('op.pickBill') : count ? t('op.send', { n: count, amt: rupee(total) }) : t('op.addSome')}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
