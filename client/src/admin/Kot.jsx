import { useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useT } from '../lib/i18n';
import { billName, clock } from '../lib/format';

/**
 * Kitchen Order Ticket for an 80mm thermal printer (or any printer): what the kitchen cooks from.
 * No prices, big quantities, notes in capitals so they are not missed.
 *   const [printKot, kotNode] = useKotPrinter();  ...  printKot(order);  ...  {kotNode}
 */
export function useKotPrinter() {
  const [order, setOrder] = useState(null);
  function printKot(o) {
    flushSync(() => setOrder(o));
    window.print();
    setOrder(null);
  }
  return [printKot, order && createPortal(<Kot order={order} />, document.body)];
}

function Kot({ order }) {
  const { t, local } = useT();
  return (
    <div className="print-only receipt kot">
      <h1>{t('tk.kot', { n: order.orderNo })}</h1>
      <p className="kot-table">{t('common.tableN', { n: billName(order.tableLabel, order.bill) })}</p>
      <p className="r-row"><span>{clock(order.createdAt)}</span><span>{order.source === 'staff' ? t('tk.waiter') : order.source === 'web' ? t('tk.web') : 'QR'}{order.customerName ? ` · ${order.customerName}` : ''}</span></p>
      <hr />
      {order.items.map((it, i) => (
        <div key={i} className="kot-line">
          <p className="r-row"><b>{it.qty} x</b><span className="kot-name">{local(it)}</span></p>
          {it.note && <p className="kot-note">** {it.note.toUpperCase()}</p>}
        </div>
      ))}
      {order.note && <><hr /><p className="kot-note">{t('tk.noteLabel')}: {order.note.toUpperCase()}</p></>}
      <hr />
      <p className="r-center">{t('tk.items', { n: order.items.reduce((s, l) => s + l.qty, 0) })}</p>
    </div>
  );
}
