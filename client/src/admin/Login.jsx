import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { Icon, toast } from '../components/ui';
// import LangSwitch from '../components/LangSwitch';  // language switch hidden for now
import '../styles/admin.css';

export default function Login() {
  const { user, login } = useSession();
  const { t } = useT();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [caps, setCaps] = useState(false); // Caps Lock on while typing the password: the usual cause of "wrong password"

  if (user) return <Navigate to="/admin" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      login(await api('/auth/login', { method: 'POST', body: form }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Quick-fill buttons only while developing; the real site shows a plain login form.
  const fillDemo = (email) => setForm({ ...form, email, password: 'demo1234' });

  return (
    <div className="login">
      {/* <div className="login-lang"><LangSwitch tone="light" /></div> */}
      <Link to="/" className="login-back"><Icon name="left" size={16} />{t('lg.back')}</Link>
      <main className="login-box">
        <Link to="/" className="login-logo logo-mark" aria-label={t('lg.back')} />
        <h1>{t('lg.title')}</h1>
        <p>{t('lg.secure')}</p>

        <form className="login-form" onSubmit={submit}>
          <label className="field">{t('lg.email')}
            <input className="input" type="email" required autoFocus autoComplete="email" placeholder="admin@daawat.in" value={form.email} onChange={set('email')} />
          </label>
          <label className="field">{t('common.password')}
            <span className="pw">
              <input
                className="input" type={showPw ? 'text' : 'password'} required minLength={6} autoComplete="current-password"
                placeholder="••••••••" value={form.password} onChange={set('password')}
                onKeyUp={(e) => setCaps(e.getModifierState?.('CapsLock'))} onBlur={() => setCaps(false)}
              />
              <button type="button" onClick={() => setShowPw((s) => !s)} aria-label={t(showPw ? 'lg.hide' : 'lg.show')} aria-pressed={showPw}>
                <Icon name={showPw ? 'eyeOff' : 'eye'} size={19} />
              </button>
            </span>
            {caps && <small className="caps-note"><Icon name="up" size={13} />{t('lg.caps')}</small>}
          </label>

          {/* Password reset is not built yet: the link only says so */}
          <button type="button" className="forgot" onClick={() => toast(t('l.comingSoon'), 'soon')}>{t('lg.forgot')}</button>

          {error && <p className="form-error" role="alert"><Icon name="x" size={16} />{error}</p>}
          <button className="btn btn-lg btn-block" disabled={busy}>{busy ? t('lg.wait') : t('lg.signIn')}{!busy && <Icon name="arrow" />}</button>

          {import.meta.env.DEV && (
            <div className="demo-logins">
              <span>{t('lg.tryDemo')}</span>
              <button type="button" onClick={() => fillDemo('owner@daawat.demo')}>{t('common.superowner')}</button>
              <button type="button" onClick={() => fillDemo('manager@daawat.demo')}>{t('common.owner')}</button>
              <button type="button" onClick={() => fillDemo('staff@daawat.demo')}>{t('common.staff')}</button>
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
