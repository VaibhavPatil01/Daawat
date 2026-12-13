// Same maths as server/src/utils.js computeBill, so the staff sees the discount
// effect instantly. The server recomputes on close; its number is the one saved.
const round2 = (n) => Math.round(n * 100) / 100;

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

/**
 * Where QR codes point: always the address this site is open on, so the same build works on the
 * live site (e.g. Vercel) and in testing with nothing to set. On localhost it uses the laptop's
 * Wi-Fi IP instead, so a phone on the same Wi-Fi can open the scanned link.
 * (An address saved earlier in the database is ignored on purpose: it would go stale between
 * testing and the live site.)
 */
export function defaultBaseUrl(_restaurant, lan = []) {
  const { hostname, port, protocol, origin } = window.location;
  if (['localhost', '127.0.0.1'].includes(hostname) && lan.length) {
    const ip = lan.find((a) => a.startsWith('192.168.')) || lan.find((a) => a.startsWith('10.')) || lan[0];
    return `${protocol}//${ip}${port ? `:${port}` : ''}`;
  }
  return origin;
}

export const menuUrl = (base, slug, code) => `${base}/m/${slug}/${code}`;
