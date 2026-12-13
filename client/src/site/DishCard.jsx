import { Link } from 'react-router-dom';
import { useT } from '../lib/i18n';
import { rupee } from '../lib/format';
import { DietMark, Icon, Spice } from '../components/ui';

// One dish on the website (read-only; ordering happens from the table QR).
// With `to`, the whole card is a link (home page favourites → the dish's section on the menu page),
// and an arrow takes the place of the spice level.
export default function DishCard({ item: i, to }) {
  const { t, local, other } = useT();
  const Tag = to ? Link : 'article';
  return (
    <Tag {...(to ? { to } : {})} className={`s-dish ${i.isAvailable ? '' : 'off'} ${to ? 's-dish-link' : ''}`}>
      {i.imageUrl && <img src={i.imageUrl} alt="" loading="lazy" />}
      <div className="s-dish-top">
        <DietMark diet={i.diet} size={14} />
        {i.tags?.slice(0, 2).map((tag) => <span key={tag} className={`s-tag s-tag-${tag}`}>{t(`tag.${tag}`)}</span>)}
        {!i.isAvailable && <span className="s-tag">{t('common.soldOut')}</span>}
      </div>
      <h3 title={local(i)}>{local(i)}</h3>
      {other(i) && <p className="s-dish-alt">{other(i)}</p>}
      {i.description && <p className="s-dish-desc">{i.description}</p>}
      <div className="s-dish-foot">
        <b>{rupee(i.price)}</b>
        {to
          ? <span className="s-dish-go" aria-hidden="true"><Icon name="arrow" size={17} /></span>
          : i.spiceLevel > 0 && <Spice level={i.spiceLevel} />}
      </div>
    </Tag>
  );
}
