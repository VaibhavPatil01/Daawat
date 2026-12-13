import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useT } from '../lib/i18n';
import { Icon, toast } from '../components/ui';
import { MAP_EMBED_URL, SOCIAL } from '../lib/brand';
// import LangSwitch from '../components/LangSwitch';  // language switch hidden for now
import '../styles/landing.css';

// Top bar and phone drawer: just the three places a visitor goes to; "Order Now" and "Login"
// sit after them as buttons. The menu has its own page, Visit us is the footer.
const NAV_LINKS = [
  ['/', 'l.home', 'home'],
  ['/menu', 'l.navMenu', 'book'],
  ['/#visit', 'l.navVisit', 'pin'],
];
// Footer quick links: the full list, sections of the home page included.
const FOOT_LINKS = [
  ['/', 'l.home'],
  ['/menu', 'l.navMenu', 'book'],
  ['/#about', 'l.navAbout', 'chef'],
  ['/#order', 'l.navOrder', 'qr'],
  ['/#visit', 'l.navVisit', 'pin'],
];

// Header, phone drawer and footer around every public website page.
// `ready` turns true once the page's data has loaded, so a "/#section" link can scroll to the
// right place after the content above it has taken its full height.
export default function SiteShell({ site, ready, children }) {
  const { t } = useT();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [navOpen, setNavOpen] = useState(false); // phone drawer menu
  const burgerRef = useRef(null);
  const drawerCloseRef = useRef(null);
  const wasOpen = useRef(false);
  const r = site?.restaurant;
  const phoneDigits = (r?.phone || '').replace(/[^\d+]/g, '');

  // A new page starts at the top; "/#order" style links scroll to that section.
  // Within the same page the scroll glides; coming from another page it jumps straight there.
  const lastPath = useRef(null);
  useEffect(() => {
    const samePage = lastPath.current === location.pathname;
    lastPath.current = location.pathname;
    const id = location.hash.slice(1);
    // No section: a new page starts at the top; "Home" or the logo clicked on the home page glides up.
    if (!id) { window.scrollTo({ top: 0, behavior: samePage ? 'smooth' : 'instant' }); return; }
    const el = document.getElementById(decodeURIComponent(id));
    if (!el) return;
    el.scrollIntoView({ behavior: samePage ? 'smooth' : 'instant' });
    // The top bar slims down once the page scrolls, which moves everything up a little:
    // after it has, land on the section again if it ended up off by more than a few pixels.
    const fix = () => {
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (Math.abs(el.getBoundingClientRect().top - pad) > 3) el.scrollIntoView({ behavior: 'smooth' });
    };
    const timer = setTimeout(fix, samePage ? 1100 : 400);
    return () => clearTimeout(timer);
  }, [location.key, location.pathname, location.hash, ready]);

  // Phone drawer: while open, lock page scroll, close on Escape or when the screen gets wide,
  // and move keyboard focus into the drawer (back to the hamburger when it closes).
  useEffect(() => {
    if (!navOpen) {
      if (wasOpen.current) burgerRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    drawerCloseRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && setNavOpen(false);
    const wide = window.matchMedia('(min-width: 901px)');
    const onWide = (e) => e.matches && setNavOpen(false);
    window.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [navOpen]);
  const closeOnLink = (e) => e.target.closest('a') && setNavOpen(false);
  // Customer accounts are not built yet: Login only says so.
  const comingSoon = () => toast(t('l.comingSoon'), 'soon');

  // Big logo at the top of the page; it shrinks once the visitor scrolls, so the sticky bar stays slim.
  // Shrinking the bar pulls the page up ~32px and the browser shifts the scroll to match,
  // so one fixed threshold would flip on/off forever (flicker). Turn on past 80, off below 10:
  // the gap is wider than that shift.
  useEffect(() => {
    const on = () => {
      const y = window.scrollY;
      setScrolled(s => (s ? y > 10 : y > 80));
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  return (
    <div className="site">
      <header className={`s-nav ${scrolled ? 'scrolled' : ''}`}>
        <Link to="/" className="s-logo logo-mark" aria-label={r?.name || 'Daawat'} />
        <nav className="s-links">
          {NAV_LINKS.map(([to, k]) => (
            to.includes('#')
              ? <Link key={to} to={to}>{t(k)}</Link>
              : <NavLink key={to} to={to} end>{t(k)}</NavLink> /* underlined on its own page */
          ))}
        </nav>
        {/* Buttons, right-most: Login (outline, secondary) then Order Now (filled, the main action, last
            where the eye ends). On phones Login moves into the drawer and Order Now stays in the bar. */}
        <div className="s-actions">
          <button type="button" className="s-login" onClick={comingSoon}><Icon name="user" size={17} />{t('l.login')}</button>
          <Link to="/order" className="s-order-btn">{t('l.ctaOrder')}</Link>
          {/* Phones: the links move into a drawer that slides in from the left. */}
          <button
            ref={burgerRef} type="button" className="s-burger" aria-expanded={navOpen} aria-controls="site-drawer"
            aria-label={t('l.openNav')} onClick={() => setNavOpen(true)}
          >
            <Icon name="burger" size={24} />
          </button>
        </div>
        {/* <LangSwitch tone="light" /> */}  {/* Language switch hidden for now (see LANG_SWITCH_ON in lib/i18n.jsx) */}
      </header>

      {/* Phone drawer (hidden on wide screens). Tapping the dark backdrop, a link, ✕ or Escape closes it. */}
      <div className={`s-drawer-bg ${navOpen ? 'open' : ''}`} onClick={() => setNavOpen(false)} aria-hidden="true" />
      <aside
        id="site-drawer" className={`s-drawer ${navOpen ? 'open' : ''}`} inert={!navOpen}
        role="dialog" aria-modal="true" aria-label={t('l.navMenu')}
      >
        <div className="s-drawer-top">
          <span className="s-drawer-logo logo-mark" role="img" aria-label={r?.name || 'Daawat'} />
          <button ref={drawerCloseRef} type="button" className="s-drawer-x" aria-label={t('l.closeNav')} onClick={() => setNavOpen(false)}>
            <Icon name="x" size={22} />
          </button>
        </div>
        <small className="s-drawer-kicker">{t('l.explore')}</small>
        <nav className="s-drawer-links" onClick={closeOnLink}>
          {NAV_LINKS.map(([to, k, icon]) => (
            <Link key={to} to={to}><i><Icon name={icon} size={19} /></i>{t(k)}<Icon name="right" size={18} /></Link>
          ))}
          <button type="button" onClick={comingSoon}><i><Icon name="user" size={19} /></i>{t('l.login')}<Icon name="right" size={18} /></button>
        </nav>
        {/* Dark card at the bottom: how to reach us, and the main action */}
        <div className="s-drawer-card">
          <ul>
            {r?.phone && <li><Icon name="call" size={17} /><a href={`tel:${phoneDigits}`}>{r.phone}</a></li>}
            {r?.address && <li><Icon name="pin" size={17} /><span>{r.address}</span></li>}
            <li><Icon name="clock" size={17} /><span>{t('l.hoursVal')}</span></li>
          </ul>
          <Link to="/order" className="btn btn-lg s-drawer-cta" onClick={closeOnLink}>{t('l.ctaOrder')}<Icon name="arrow" size={18} /></Link>
        </div>
      </aside>

      <main>{children}</main>

      {/* "Visit us" links land here: address, hours, phone and the map */}
      <footer className="s-foot" id="visit">
        <div className="s-foot-brand">
          <span className="s-foot-logo logo-mark" role="img" aria-label={r?.name || 'Daawat'} />
          <p>{t('l.footAbout')}</p>
          <div className="s-social">
            {r?.phone && <a href={`tel:${phoneDigits}`} aria-label={t('l.call')}><Icon name="call" size={18} /></a>}
            {r?.phone && <a href={`https://wa.me/${phoneDigits.replace('+', '')}`} target="_blank" rel="noreferrer" aria-label={t('l.whatsapp')}><Icon name="whatsapp" size={19} /></a>}
            {SOCIAL.instagram && <a href={SOCIAL.instagram} target="_blank" rel="noreferrer" aria-label="Instagram"><Icon name="instagram" size={19} /></a>}
            {SOCIAL.facebook && <a href={SOCIAL.facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><Icon name="facebook" size={19} /></a>}
          </div>
        </div>
        <div>
          <h4>{t('l.footLinks')}</h4>
          {FOOT_LINKS.map(([to, k]) => <Link key={to} to={to}>{t(k)}</Link>)}
        </div>
        <div>
          <h4>{t('l.footContact')}</h4>
          <ul className="s-foot-contact">
            {r?.address && <li><Icon name="pin" size={18} /><span>{r.address}</span></li>}
            {r?.phone && <li><Icon name="call" size={18} /><a href={`tel:${phoneDigits}`}>{r.phone}</a></li>}
            <li><Icon name="clock" size={18} /><span>{t('l.hoursVal')}</span></li>
          </ul>
        </div>
        {r?.address && (
          <div>
            <h4>{t('l.location')}</h4>
            {/* Google's free embed (no API key; it has its own "open in Maps" link). Loads only when the footer scrolls into view. */}
            <div className="s-map">
              <iframe
                title={t('l.mapTitle', { name: r.name })} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
                src={MAP_EMBED_URL || `https://maps.google.com/maps?q=${encodeURIComponent(r.address)}&z=16&output=embed`}
              />
            </div>
          </div>
        )}
        <div className="s-foot-bottom">
          <p>{t('l.rights', { y: new Date().getFullYear(), name: r?.name || 'Daawat' })}</p>
          <button type="button" onClick={() => window.scrollTo({ top: 0 })}>{t('l.backTop')}<Icon name="up" size={15} /></button>
        </div>
      </footer>
    </div>
  );
}
