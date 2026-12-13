import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { startBusy } from '../lib/busy';
import { useSocket } from '../lib/socket';
import { useT } from '../lib/i18n';
import { billName, guestCancelled, rupee, itemCount } from '../lib/format';
import { DietMark, Icon, Spice, Spinner, Switch, toast } from '../components/ui';
import { brandVars } from '../lib/brand';
// import LangSwitch from '../components/LangSwitch';  // language switch hidden for now
import { CartSheet, CatalogSheet, OrdersSheet, ServiceSheet, TablePickerSheet } from './Sheets';
import '../styles/customer.css';

const TAG_ICONS = { bestseller: 'star', chef: 'chef', new: 'sparkle', jain: null };

function useCart(key) {
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(cart)), [key, cart]);
  return [cart, setCart];
}

const NO_TABLE = { session: null, orders: [], bill: null, requests: [] };

/**
 * The ordering screen. Two ways in:
 *  - /m/:slug/:code  scanned at the table: the table comes from the QR, nothing to choose.
 *  - /order          "Order now" on the website (webSlug given): the guest picks their table,
 *                    kept in the address as ?table=<id>. Such orders always wait for staff to accept.
 */
export default function MenuPage({ webSlug }) {
  const params = useParams();
  const [search, setSearch] = useSearchParams();
  const web = !params.code;
  const slug = params.slug || webSlug;
  const picked = web ? search.get('table') : null;
  const code = web ? (picked ? `id:${picked}` : null) : params.code;
  const { t, local, lang } = useT();
  const [menu, setMenu] = useState(null);
  const [error, setError] = useState(null);
  const [table, setTable] = useState(NO_TABLE);
  const [tables, setTables] = useState(null); // website: the tables to choose from
  const [cart, setCart] = useCart(`mezbaan:cart:${slug}:${web ? 'web' : code}`);
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [celebrate, setCelebrate] = useState(null);
  const [closed, setClosed] = useState(null);
  const [moved, setMoved] = useState(null);
  const [activeCat, setActiveCat] = useState('all');
  const [bump, setBump] = useState(0);

  const pickTable = useCallback((id) => setSearch(id ? { table: id } : {}, { replace: true }), [setSearch]);
  const loadMenu = useCallback(() =>
    api(code ? `/public/menu/${slug}/${encodeURIComponent(code)}` : `/public/menu/${slug}`)
      .then((m) => { setMenu(m); setError(null); })
      .catch((e) => {
        // A picked table that no longer exists: just ask again instead of an error screen.
        if (web && code) { pickTable(null); toast(e.message, 'error'); } else setError(e.message);
      }), [slug, code, web, pickTable]);
  const loadTable = useCallback(() => {
    if (!code) return setTable(NO_TABLE);
    return api(`/public/table/${slug}/${encodeURIComponent(code)}`).then(setTable).catch(() => {});
  }, [slug, code]);

  useEffect(() => {
    if (web) api(`/public/tables/${slug}`).then(setTables).catch(() => setTables([]));
  }, [web, slug]);

  useEffect(() => { loadMenu(); loadTable(); }, [loadMenu, loadTable]);

  // Phones freeze background tabs; catch up the moment the customer looks again.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && (loadMenu(), loadTable());
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadMenu, loadTable]);

  useSocket((s) => code && s.emit('table:join', { slug, code }), {
    'menu:changed': loadMenu,
    'table:changed': loadTable,
    // Bill paid: this group is done. Clear any half-filled cart so the next group at this table
    // does not find someone else's dishes waiting.
    // Others may share this table on their own bills: only react when it is this phone's bill.
    'table:closed': ({ sessionId, total }) => {
      if (sessionId !== table.session?._id) return loadTable();
      setSheet(null); setCart({}); setClosed({ total }); loadTable();
    },
    // Staff shifted this phone's bill to another table: point the guest to that table's QR.
    'table:moved': ({ sessionId, label }) => {
      if (sessionId !== table.session?._id) return loadTable();
      setSheet(null); setMoved(label); loadTable();
    },
  }, [slug, code]);

  useEffect(() => {
    if (!menu) return;
    document.title = menu.table ? `${menu.restaurant.name} · ${t('common.tableN', { n: menu.table.label })}` : menu.restaurant.name;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', menu.restaurant.brandColor);
  }, [menu, t]);

  const itemsById = useMemo(() => new Map((menu?.items || []).map((i) => [i._id, i])), [menu]);
  const lines = useMemo(() => Object.entries(cart)
    .map(([id, v]) => ({ item: itemsById.get(id), qty: v.qty, note: v.note || '' }))
    .filter((l) => l.item && l.qty > 0), [cart, itemsById]);

  const add = (id) => { setCart((c) => ({ ...c, [id]: { ...c[id], qty: (c[id]?.qty || 0) + 1 } })); setBump((b) => b + 1); };
  const dec = (id) => setCart((c) => {
    const qty = (c[id]?.qty || 0) - 1;
    const next = { ...c };
    if (qty <= 0) delete next[id]; else next[id] = { ...c[id], qty };
    return next;
  });
  const setNote = (id, note) => setCart((c) => ({ ...c, [id]: { ...c[id], note } }));

  const sections = useMemo(() => {
    if (!menu) return [];
    const q = query.trim().toLowerCase();
    // Search matches both the English and the local name, whatever language is chosen.
    const match = (i) => (!vegOnly || i.diet === 'veg') && (!q
      || i.name.toLowerCase().includes(q) || i.nameLocal?.includes(query.trim()) || i.description?.toLowerCase().includes(q));
    return menu.categories
      .map((c) => ({ ...c, items: menu.items.filter((i) => i.category === c._id && match(i)).sort((a, b) => b.isAvailable - a.isAvailable) }))
      .filter((c) => c.items.length);
  }, [menu, query, vegOnly]);

  const suggestions = useMemo(() => {
    if (!menu) return [];
    return menu.items
      .filter((i) => i.isAvailable && !cart[i._id] && i.price <= 120 && (!vegOnly || i.diet === 'veg'))
      .sort((a, b) => b.tags.includes('bestseller') - a.tags.includes('bestseller'))
      .slice(0, 6);
  }, [menu, cart, vegOnly]);

  /* ----- category tabs: "All" lists every section, a tab shows only its own items ----- */
  const toolbarRef = useRef(null);
  const chipsRef = useRef(null);
  const tab = activeCat === 'all' || query.trim() || !sections.some((s) => s._id === activeCat) ? 'all' : activeCat;
  const shown = tab === 'all' ? sections : sections.filter((s) => s._id === tab);
  useEffect(() => {
    const chip = chipsRef.current?.querySelector(`[data-id="${tab}"]`);
    chip?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [tab]);

  const jumpTo = (id) => {
    setActiveCat(id);
    setSheet(null);
    // bring the list's start under the toolbar, but don't jump down if the guest is still at the top
    const menuEl = document.querySelector('.cust .menu');
    const bar = toolbarRef.current;
    if (menuEl && bar && bar.getBoundingClientRect().top <= 0) {
      window.scrollTo({ top: menuEl.getBoundingClientRect().top + window.scrollY - bar.offsetHeight, behavior: 'auto' });
    }
  };

  async function placeOrder({ note, customerName }) {
    const order = await api('/public/orders', {
      method: 'POST',
      body: { slug, code, note, customerName, items: lines.map((l) => ({ itemId: l.item._id, qty: l.qty, note: l.note })) },
    });
    setCart({});
    setSheet(null);
    setCelebrate(order);
    loadTable();
  }

  async function request(type) {
    // keep the spinner up until the fresh table state is in, so "Ask for bill" can't be pressed twice
    const done = startBusy();
    try {
      // The name (if they gave one when ordering) tells staff who at the table is asking.
      const name = localStorage.getItem('mezbaan:name') || '';
      await api('/public/requests', { method: 'POST', body: { slug, code, type, name } });
      toast(t({ waiter: 'c.reqWaiter', water: 'c.reqWater', bill: 'c.reqBill' }[type]));
      await loadTable();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      done();
    }
  }

  async function cancelOrder(o) {
    const done = startBusy();
    try {
      await api(`/public/orders/${o._id}/cancel`, { method: 'POST', body: { slug, code } });
      toast(t('c.cancelled', { n: o.orderNo }));
      await loadTable();
    } finally {
      done();
    }
  }

  if (error) return <ErrorScreen message={error} onRetry={loadMenu} />;
  if (!menu) return <div className="cust"><Spinner page /></div>;

  const { restaurant } = menu;
  const live = [...table.orders].reverse().find((o) => !['served', 'rejected'].includes(o.status));
  const count = itemCount(lines);
  const stamp = menu.table ? billName(menu.table.label, table.session?.letter) : '?'; // "3", or "3-B" on a shared table
  // Website: the guest may switch tables until they have a bill running on one.
  const canPick = web && !table.session;
  const openPicker = () => (canPick ? setSheet('tables') : toast(t('c.billHere', { t: stamp })));
  const subtotal = lines.reduce((s, l) => s + l.item.price * l.qty, 0);

  return (
    <div className="cust" style={brandVars(restaurant.brandColor)}>
      {/* Compact header: logo (with the kitchen's state under it) on the left, the table on the right. */}
      <header className="hero">
        <div className="hero-pattern" aria-hidden="true" />
        <div className="hero-row">
          <div className="hero-brand">
            <h1 className="hero-logo"><span className="logo-mark" aria-hidden="true" /><span className="sr-only">{restaurant.name}</span></h1>
            <span className={`kitchen-status ${restaurant.isAcceptingOrders ? '' : 'off'}`}>
              <i />{t(restaurant.isAcceptingOrders ? 'c.kitchenOpen' : 'c.kitchenClosed')}
              {menu.table?.area && <em> · {menu.table.area}</em>}
            </span>
          </div>
          {/* <LangSwitch tone="glass" /> hidden for now (see LANG_SWITCH_ON in lib/i18n.jsx) */}
          {web ? (
            <button className={`table-stamp pickable ${menu.table ? '' : 'empty'}`} onClick={openPicker} aria-label={t('c.pickTable')}>
              <small>{t('common.table')}</small><b className={stamp.length > 5 ? 'xlong' : stamp.length > 3 ? 'long' : ''}>{stamp}</b>
              <span className="stamp-edit">{menu.table ? t('c.change') : t('c.choose')}</span>
            </button>
          ) : (
            <div className="table-stamp"><small>{t('common.table')}</small><b className={stamp.length > 5 ? 'xlong' : stamp.length > 3 ? 'long' : ''}>{stamp}</b></div>
          )}
        </div>
      </header>

      {table.orders.length > 0 && (
        <button className={`live-strip ${live ? `is-${live.status}` : ''}`} onClick={() => setSheet('orders')}>
          {live ? (
            <>
              <span className="live-dot" />
              <span><b>{t('common.orderNo', { n: live.orderNo })}</b> · {t(`status.${live.status}.short`)}</span>
            </>
          ) : table.session ? (
            <><Icon name="receipt" size={18} /><span><b>{t('c.yourTable')}</b> · {t('common.orders', { n: table.orders.length })} · {rupee(table.bill?.total)}</span></>
          ) : (
            <><Icon name="receipt" size={18} /><span><b>{t('common.orderNo', { n: table.orders.at(-1).orderNo })}</b> · {t(guestCancelled(table.orders.at(-1)) ? 'c.cancelledTitle' : 'status.rejected.title')}</span></>
          )}
          <span className="live-cta">{t(live || !table.session ? 'c.track' : 'c.viewBill')}<Icon name="right" size={16} /></span>
        </button>
      )}

      <div className="toolbar" ref={toolbarRef}>
        <div className="toolbar-row">
          <label className="search">
            <Icon name="search" size={18} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('c.search')} aria-label={t('c.search')} type="search" />
            {query && <button onClick={() => setQuery('')} aria-label={t('c.clearSearch')}><Icon name="x" size={16} /></button>}
          </label>
          <label className="veg-toggle">
            <DietMark diet="veg" size={14} />
            <span>{t('c.veg')}</span>
            <Switch checked={vegOnly} onChange={setVegOnly} label={t('c.vegOnly')} />
          </label>
        </div>
        <nav className="chips" ref={chipsRef} aria-label={t('c.sections')}>
          <button data-id="all" className={`chip ${tab === 'all' ? 'on' : ''}`} onClick={() => jumpTo('all')}>{t('c.all')}</button>
          {sections.map((s) => (
            <button key={s._id} data-id={s._id} className={`chip ${tab === s._id ? 'on' : ''}`} onClick={() => jumpTo(s._id)}>
              {local(s)}
            </button>
          ))}
        </nav>
      </div>

      {!restaurant.isAcceptingOrders && (
        <div className="closed-banner">
          <Icon name="clock" size={20} />
          <div><b>{t('c.closedTitle')}</b><br />{t('c.closedSub')}</div>
        </div>
      )}

      <main className="menu">
        {sections.length === 0 && (
          <div className="empty">
            <p className="empty-big">{t('c.noMatchTitle')}</p>
            <p>{t('c.noMatch')}</p>
            <button className="btn btn-soft btn-sm" onClick={() => { setQuery(''); setVegOnly(false); }}>{t('c.clearFilters')}</button>
          </div>
        )}
        {shown.map((s) => (
          <section key={s._id} id={`cat-${s._id}`} data-id={s._id} className="menu-section">
            <h2 className="section-title">
              <span>{local(s)}</span>
              {s.nameLocal && <span className="section-local">{lang === 'en' ? s.nameLocal : s.name}</span>}
            </h2>
            {s.items.map((item) => (
              <Dish key={item._id} item={item} qty={cart[item._id]?.qty || 0} onAdd={() => add(item._id)} onDec={() => dec(item._id)} canOrder={restaurant.isAcceptingOrders} />
            ))}
          </section>
        ))}
        <footer className="menu-foot">
          {restaurant.taxPercent > 0 && (
            <p>{restaurant.serviceChargePercent
              ? t('c.taxNoteService', { tax: restaurant.taxPercent, sc: restaurant.serviceChargePercent })
              : t('c.taxNote', { tax: restaurant.taxPercent })}</p>
          )}
          {restaurant.address && <p>{restaurant.address}</p>}
          {restaurant.phone && <p className="powered"><b>{restaurant.name}</b> · {restaurant.phone}</p>}
        </footer>
      </main>

      <div className={`dock ${count ? 'has-cart' : ''}`}>
        <div className="dock-fabs">
          <button className="fab fab-menu" onClick={() => setSheet('catalog')}><Icon name="list" size={18} />{t('c.menu')}</button>
          {code && ( /* calling staff needs a table */
            <button className="fab fab-bell" onClick={() => setSheet('service')} aria-label={t('c.callStaff')}>
              <Icon name="concierge" size={22} />
              {table.requests.length > 0 && <span className="fab-badge" />}
            </button>
          )}
        </div>
        {count > 0 && (
          <button className="cartbar" onClick={() => setSheet('cart')}>
            <span className="cartbar-count" key={bump}>{count}</span>
            <span className="cartbar-text">
              <b>{t('c.items', { n: count })} · {rupee(subtotal)}</b>
              <small>{t(restaurant.taxPercent ? 'c.plusTaxes' : 'c.payAtCounter')}</small>
            </span>
            <span className="cartbar-cta">{t('c.viewOrder')}<Icon name="arrow" size={18} /></span>
          </button>
        )}
      </div>

      <CatalogSheet open={sheet === 'catalog'} onClose={() => setSheet(null)} sections={sections} active={tab} onPick={jumpTo} />
      <CartSheet
        open={sheet === 'cart'} onClose={() => setSheet(null)} lines={lines} restaurant={restaurant} tableLabel={menu.table && stamp}
        suggestions={suggestions} onAdd={add} onDec={dec} onNote={setNote} onPlace={placeOrder}
        web={web} onPickTable={canPick ? () => setSheet('tables') : null}
      />
      {web && (
        <TablePickerSheet
          open={sheet === 'tables'} onClose={() => setSheet(null)} tables={tables} current={picked}
          onPick={(id) => { pickTable(id); setSheet(count ? 'cart' : null); }}
        />
      )}
      <OrdersSheet
        open={sheet === 'orders'} onClose={() => setSheet(null)} state={table} restaurant={restaurant}
        onRequestBill={() => request('bill')} onOrderMore={() => setSheet(null)} onCancel={cancelOrder}
      />
      <ServiceSheet
        open={sheet === 'service'} onClose={() => setSheet(null)} openRequests={table.requests.map((r) => r.type)}
        hasOrders={!!table.session} onRequest={(type) => { request(type); setSheet(null); }}
      />

      {celebrate && <Celebrate order={celebrate} onDone={() => { setCelebrate(null); setSheet('orders'); }} />}
      {moved && (
        <div className="thanks">
          <div className="thanks-card">
            <h2>{t('c.movedTitle', { t: moved })}</h2>
            <p className="thanks-sub">{t('c.movedSub', { t: moved })}</p>
            <button className="btn btn-block" onClick={() => setMoved(null)}>{t('common.ok')}</button>
          </div>
        </div>
      )}
      {closed && <ThankYou restaurant={restaurant} total={closed.total} onDone={() => setClosed(null)} />}
    </div>
  );
}

