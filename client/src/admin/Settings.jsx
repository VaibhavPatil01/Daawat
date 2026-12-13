import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { computeBill } from '../lib/bill';
import { rupee } from '../lib/format';
import { Icon, Switch, toast } from '../components/ui';

// Name, logo and colours are set up by us for each client (white-label) and are not on this page.
// The super owner keeps the contact details current; owners change billing, ordering and the team.
export default function Settings() {
  const { restaurant, setRestaurant } = useOutletContext();
  const { t } = useT();

  async function patch(body, done) {
    try {
      setRestaurant(await api('/restaurant', { method: 'PATCH', body }));
      toast(done || t('st.savedToast'));
      return true;
    } catch (e) { toast(e.message, 'error'); return false; }
  }

  return (
    <div className="page settings">
      <div className="page-head">
        <div>
          <h2 className="page-title">{t('nav.settings')}</h2>
          <p className="muted">{t('st.sub')}</p>
        </div>
      </div>

      <div className="settings-grid">
        <DetailsCard restaurant={restaurant} patch={patch} />
        <BillingCard restaurant={restaurant} patch={patch} />
        <div className="settings-stack">
          <OrderingCard restaurant={restaurant} patch={patch} />
          <AccountCard />
        </div>
        <TeamCard />
      </div>
    </div>
  );
}

/* ---------- Restaurant details (super owner edits; shown on the website, menu and bills) ---------- */

const CONTACT = ['address', 'phone', 'gstin'];

function DetailsCard({ restaurant, patch }) {
  const { user } = useSession();
  const { t } = useT();
  const canEdit = user.role === 'superowner';
  const pickContact = (r) => Object.fromEntries(CONTACT.map((k) => [k, r[k] || '']));
  const [f, setF] = useState(() => pickContact(restaurant));
  const [busy, setBusy] = useState(false);
  useEffect(() => setF(pickContact(restaurant)), [restaurant]);

  const dirty = CONTACT.some((k) => f[k].trim() !== (restaurant[k] || ''));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    await patch(f, t('st.detailsSaved'));
    setBusy(false);
  }

  return (
    <form className="card span-all" onSubmit={save}>
      <div className="card-head">
        <h3>{t('st.details')}</h3>
        <span className="muted small">{t('st.detailsWhere')}</span>
      </div>
      <div className="details-grid">
        <label className="field details-address">{t('st.address')}
          <input className="input" value={f.address} onChange={set('address')} readOnly={!canEdit} maxLength={200} placeholder={t('st.addressPh')} />
        </label>
        <label className="field">{t('st.phone')}
          <input className="input" type="tel" value={f.phone} onChange={set('phone')} readOnly={!canEdit} maxLength={20} placeholder="+91 98xxx xxxxx" />
        </label>
        <label className="field">GSTIN
          <input className="input" value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} readOnly={!canEdit} maxLength={15} placeholder="27ABCDE1234F1Z5" />
        </label>
      </div>
      {canEdit ? (
        <div className="card-foot">
          <button className="btn btn-sm" disabled={!dirty || busy}>{busy ? t('common.saving') : dirty ? t('common.saveChanges') : t('common.saved')}</button>
        </div>
      ) : <p className="details-lock"><Icon name="lock" size={14} />{t('st.detailsLocked')}</p>}
    </form>
  );
}

/* ---------- Billing ---------- */

const SAMPLE = 1000;

function BillingCard({ restaurant, patch }) {
  const { t } = useT();
  const [f, setF] = useState({ taxPercent: restaurant.taxPercent, serviceChargePercent: restaurant.serviceChargePercent });
  const [busy, setBusy] = useState(false);
  useEffect(() => setF({ taxPercent: restaurant.taxPercent, serviceChargePercent: restaurant.serviceChargePercent }), [restaurant]);

  const num = (v) => Math.max(0, Number(v) || 0);
  const dirty = num(f.taxPercent) !== restaurant.taxPercent || num(f.serviceChargePercent) !== restaurant.serviceChargePercent;
  const bill = computeBill([{ items: [{ item: 'x', price: SAMPLE, qty: 1 }] }], { taxPercent: num(f.taxPercent), serviceChargePercent: num(f.serviceChargePercent) });

  async function save() {
    setBusy(true);
    await patch({ taxPercent: num(f.taxPercent), serviceChargePercent: num(f.serviceChargePercent) });
    setBusy(false);
  }

  return (
    <section className="card">
      <div className="card-head"><h3>{t('st.billing')}</h3></div>
      <div className="form-grid">
        <label className="field">{t('st.gst')}
          <span className="input-suffix"><input className="input" type="number" min={0} max={28} step="0.5" value={f.taxPercent} onChange={(e) => setF({ ...f, taxPercent: e.target.value })} /><i>%</i></span>
        </label>
        <label className="field">{t('st.service')}
          <span className="input-suffix"><input className="input" type="number" min={0} max={20} step="0.5" value={f.serviceChargePercent} onChange={(e) => setF({ ...f, serviceChargePercent: e.target.value })} /><i>%</i></span>
        </label>
      </div>
      <p className="muted small">{t('st.gstNote')}</p>

      <div className="sample-bill">
        <p className="sample-title">{t('st.sample', { amt: rupee(SAMPLE) })}</p>
        <div><span>{t('st.food')}</span><span>{rupee(bill.subtotal)}</span></div>
        {bill.serviceCharge > 0 && <div><span>{t('st.serviceLine', { n: num(f.serviceChargePercent) })}</span><span>{rupee(bill.serviceCharge)}</span></div>}
        <div><span>{t('st.gstLine', { n: num(f.taxPercent) })}</span><span>{rupee(bill.tax)}</span></div>
        {bill.roundOff !== 0 && <div><span>{t('st.roundOff')}</span><span>{rupee(bill.roundOff)}</span></div>}
        <div className="sample-total"><span>{t('st.customerPays')}</span><span>{rupee(bill.total)}</span></div>
      </div>

      <div className="card-foot">
        <button className="btn btn-sm" onClick={save} disabled={!dirty || busy}>{busy ? t('common.saving') : dirty ? t('common.saveChanges') : t('common.saved')}</button>
      </div>
    </section>
  );
}

