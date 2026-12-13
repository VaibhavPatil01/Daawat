import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { api } from './lib/api';
import { defaultBaseUrl, menuUrl } from './lib/bill';
import { useT } from './lib/i18n';
import { Icon } from './components/ui';
import { REVIEWS, REVIEWS_ARE_SAMPLES } from './lib/reviews';
import SiteShell from './site/SiteShell';
import DishCard from './site/DishCard';
import { useSite } from './site/useSite';

// How ordering works: step number and its icon
const STEPS = [['1', 'qr'], ['2', 'dish'], ['3', 'receipt']];

const PERKS = [['leaf', 'l.k1'], ['bolt', 'l.k2'], ['receipt', 'l.k3'], ['users', 'l.k4']];

// The home page. The full menu lives on its own page (/menu); here we show a few favourites.
export default function Landing() {
  const { t } = useT();
  const { site, failed } = useSite();
  const [qr, setQr] = useState('');
  const [tryUrl, setTryUrl] = useState('');
  const [faqOpen, setFaqOpen] = useState(1); // FAQ accordion: first question open

  useEffect(() => { document.title = site?.restaurant?.name || 'Daawat'; }, [site]);

  // Demo mode: a QR for the sample table, so visitors can try ordering from this page.
  useEffect(() => {
    if (!site?.tryTable) return;
    let alive = true;
    api('/public/host-info').catch(() => ({ lan: [] })).then(async (host) => {
      const url = menuUrl(defaultBaseUrl(site.restaurant, host.lan), site.restaurant.slug, site.tryTable.code);
      const img = await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#2b1d14', light: '#ffffff' } });
      if (alive) { setTryUrl(url); setQr(img); }
    });
    return () => { alive = false; };
  }, [site]);

  const r = site?.restaurant;
  const tryPath = site?.tryTable && `/m/${r.slug}/${site.tryTable.code}`;

  // Four favourites for the home page: bestsellers and chef's specials, one per menu section for variety,
  // skipping breads and drinks, and preferring names short enough to fit on one line of the card.
  const favourites = useMemo(() => {
    if (!site) return [];
    const order = new Map(site.categories.map((c, n) => [c._id, n]));
    const side = new Set(site.categories.filter((c) => /bread|roti|beverage|drink/i.test(c.name)).map((c) => c._id));
    const tagged = site.items.filter((i) => i.isAvailable && (i.tags?.includes('bestseller') || i.tags?.includes('chef')));
    const rest = site.items.filter((i) => i.isAvailable && !tagged.includes(i));
    const picks = [];
    const seen = new Set();
    // first pass: one per section, short names only; then relax each rule in turn until there are four
    for (const [pool, oneEach, short] of [[tagged, true, true], [tagged, true, false], [tagged, false, true], [tagged, false, false], [rest, false, false]]) {
      for (const i of pool) {
        if (picks.length === 4) break;
        if (picks.includes(i) || side.has(i.category) && pool === tagged) continue;
        if (oneEach && seen.has(i.category)) continue;
        if (short && i.name.length > 21) continue;
        picks.push(i); seen.add(i.category);
      }
    }
    return picks.sort((a, b) => order.get(a.category) - order.get(b.category));
  }, [site]);

  return (
    <SiteShell site={site} ready={!!site || failed}>
      <section className="s-hero" id="top">
        <div className="s-hero-copy">
          <h1><span>{t('l.h1a')}</span><br /><em>{t('l.h1b')}</em></h1>
          <p className="s-sub">{t('l.sub')}</p>
          <div className="s-ctas">
            <Link to="/order" className="btn btn-lg">{t('l.ctaOrder')}</Link>
            <Link to="/menu" className="btn btn-lg btn-ghost">{t('l.ctaMenu')}</Link>
          </div>
          <ul className="s-badges">
            <li><i><Icon name="leaf" size={20} /></i>{t('l.p1')}</li>
            <li><i><Icon name="qr" size={20} /></i>{t('l.p2')}</li>
            <li><i><Icon name="dish" size={20} /></i>{t('l.p3')}</li>
            <li><i><Icon name="receipt" size={20} /></i>{t('l.p4')}</li>
          </ul>
        </div>

        {/* Right side: the photo in an arch-shaped frame, with a haldi shape behind it. */}
        <div className="s-hero-art">
          <picture className="s-hero-media">
            {/* Phones hide the photo, so give them a 1px placeholder instead of downloading it. */}
            <source media="(max-width: 760px)" srcSet="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" />
            <source type="image/webp" srcSet="/images/hero-veg-biryani-600.webp 600w, /images/hero-veg-biryani-1000.webp 1000w" sizes="505px" />
            <img src="/images/hero-veg-biryani-1000.jpg" width="1000" height="1333" alt={t('l.heroAlt')} fetchPriority="high" />
          </picture>
        </div>
      </section>

      {/* About: photo on the left, our story on the right. */}
      <section className="s-about" id="about" aria-labelledby="about-title">
        <div className="s-about-media">
          <picture>
            <source type="image/webp" srcSet="/images/about-chilli-paneer-768.webp" />
            <img src="/images/about-chilli-paneer-768.jpg" width="768" height="768" alt={t('l.aboutAlt')} loading="lazy" />
          </picture>
          {/* Small card floating on the photo's corner: opening hours */}
          <div className="s-about-badge">
            <i><Icon name="clock" size={20} /></i>
            <span><small>{t('l.openEvery')}</small><b>{t('l.hoursTime')}</b></span>
          </div>
        </div>
        <div className="s-about-copy">
          <p className="s-eyebrow"><Icon name="chef" size={18} />{t('l.aboutKicker')}</p>
          <h2 id="about-title">{t('l.aboutTitleA')} <em>{r?.name || 'Daawat'}</em></h2>
          {r?.tagline && <p className="s-about-tag">{r.tagline}</p>}
          <p>{t('l.about1')}</p>
          <p>{t('l.about2')}</p>
          <ul className="s-about-points">
            <li><Icon name="leaf" size={18} />{t('l.aboutPt1')}</li>
            <li><Icon name="users" size={18} />{t('l.aboutPt2')}</li>
            <li><Icon name="receipt" size={18} />{t('l.aboutPt3')}</li>
          </ul>
          <Link to="/menu" className="btn btn-lg">{t('l.fullMenu')}<Icon name="arrow" size={18} /></Link>
        </div>
      </section>

      {/* Decorative mandala peeking in from the screen edge where one section ends and the next begins */}
      <div className="s-mandala right" aria-hidden="true" />

      {/* A taste of the menu: four favourites and a link to the full menu page */}
      <section className="s-popular" aria-labelledby="popular-title">
        <div className="s-popular-head">
          <div>
            <p className="s-eyebrow"><Icon name="chef" size={18} />{t('l.menuKicker')}</p>
            <h2 id="popular-title">{t('l.favTitle')}</h2>
            <p>{t('l.favSub')}</p>
          </div>
          <Link to="/menu" className="s-more">{t('l.fullMenu')}<span><Icon name="arrow" size={17} /></span></Link>
        </div>
        {failed && <p className="s-empty">{t('l.noData')}</p>}
        {site && <div className="s-dishes">{favourites.map((i) => <DishCard key={i._id} item={i} to={`/menu#cat-${i.category}`} />)}</div>}
      </section>

      <div className="s-mandala left" aria-hidden="true" />

      <section className={`s-order ${qr ? '' : 'no-try'}`} id="order">
        <div className="s-order-copy">
          <p className="s-eyebrow">{t('l.orderKicker')}</p>
          <h2>{t('l.orderTitle')}</h2>
          <p>{t('l.orderSub')}</p>
          {/* Three steps on a dashed timeline */}
          <ol className="s-steps">
            {STEPS.map(([n, icon]) => (
              <li key={n}>
                <i><Icon name={icon} size={21} /></i>
                <div><small className="s-step-no">{t('l.step', { n })}</small><b>{t(`l.s${n}t`)}</b><span>{t(`l.s${n}`)}</span></div>
              </li>
            ))}
          </ol>
        </div>
        {qr && (
          <div className="s-try">
            <span className="s-try-tag"><i aria-hidden="true" />{t('l.tableTag', { t: site.tryTable.label })}</span>
            {/* Scanner-style corners around the code */}
            <div className="s-try-qr"><img src={qr} alt={t('l.scanAlt')} /></div>
            <b>{t('l.tryTitle')}</b>
            <small>{t('l.trySub', { t: site.tryTable.label })}</small>
            <Link to={tryPath} className="btn btn-cocoa btn-sm">{t('l.tryOpen')}<Icon name="arrow" size={16} /></Link>
            <code title={tryUrl}>{tryUrl}</code>
          </div>
        )}
      </section>

      <section className="s-perks">
        {PERKS.map(([icon, k]) => (
          <div key={k} className="s-perk">
            <span><Icon name={icon} size={22} /></span>
            <div><b>{t(`${k}t`)}</b><small>{t(k)}</small></div>
          </div>
        ))}
      </section>

      {/* Guest reviews. Sample reviews only show in demo mode (see lib/reviews.js). */}
      {(!REVIEWS_ARE_SAMPLES || site?.tryTable) && (
        <section className="s-reviews" aria-labelledby="reviews-title">
          <div className="s-reviews-head">
            <p className="s-eyebrow"><Icon name="chef" size={18} />{t('l.revKicker')}</p>
            <h2 id="reviews-title">{t('l.revTitleA')} <em>{t('l.revTitleB')}</em></h2>
            <p>{t('l.revSub')}</p>
          </div>
          <div className="s-reviews-grid">
            {REVIEWS.map((rv) => (
              <figure key={rv.id} className="s-review">
                <div className="s-stars" role="img" aria-label={t('l.fiveStars')}>
                  {Array.from({ length: 5 }, (_, i) => <Icon key={i} name="star" size={17} />)}
                </div>
                <blockquote>“{rv.text}”</blockquote>
                <figcaption>
                  <img src={rv.image} alt="" width="48" height="48" loading="lazy" />
                  <span><b>{rv.name}</b><small>{rv.role}</small></span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* FAQ accordion: one answer open at a time */}
      <section className="s-faq" id="faq" aria-labelledby="faq-title">
        <div className="s-faq-head">
          <p className="s-eyebrow">{t('l.faqKicker')}</p>
          <h2 id="faq-title">{t('l.faqTitle')}</h2>
          <p>{t('l.faqSub')}</p>
        </div>
        <div className="s-faq-list">
          {[1, 2, 3].map((n) => {
            const open = faqOpen === n;
            return (
              <div key={n} className={`s-faq-item ${open ? 'open' : ''}`}>
                <h3>
                  <button
                    type="button" id={`faq-q${n}`} aria-expanded={open} aria-controls={`faq-a${n}`}
                    onClick={() => setFaqOpen(open ? null : n)}
                  >
                    <span>{t(`l.faq${n}q`)}</span>
                    <Icon name={open ? 'minus' : 'plus'} size={22} />
                  </button>
                </h3>
                <div className="s-faq-a" id={`faq-a${n}`} role="region" aria-labelledby={`faq-q${n}`} inert={!open}>
                  <div><p>{t(`l.faq${n}a`)}</p></div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

    </SiteShell>
  );
}