function Dish({ item, qty, onAdd, onDec, canOrder }) {
  const { t, local, other } = useT();
  const soldOut = !item.isAvailable;
  const name = local(item);
  return (
    <article className={`dish ${soldOut ? 'sold-out' : ''} ${qty ? 'in-cart' : ''}`}>
      <div className="dish-main">
        <div className="dish-meta">
          <DietMark diet={item.diet} size={15} />
          {item.tags.map((tag) => tag in TAG_ICONS && (
            <span key={tag} className={`tag tag-${tag}`}>{TAG_ICONS[tag] && <Icon name={TAG_ICONS[tag]} size={11} stroke={2.4} />}{t(`tag.${tag}`)}</span>
          ))}
        </div>
        <h3 className="dish-name">{name}</h3>
        {other(item) && <p className="dish-local">{other(item)}</p>}
        <p className="dish-price">{rupee(item.price)}<Spice level={item.spiceLevel} /></p>
        {item.description && <p className="dish-desc">{item.description}</p>}
      </div>
      <div className={`dish-side ${item.imageUrl ? 'with-img' : ''}`}>
        {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" />}
        {soldOut ? (
          <span className="soldout-tag">{t('common.soldOut')}</span>
        ) : !canOrder ? null : qty ? (
          <div className="stepper">
            <button onClick={onDec} aria-label={t('c.removeOne', { name })}><Icon name="minus" size={16} stroke={2.6} /></button>
            <span key={qty} className="stepper-n">{qty}</span>
            <button onClick={onAdd} aria-label={t('c.addOneMore', { name })}><Icon name="plus" size={16} stroke={2.6} /></button>
          </div>
        ) : (
          <button className="add-btn" onClick={onAdd} aria-label={t('c.addName', { name })}>{t('c.add')}<Icon name="plus" size={14} stroke={3} /></button>
        )}
      </div>
    </article>
  );
}

function Celebrate({ order, onDone }) {
  const { t } = useT();
  // Keep the latest onDone in a ref: the parent passes a new function on every render (socket
  // updates etc.), and restarting the timer each time kept this screen up for too long.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), 1800);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="celebrate" onClick={onDone} role="status">
      <div className="celebrate-art" aria-hidden="true">
        <div className="steam"><i /><i /><i /></div>
        <svg viewBox="0 0 120 70" width="150">
          <path d="M8 26h104a52 40 0 0 1-104 0z" fill="#fff6e5" />
          <path d="M8 26h104" stroke="#2a1205" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="60" cy="27" rx="44" ry="6" fill="#f4b33d" />
          <circle cx="42" cy="25" r="5" fill="#d23a17" /><circle cx="60" cy="23" r="6" fill="#1d8a3f" /><circle cx="78" cy="25" r="5" fill="#d23a17" />
        </svg>
      </div>
      <p className="celebrate-kicker">{t('c.sentKicker', { n: order.orderNo })}</p>
      <h2 className="celebrate-title">{t('c.sentTitle')}</h2>
      <p className="celebrate-sub">{t(order.status === 'placed' ? 'c.sentSubPlaced' : 'c.sentSubCooking')}</p>
    </div>
  );
}

