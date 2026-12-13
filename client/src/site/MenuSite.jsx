import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../lib/i18n';
import { Icon } from '../components/ui';
import SiteShell from './SiteShell';
import DishCard from './DishCard';
import { useSite } from './useSite';

// The full menu on the website (/menu): every category, a search box and a veg-only switch.
// This page is for browsing; guests order from the QR on their table.
export default function MenuSite() {
  const { t, local } = useT();
  const { site, failed } = useSite();
  const [q, setQ] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const r = site?.restaurant;

  useEffect(() => {
    document.title = `${t('l.navMenu')} · ${r?.name || 'Daawat'}`;
  }, [r, t]);

  // Categories in menu order, each with the dishes that pass the filters.
  const groups = useMemo(() => {
    if (!site) return [];
    const needle = q.trim().toLowerCase();
    const match = (i) => (!vegOnly || i.diet === 'veg')
      && (!needle || [i.name, i.nameLocal, i.description].some((s) => s?.toLowerCase().includes(needle)));
    return site.categories
      .map((c) => ({ c, items: site.items.filter((i) => i.category === c._id && match(i)) }))
      .filter((g) => g.items.length);
  }, [site, q, vegOnly]);

  const filtering = q.trim() || vegOnly;
  const clear = () => { setQ(''); setVegOnly(false); };
  const jump = (id) => document.getElementById(`cat-${id}`)?.scrollIntoView();

  return (
    <SiteShell site={site} ready={!!site || failed}>
      <section className="s-mp">
        <header className="s-mp-head">
          <p className="s-eyebrow">{t('l.menuKicker')}</p>
          <h1>{t('l.menuTitle')}</h1>
          <p>{t('l.menuPageSub')}</p>
        </header>

        {failed && <p className="s-empty">{t('l.noData')}</p>}
        {site && (
          <>
            {/* Search, veg switch and category chips stay under the top bar while scrolling */}
            <div className="s-mp-tools">
              <div className="s-mp-row">
                <label className="s-mp-search">
                  <Icon name="search" size={18} />
                  <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('l.searchDish')} aria-label={t('l.searchDish')} />
                </label>
                <button type="button" className={`s-mp-veg ${vegOnly ? 'on' : ''}`} aria-pressed={vegOnly} onClick={() => setVegOnly((v) => !v)}>
                  <span className="s-mp-veg-dot" aria-hidden="true" />{t('l.vegOnly')}
                </button>
              </div>
              {groups.length > 0 && (
                <nav className="s-mp-chips" aria-label={t('l.categories')}>
                  {groups.map(({ c, items }) => (
                    <button key={c._id} type="button" onClick={() => jump(c._id)}>
                      {local(c)}<small>{items.length}</small>
                    </button>
                  ))}
                </nav>
              )}
            </div>

            {groups.map(({ c, items }) => (
              <section key={c._id} id={`cat-${c._id}`} className="s-mp-group" aria-labelledby={`cat-h-${c._id}`}>
                <h2 id={`cat-h-${c._id}`}>{local(c)}<small>{t('l.dishes', { n: items.length })}</small></h2>
                <div className="s-dishes">{items.map((i) => <DishCard key={i._id} item={i} />)}</div>
              </section>
            ))}

            {!groups.length && filtering && (
              <div className="s-mp-none">
                <p>{t('l.noMatch')}</p>
                <button type="button" className="btn btn-ghost" onClick={clear}>{t('l.clearFilters')}</button>
              </div>
            )}
            {r.taxPercent > 0 && <p className="s-note">{t('c.taxNote', { tax: r.taxPercent })}</p>}
          </>
        )}
      </section>

      {/* How to order: this page is only for browsing */}
      <section className="s-mp-cta">
        <div>
          <h2>{t('l.menuCtaTitle')}</h2>
          <p>{t('l.menuCtaSub')}</p>
        </div>
        <Link to="/#order" className="btn btn-lg">{t('l.menuCtaBtn')}<Icon name="arrow" size={18} /></Link>
      </section>
    </SiteShell>
  );
}
