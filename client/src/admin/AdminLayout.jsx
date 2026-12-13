import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet } from 'react-router-dom';
import { api, auth } from '../lib/api';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useConnected, useSocket } from '../lib/socket';
import { audioReady, playNewOrder, playRequest, unlockAudio } from '../lib/sound';
import { Icon, Spinner, Switch, toast } from '../components/ui';
// import LangSwitch from '../components/LangSwitch';  // language switch hidden for now
import '../styles/admin.css';

const NAV = [
  { to: '/admin', end: true, icon: 'flame', label: 'nav.live', badge: 'live' },
  { to: '/admin/tables', icon: 'tables', label: 'nav.tables', badge: 'tables' },
  { to: '/admin/menu', icon: 'book', label: 'nav.menu' },
  { to: '/admin/qr', icon: 'qr', label: 'nav.qr', owner: true },
  { to: '/admin/reports', icon: 'chart', label: 'nav.reports', owner: true },
  { to: '/admin/settings', icon: 'sliders', label: 'nav.settings', owner: true },
];

// After midnight it is still the evening shift (the kitchen closes at 11 pm).
const greeting = (h = new Date().getHours()) =>
  h >= 4 && h < 12 ? 'a.goodMorning' : h >= 12 && h < 17 ? 'a.goodAfternoon' : 'a.goodEvening';

