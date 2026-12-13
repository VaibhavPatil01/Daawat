import { useEffect, useState } from 'react';

export const rupee = (n) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(+n) ? 0 : 2 })}`;

export const minutesSince = (date, now = Date.now()) => Math.max(0, Math.floor((now - new Date(date)) / 60_000));

export function ago(t, date, now = Date.now()) {
  const m = minutesSince(date, now);
  if (m < 1) return t('time.justNow');
  if (m < 60) return t('time.minAgo', { n: m });
  return t('time.hAgo', { h: Math.floor(m / 60), m: m % 60 });
}

export const clock = (date) =>
  new Date(date).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

export const itemCount = (lines) => lines.reduce((s, l) => s + l.qty, 0);

/** Re-renders every `ms` so timers on screen keep ticking. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

// A bill's name on screens and KOTs: the first bill on a table is just the table ("3"),
// more bills on the same table get their letter ("3-B"). Same rule as the server's billLabel.
// Reasons that mean the guest cancelled (not the kitchen refusing). The first must match
// POST /public/orders/:id/cancel on the server; staff send the second when the guest asks them.
export const CANCEL_BY_GUEST = 'Cancelled by customer';
export const CANCEL_ASKED = 'Customer cancelled';
export const guestCancelled = (o) => o.status === 'rejected' && [CANCEL_BY_GUEST, CANCEL_ASKED].includes(o.rejectReason);

export const billName = (label, letter) => (letter && letter !== 'A' ? `${label}-${letter}` : label);