function ThankYou({ restaurant, total, onDone }) {
  const { t } = useT();
  return (
    <div className="thanks">
      <div className="thanks-card">
        <span className="thanks-namaste" aria-hidden="true">
          {/* folded hands, drawn in the brand's own colours instead of the emoji */}
          <svg width="52" height="52" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <g id="namaste-hand">
              <path d="M24 5c-3.4 1-6.2 6.6-7.4 13.6L15 27c-.6 3-2.6 5.6-5 7.6" />
              <path d="M24 5v26.5" />
              <path d="M24 22.5c-1.8-.4-3.3.6-3.6 2.6" />
              <path d="M10 34.6l8 8" />
              <path d="M24 31.5l-6 11.1" />
            </g>
            <use href="#namaste-hand" transform="matrix(-1 0 0 1 48 0)" />
          </svg>
        </span>
        <h2>{t('c.thanks')}</h2>
        <p className="thanks-sub">{t('c.thanksSub', { name: restaurant.name })}</p>
        {total > 0 && <p className="thanks-paid">{t('c.billSettled', { amt: rupee(total) })}</p>}
        <p className="thanks-sub">{t('c.visitAgain')}</p>
        <button className="btn btn-block" onClick={onDone}>{t('c.backToMenu')}</button>
      </div>
    </div>
  );
}

function ErrorScreen({ message, onRetry }) {
  const { t } = useT();
  return (
    <div className="cust error-screen">
      <div className="error-plate" aria-hidden="true">?</div>
      <h1>{t('c.oops')}</h1>
      <p>{message}</p>
      <button className="btn" onClick={onRetry}><Icon name="refresh" size={18} />{t('c.tryAgain')}</button>
    </div>
  );
}