/* ---------- Ordering ---------- */

function OrderingCard({ restaurant, patch }) {
  const { t } = useT();
  return (
    <section className="card">
      <div className="card-head"><h3>{t('st.ordering')}</h3></div>
      <label className="field-row">
        <span><b>{t('st.autoAccept')}</b><small>{t('st.autoAcceptSub')}</small></span>
        <Switch checked={!!restaurant.autoAccept} onChange={(v) => patch({ autoAccept: v }, t(v ? 'st.autoOn' : 'st.autoOff'))} label={t('st.autoAccept')} tone="haldi" />
      </label>
    </section>
  );
}

/* ---------- My account ---------- */

function AccountCard() {
  const { user } = useSession();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);

  async function change(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/auth/me/password', { method: 'PATCH', body: f });
      toast(t('st.pwChanged'));
      setF({ current: '', next: '' });
      setOpen(false);
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <section className="card">
      <div className="card-head"><h3>{t('st.account')}</h3></div>
      <div className="me-row">
        <span className={`avatar role-${user.role}`}>{user.name[0]}</span>
        <div><b>{user.name}</b><small>{user.email}</small></div>
        <RolePill role={user.role} />
      </div>
      {!open ? (
        <button className="btn btn-sm btn-ghost-dark me-pw" onClick={() => setOpen(true)}><Icon name="lock" size={15} />{t('st.changePw')}</button>
      ) : (
        <form className="pw-form" onSubmit={change}>
          <input className="input" type="password" required autoComplete="current-password" placeholder={t('st.currentPw')} value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
          <input className="input" type="password" required minLength={6} autoComplete="new-password" placeholder={t('st.newPw')} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
          <div className="pw-actions">
            <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => { setOpen(false); setF({ current: '', next: '' }); }}>{t('common.cancel')}</button>
            <button className="btn btn-sm" disabled={busy}>{busy ? t('common.saving') : t('st.updatePw')}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/* ---------- Team ---------- */

const ROLES = ['superowner', 'owner', 'staff'];
// Mirrors the server: the super owner manages owners and staff; an owner manages staff only.
const canManage = (me, role) => role === 'staff' || (role === 'owner' && me === 'superowner');

function RolePill({ role }) {
  const { t } = useT();
  return <span className={`role-pill role-${role}`}>{role === 'superowner' && <Icon name="star" size={11} />}{t(`common.${role}`)}</span>;
}

function TeamCard() {
  const { user } = useSession();
  const { t } = useT();
  const [team, setTeam] = useState([]);
  const [adding, setAdding] = useState(false);
  const blank = { name: '', email: '', password: '', role: 'staff' };
  const [f, setF] = useState(blank);
  const load = () => api('/staff').then(setTeam).catch(() => {});
  useEffect(() => { load(); }, []);

  const addable = ROLES.filter((r) => canManage(user.role, r));
  // Super owners first, then owners, then staff; by name within each.
  const sorted = [...team].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));

  async function add(e) {
    e.preventDefault();
    try {
      await api('/staff', { method: 'POST', body: f });
      toast(t('st.staffAdded', { name: f.name, email: f.email }));
      setF(blank);
      setAdding(false);
      load();
    } catch (err) { toast(err.message, 'error'); }
  }
  async function remove(s) {
    if (!confirm(t('st.removeConfirm', { name: s.name }))) return;
    try { await api(`/staff/${s._id}`, { method: 'DELETE' }); load(); } catch (e) { toast(e.message, 'error'); }
  }

  return (
    <section className="card span-all">
      <div className="card-head">
        <h3>{t('st.team')} <span className="count">{team.length}</span></h3>
        {!adding && <button className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{t('st.addMember')}</button>}
      </div>

      {adding && (
        <form className="member-add" onSubmit={add}>
          {addable.length > 1 && (
            <div className="seg seg-sm member-role">
              {addable.map((r) => <button type="button" key={r} className={f.role === r ? 'on' : ''} onClick={() => setF({ ...f, role: r })}>{t(`common.${r}`)}</button>)}
            </div>
          )}
          <div className="member-fields">
            <input className="input" required autoFocus placeholder={t('common.name')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className="input" required type="email" placeholder={t('common.email')} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            <input className="input" required minLength={6} type="text" autoComplete="off" placeholder={t('st.tempPw')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </div>
          <div className="pw-actions">
            <button type="button" className="btn btn-sm btn-ghost-dark" onClick={() => { setAdding(false); setF(blank); }}>{t('common.cancel')}</button>
            <button className="btn btn-sm"><Icon name="plus" size={16} />{t('st.addAs', { role: t(`common.${f.role}`) })}</button>
          </div>
        </form>
      )}

      <ul className="team-list">
        {sorted.map((s) => (
          <li key={s._id}>
            <span className={`avatar role-${s.role}`}>{s.name[0]}</span>
            <div><b>{s.name}{s._id === user._id && <em> {t('st.you')}</em>}</b><small>{s.email}</small></div>
            <RolePill role={s.role} />
            {s._id !== user._id && canManage(user.role, s.role)
              ? <button className="icon-chip" onClick={() => remove(s)} title={t('st.remove', { name: s.name })} aria-label={t('st.remove', { name: s.name })}><Icon name="trash" size={16} /></button>
              : <span className="team-gap" />}
          </li>
        ))}
      </ul>
    </section>
  );
}