export default function AdminLayout() {
  const { user, restaurant, loading, logout, setRestaurant } = useSession();
  const { t } = useT();
  const connected = useConnected();
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('mezbaan:sound') !== 'off');
  const [audioOk, setAudioOk] = useState(audioReady());
  const [badges, setBadges] = useState({ live: 0, tables: 0 });
  const unseen = useRef(0);

  const refreshBadges = () => Promise.all([api('/orders/active'), api('/requests')])
    .then(([orders, reqs]) => setBadges({ live: orders.filter((o) => o.status === 'placed').length, tables: reqs.length }))
    .catch(() => {});

  useEffect(() => { if (user) refreshBadges(); }, [user]);

  // Browsers block sound until the first tap anywhere on the page.
  useEffect(() => {
    if (audioOk) return;
    const unlock = () => { unlockAudio(); setTimeout(() => setAudioOk(audioReady()), 50); };
    document.addEventListener('pointerdown', unlock, { once: true });
    return () => document.removeEventListener('pointerdown', unlock);
  }, [audioOk]);

  useEffect(() => {
    const reset = () => { if (!document.hidden) { unseen.current = 0; document.title = 'Daawat · Admin'; } };
    reset();
    document.addEventListener('visibilitychange', reset);
    return () => document.removeEventListener('visibilitychange', reset);
  }, []);

  useSocket((s) => s.emit('staff:join', auth.token), {
    'order:new': (o) => {
      if (soundOn) playNewOrder();
      const msg = t('a.newOrderFrom', { t: o.tableLabel });
      if (document.hidden) document.title = `(${++unseen.current}) ${msg}`;
      toast(msg);
      refreshBadges();
    },
    'order:updated': refreshBadges,
    'request:new': (r) => {
      if (soundOn) playRequest();
      toast(t(`req.${r.type}`, { t: r.tableLabel }));
      refreshBadges();
    },
    'request:done': refreshBadges,
    'session:closed': refreshBadges,
    'restaurant:updated': setRestaurant,
  }, [user?._id]);

  if (loading) return <div className="admin"><Spinner page /></div>;
  if (!user) return <Navigate to="/admin/login" replace />;

  const isOwner = user.role === 'owner' || user.role === 'superowner';
  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem('mezbaan:sound', next ? 'on' : 'off');
    if (next) { unlockAudio(); playRequest(); setAudioOk(true); }
  };
  const toggleAccepting = async (value) => {
    try {
      setRestaurant(await api('/restaurant/accepting', { method: 'PATCH', body: { isAcceptingOrders: value } }));
      toast(t(value ? 'a.ordersOn' : 'a.ordersOff'));
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="admin">
      <nav className="side">
        <span className="side-logo logo-mark" role="img" aria-label={restaurant?.name || 'Daawat'} />
        <div className="side-links">
          {NAV.filter((n) => isOwner || !n.owner).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="side-link">
              <Icon name={n.icon} size={20} />
              <span>{t(n.label)}</span>
              {n.badge && badges[n.badge] > 0 && <b className="side-badge">{badges[n.badge]}</b>}
            </NavLink>
          ))}
        </div>
        {/* Desktop: the shop controls live here, so there is no top bar and the page gets the full height */}
        <div className="side-ctls">
          <span className={`conn ${connected ? 'ok' : ''}`}><i />{t(connected ? 'a.live' : 'a.reconnecting')}</span>
          <label className={`side-ctl accepting ${restaurant?.isAcceptingOrders ? 'on' : ''}`}>
            <Icon name="power" size={18} />
            <span>{t(restaurant?.isAcceptingOrders ? 'a.takingOrders' : 'a.ordersPaused')}</span>
            <Switch checked={!!restaurant?.isAcceptingOrders} onChange={toggleAccepting} label={t('a.takingOrders')} />
          </label>
          <label className={`side-ctl ${soundOn ? 'on' : ''}`}>
            <Icon name={soundOn ? 'volume' : 'mute'} size={18} />
            <span>{t(soundOn ? 'a.soundOn' : 'a.soundOff')}</span>
            <Switch checked={soundOn} onChange={toggleSound} label={t('a.soundOn')} tone="haldi" />
          </label>
        </div>
        <div className="side-user">
          <span className="avatar">{user.name[0]}</span>
          <div><b>{user.name}</b><small>{t(`common.${user.role}`)}</small></div>
          <button onClick={logout} aria-label={t('a.logout')} title={t('a.logout')}><Icon name="logout" size={18} /></button>
        </div>
      </nav>

      <div className="main">
        <header className="topbar">
          {/* Phones only (on desktop these controls are in the sidebar): greeting, date and the shop controls. */}
          <div className="topbar-title">
            <div>
              <h1>{t(greeting(), { name: user.name.split(' ')[0] })}</h1>
              <small>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
            </div>
            <span className={`conn ${connected ? 'ok' : ''}`} title={t(connected ? 'a.live' : 'a.reconnecting')}><i /><span>{t(connected ? 'a.live' : 'a.reconnecting')}</span></span>
          </div>
          <div className="topbar-actions">
            {/* <LangSwitch tone="dark" /> */}  {/* Language switch hidden for now (see LANG_SWITCH_ON in lib/i18n.jsx) */}
            <label className={`accepting ${restaurant?.isAcceptingOrders ? 'on' : ''}`}>
              <span>{t(restaurant?.isAcceptingOrders ? 'a.takingOrders' : 'a.ordersPaused')}</span>
              <Switch checked={!!restaurant?.isAcceptingOrders} onChange={toggleAccepting} label={t('a.takingOrders')} />
            </label>
            <button className={`icon-chip ${soundOn ? 'on' : ''}`} onClick={toggleSound} title={t(soundOn ? 'a.soundOn' : 'a.soundOff')} aria-label={t(soundOn ? 'a.soundOn' : 'a.soundOff')}>
              <Icon name={soundOn ? 'volume' : 'mute'} size={19} />
            </button>
            <button className="icon-chip mobile-only" onClick={logout} aria-label={t('a.logout')} title={t('a.logout')}>
              <Icon name="logout" size={18} />
            </button>
          </div>
        </header>
        {soundOn && !audioOk && (
          <button className="sound-hint" onClick={() => { unlockAudio(); setAudioOk(true); playRequest(); }}>
            <Icon name="bell" size={16} />{t('a.tapForBell')}
          </button>
        )}
        <Outlet context={{ isOwner, restaurant, setRestaurant }} />
      </div>
    </div>
  );
}
