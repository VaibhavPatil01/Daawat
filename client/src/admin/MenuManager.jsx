import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../lib/api';
import { useSocket } from '../lib/socket';
import { useT } from '../lib/i18n';
import { rupee } from '../lib/format';
import { DietMark, Icon, Sheet, Spice, Spinner, Switch, toast } from '../components/ui';

const TAGS = ['bestseller', 'chef', 'new', 'jain'];
const DIETS = ['veg', 'nonveg', 'egg'];

export default function MenuManager() {
  const { isOwner } = useOutletContext();
  const { t, local, other } = useT();
  const [menu, setMenu] = useState(null);
  const [catId, setCatId] = useState('all');
  const [query, setQuery] = useState('');
  const [stock, setStock] = useState('all'); // all | in | out
  const [editItem, setEditItem] = useState(null);
  const [editCat, setEditCat] = useState(null);

  const load = useCallback(() => api('/menu').then(setMenu).catch((e) => toast(e.message, 'error')), []);
  useEffect(() => { load(); }, [load]);
  useSocket(null, {
    'item:availability': ({ _id, isAvailable }) =>
      setMenu((m) => m && { ...m, items: m.items.map((i) => (i._id === _id ? { ...i, isAvailable } : i)) }),
  });

  const items = useMemo(() => {
    if (!menu) return [];
    const q = query.trim().toLowerCase();
    const catOrder = new Map(menu.categories.map((c, i) => [c._id, i]));
    return menu.items
      .filter((i) => (catId === 'all' || i.category === catId) && (stock === 'all' || (stock === 'out') !== i.isAvailable)
        && (!q || i.name.toLowerCase().includes(q) || i.nameLocal?.includes(query.trim())))
      .sort((a, b) => catOrder.get(a.category) - catOrder.get(b.category) || a.sort - b.sort);
  }, [menu, catId, query, stock]);

  async function toggle(item, isAvailable) {
    setMenu((m) => ({ ...m, items: m.items.map((i) => (i._id === item._id ? { ...i, isAvailable } : i)) }));
    try {
      await api(`/items/${item._id}/availability`, { method: 'PATCH', body: { isAvailable } });
      toast(t(isAvailable ? 'mm.back' : 'mm.markedSold', { name: local(item) }));
    } catch (e) {
      toast(e.message, 'error');
      load();
    }
  }

  if (!menu) return <Spinner page />;
  const soldOut = menu.items.filter((i) => !i.isAvailable).length;
  // filtered dishes, grouped by category in menu order
  const groups = menu.categories.map((c) => [c, items.filter((i) => i.category === c._id)]).filter(([, list]) => list.length);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">{t('nav.menu')}</h2>
          <p className="muted">{t('mm.sub')}</p>
        </div>
        {isOwner && (
          <div className="head-actions">
            <button className="btn btn-sm btn-ghost-dark" onClick={() => setEditCat({})}><Icon name="plus" size={16} />{t('mm.category')}</button>
            <button className="btn btn-sm" onClick={() => setEditItem({ category: catId !== 'all' ? catId : menu.categories[0]?._id })} disabled={!menu.categories.length}>
              <Icon name="plus" size={16} />{t('mm.addDish')}
            </button>
          </div>
        )}
      </div>

      <div className="menu-admin">
        <aside className="cat-list">
          <button className={`cat-btn ${catId === 'all' ? 'on' : ''}`} onClick={() => setCatId('all')}>
            <span>{t('mm.allDishes')}</span><b>{menu.items.length}</b>
          </button>
          {menu.categories.map((c) => (
            <div key={c._id} className={`cat-btn ${catId === c._id ? 'on' : ''}`} onClick={() => setCatId(c._id)} role="button" tabIndex={0}>
              <span>{local(c)}{other(c) && <small>{other(c)}</small>}</span>
              <b>{menu.items.filter((i) => i.category === c._id).length}</b>
              {isOwner && <button className="cat-edit" onClick={(e) => { e.stopPropagation(); setEditCat(c); }} aria-label={t('mm.edit', { name: local(c) })}><Icon name="edit" size={14} /></button>}
            </div>
          ))}
        </aside>

        <section className="items-panel">
          <div className="items-tools">
            <label className="search-dark">
              <Icon name="search" size={17} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('c.search')} aria-label={t('c.search')} />
            </label>
            {/* stock filter with live counts (replaces the old "sold out only" checkbox) */}
            <div className="seg">
              {[['all', 'mm.fAll', menu.items.length], ['in', 'mm.inStock', menu.items.length - soldOut], ['out', 'common.soldOut', soldOut]].map(([k, l, n]) => (
                <button key={k} className={stock === k ? 'on' : ''} onClick={() => setStock(k)}>{t(l)}<small>{n}</small></button>
              ))}
            </div>
          </div>
          {items.length === 0 && <div className="mm-empty"><i><Icon name="search" size={22} /></i><p>{t('mm.empty')}</p></div>}
          {/* grouped under category headings */}
          {groups.map(([cat, list]) => (
            <section key={cat._id} className="mm-group">
              {catId === 'all' && (
                <h3 className="mm-group-head">
                  <span>{local(cat)}{other(cat) && <small>{other(cat)}</small>}</span>
                  <b>{list.length}</b>
                  {isOwner && <button className="link-btn" onClick={() => setEditItem({ category: cat._id })}><Icon name="plus" size={14} />{t('mm.addDish')}</button>}
                </h3>
              )}
              <ul className="item-rows">
                {list.map((i) => (
                  <li key={i._id} className={`item-row ${i.isAvailable ? '' : 'off'} ${isOwner ? 'can-edit' : ''}`} onClick={() => isOwner && setEditItem(i)}>
                    <Thumb item={i} />
                    <div className="item-row-name">
                      <b><DietMark diet={i.diet} size={12} />{local(i)}</b>
                      <span className="item-row-sub">
                        {other(i) && <span>{other(i)}</span>}
                        {i.tags.map((tag) => <em key={tag} className={`mtag mtag-${tag}`}>{t(`tag.${tag}`)}</em>)}
                      </span>
                    </div>
                    <Spice level={i.spiceLevel} />
                    <b className="item-row-price">{rupee(i.price)}</b>
                    {/* the switch and edit button do their own thing, not open the row */}
                    <label className="avail" onClick={(e) => e.stopPropagation()}>
                      <span>{t(i.isAvailable ? 'mm.inStock' : 'common.soldOut')}</span>
                      <Switch checked={i.isAvailable} onChange={(v) => toggle(i, v)} label={t('mm.availableLabel', { name: local(i) })} />
                    </label>
                    {isOwner && <button className="icon-chip" onClick={(e) => { e.stopPropagation(); setEditItem(i); }} aria-label={t('mm.edit', { name: local(i) })}><Icon name="edit" size={16} /></button>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      </div>

      {editItem && <ItemForm item={editItem} categories={menu.categories} onClose={() => setEditItem(null)} onSaved={() => { setEditItem(null); load(); }} />}
      {editCat && <CategoryForm cat={editCat} onClose={() => setEditCat(null)} onSaved={() => { setEditCat(null); load(); }} />}
    </div>
  );
}

// Dish photo, or (no photo yet) its first letter on a soft tile tinted veg green / non-veg red / egg yellow.
function Thumb({ item, size }) {
  const { local } = useT();
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [item.imageUrl]);
  return (
    <span className={`thumb thumb-${item.diet}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      {item.imageUrl && !broken ? <img src={item.imageUrl} alt="" loading="lazy" onError={() => setBroken(true)} /> : (local(item) || '?').trim()[0]}
    </span>
  );
}

function FormHead({ title, onClose }) {
  const { t } = useT();
  return (
    <div className="drawer-head">
      <h2 className="drawer-title">{title}</h2>
      <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}><Icon name="x" /></button>
    </div>
  );
}

function ItemForm({ item, categories, onClose, onSaved }) {
  const { t, local } = useT();
  const isNew = !item._id;
  const [f, setF] = useState({
    name: '', nameLocal: '', description: '', price: '', diet: 'veg', tags: [], spiceLevel: 0, imageUrl: '', isAvailable: true, ...item,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, price: Number(f.price) };
      for (const k of ['_id', 'restaurant', 'createdAt', 'updatedAt', '__v']) delete body[k];
      await api(isNew ? '/items' : `/items/${item._id}`, { method: isNew ? 'POST' : 'PATCH', body });
      toast(isNew ? t('mm.added', { name: f.name }) : t('common.saved'));
      onSaved();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(t('mm.deleteConfirm', { name: item.name }))) return;
    try { await api(`/items/${item._id}`, { method: 'DELETE' }); toast(t('mm.dishDeleted')); onSaved(); } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <Sheet open onClose={onClose} label={t(isNew ? 'mm.newDish' : 'mm.editDish')} className="drawer">
      <form onSubmit={save}>
        <FormHead title={t(isNew ? 'mm.newDish' : 'mm.editDish')} onClose={onClose} />
        <div className="form-grid">
          <label className="field span-2">{t('mm.dishName')}<input className="input" required maxLength={80} value={f.name} onChange={set('name')} placeholder={t('mm.dishNamePh')} /></label>
          <label className="field">{t('mm.localName')}<input className="input" maxLength={80} value={f.nameLocal || ''} onChange={set('nameLocal')} placeholder="पनीर बटर मसाला" /></label>
          <label className="field">{t('mm.price')}<input className="input" required type="number" min={0} step="1" value={f.price} onChange={set('price')} /></label>
          <label className="field span-2">{t('mm.category')}
            <select className="input" value={f.category} onChange={set('category')}>
              {categories.map((c) => <option key={c._id} value={c._id}>{local(c)}</option>)}
            </select>
          </label>
          <div className="field span-2">{t('mm.type')}
            <div className="seg seg-wide">
              {DIETS.map((k) => (
                <button type="button" key={k} className={f.diet === k ? 'on' : ''} onClick={() => setF({ ...f, diet: k })}><DietMark diet={k} size={13} />{t(`diet.${k}`)}</button>
              ))}
            </div>
          </div>
          <label className="field span-2">{t('mm.desc')}<textarea className="input" rows={2} maxLength={240} value={f.description || ''} onChange={set('description')} placeholder={t('mm.descPh')} /></label>
          <div className="field span-2">{t('mm.badges')}
            <div className="tag-picks">
              {TAGS.map((k) => (
                <button type="button" key={k} className={f.tags.includes(k) ? 'on' : ''}
                  onClick={() => setF({ ...f, tags: f.tags.includes(k) ? f.tags.filter((x) => x !== k) : [...f.tags, k] })}>
                  {f.tags.includes(k) && <Icon name="check" size={14} />}{t(`tag.${k}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="field span-2">{t('mm.spice')}
            <div className="seg seg-wide">
              {[0, 1, 2, 3].map((i) => (
                <button type="button" key={i} className={f.spiceLevel === i ? 'on' : ''} onClick={() => setF({ ...f, spiceLevel: i })}>{t(`spice.${i}`)}</button>
              ))}
            </div>
          </div>
          <label className="field span-2">{t('mm.photo')}
            <span className="photo-row">
              <Thumb item={{ ...f, name: f.name || '?' }} size={48} />
              <input className="input" type="url" value={f.imageUrl || ''} onChange={set('imageUrl')} placeholder="https://…" />
            </span>
          </label>
          <label className="field-row span-2"><span>{t('mm.availableNow')}</span><Switch checked={f.isAvailable} onChange={(v) => setF({ ...f, isAvailable: v })} label={t('mm.availableNow')} /></label>
        </div>
        <div className="drawer-actions">
          {!isNew && <button type="button" className="btn btn-ghost-dark" onClick={remove}><Icon name="trash" size={18} />{t('common.delete')}</button>}
          <button className="btn" disabled={busy}>{t(isNew ? 'mm.addToMenu' : 'common.saveChanges')}</button>
        </div>
      </form>
    </Sheet>
  );
}

function CategoryForm({ cat, onClose, onSaved }) {
  const { t } = useT();
  const isNew = !cat._id;
  const [f, setF] = useState({ name: cat.name || '', nameLocal: cat.nameLocal || '', sort: cat.sort ?? '' });
  async function save(e) {
    e.preventDefault();
    try {
      const body = { name: f.name, nameLocal: f.nameLocal, ...(f.sort !== '' ? { sort: Number(f.sort) } : {}) };
      await api(isNew ? '/categories' : `/categories/${cat._id}`, { method: isNew ? 'POST' : 'PATCH', body });
      toast(t('mm.catSaved'));
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  }
  async function remove() {
    if (!confirm(t('mm.catDeleteConfirm', { name: cat.name }))) return;
    try { await api(`/categories/${cat._id}`, { method: 'DELETE' }); toast(t('mm.catDeleted')); onSaved(); } catch (e) { toast(e.message, 'error'); }
  }
  return (
    <Sheet open onClose={onClose} label={t(isNew ? 'mm.newCat' : 'mm.editCat')} className="drawer drawer-sm">
      <form onSubmit={save}>
        <FormHead title={t(isNew ? 'mm.newCat' : 'mm.editCat')} onClose={onClose} />
        <div className="form-grid">
          <label className="field span-2">{t('common.name')}<input className="input" required maxLength={50} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('mm.catNamePh')} /></label>
          <label className="field">{t('mm.catLocal')}<input className="input" maxLength={50} value={f.nameLocal} onChange={(e) => setF({ ...f, nameLocal: e.target.value })} placeholder="स्टार्टर्स" /></label>
          <label className="field">{t('mm.position')}<input className="input" type="number" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} placeholder={t('mm.positionPh')} /></label>
        </div>
        <div className="drawer-actions">
          {!isNew && <button type="button" className="btn btn-ghost-dark" onClick={remove}><Icon name="trash" size={18} />{t('common.delete')}</button>}
          <button className="btn">{t('common.save')}</button>
        </div>
      </form>
    </Sheet>
  );
}
