import crypto from 'node:crypto';
import os from 'node:os';
import { config } from './config.js';
import { Counter } from './models.js';

export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export const round2 = (n) => Math.round(n * 100) / 100;

// Restaurant ka "din" local time me badalta hai, UTC me nahi.
const offsetMs = () => config.tzOffsetMinutes * 60_000;
export const toLocal = (date) => new Date(new Date(date).getTime() + offsetMs());
export const dayKey = (date = new Date()) => toLocal(date).toISOString().slice(0, 10);
export const localHour = (date) => toLocal(date).getUTCHours();
// '2026-12-13' (a local calendar date) -> the instant that local day starts.
export const startOfLocalKey = (key) => new Date(Date.parse(`${key}T00:00:00Z`) - offsetMs());
export function startOfLocalDay(daysAgo = 0) {
  const local = toLocal(Date.now());
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offsetMs() - daysAgo * 86_400_000);
}

export async function nextOrderNo(restaurantId) {
  const counter = await Counter.findOneAndUpdate(
    { _id: `order:${restaurantId}:${dayKey()}` },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  );
  return counter.seq;
}

// No 0/o/1/l/i so a code read aloud over the phone is not misheard.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export function randomCode(length = 8) {
  return Array.from(crypto.randomBytes(length), (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function slugify(text) {
  return String(text).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

export function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj?.[k] !== undefined) out[k] = obj[k];
  return out;
}

export function computeBill(orders, restaurant, discount = 0) {
  const lines = new Map();
  for (const order of orders) {
    if (order.status === 'rejected') continue;
    for (const it of order.items) {
      const key = `${it.item}|${it.price}`;
      const line = lines.get(key) || { name: it.name, nameLocal: it.nameLocal, price: it.price, diet: it.diet, qty: 0 };
      line.qty += it.qty;
      lines.set(key, line);
    }
  }
  const items = [...lines.values()].map((l) => ({ ...l, amount: l.price * l.qty }));
  const subtotal = items.reduce((s, l) => s + l.amount, 0);
  const disc = Math.min(Math.max(0, Number(discount) || 0), subtotal);
  const taxable = subtotal - disc;
  const serviceCharge = round2((taxable * (restaurant.serviceChargePercent || 0)) / 100);
  const tax = round2(((taxable + serviceCharge) * (restaurant.taxPercent || 0)) / 100);
  const raw = taxable + serviceCharge + tax;
  const total = Math.round(raw);
  return { items, subtotal, discount: disc, serviceCharge, tax, roundOff: round2(total - raw), total };
}

export function rateLimit({ windowMs, max, key = (req) => req.ip, message }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const k = key(req);
    let h = hits.get(k);
    if (!h || h.reset < now) hits.set(k, (h = { count: 0, reset: now + windowMs }));
    if (++h.count > max) return res.status(429).json({ error: message || 'Too many requests. Thoda ruk ke try karo.' });
    next();
  };
}

export function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

// How a bill is named on screens and KOTs: the first bill on a table is just the table ("3"),
// the next ones get their letter ("3-B").
export const billLabel = (label, letter) => (letter && letter !== 'A' ? `${label}-${letter}` : label);
