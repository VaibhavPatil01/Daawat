import { Router } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { requireOwner, publicUser } from './auth.js';
import { Category, MenuItem, Order, Restaurant, ServiceRequest, Session, Table, User, PAYMENT_METHODS } from './models.js';
import { computeBill, httpError, localHour, dayKey, pick, randomCode, startOfLocalDay, startOfLocalKey } from './utils.js';
import { emit } from './socket.js';
import { createOrder, freeLetter, openBill, releaseIfEmpty } from './orderService.js';
import { billLabel } from './utils.js';

const router = Router();
const rid = (req) => req.user.rid;

async function findOwn(Model, req, id = req.params.id) {
  if (!mongoose.isValidObjectId(id)) throw httpError(404, 'Not found');
  const doc = await Model.findOne({ _id: id, restaurant: rid(req) });
  if (!doc) throw httpError(404, 'Not found');
  return doc;
}

/* ------------------------------ Orders ------------------------------ */

router.get('/orders/active', async (req, res) => {
  const orders = await Order.find({ restaurant: rid(req), status: { $in: ['placed', 'preparing', 'ready'] } })
    .sort({ createdAt: 1 }).lean();
  res.json(orders);
});

router.get('/orders/recent', async (req, res) => {
  const orders = await Order.find({ restaurant: rid(req), createdAt: { $gte: startOfLocalDay(0) } })
    .sort({ createdAt: -1 }).limit(200).lean();
  res.json(orders);
});

// The board is two steps: New -> In kitchen -> Served. 'ready' is kept for older orders.
// served -> preparing is the undo for a mistaken "Served" tap (only while the bill is open).
const NEXT = {
  placed: ['preparing', 'rejected'],
  preparing: ['served', 'ready', 'rejected'],
  ready: ['served', 'preparing', 'rejected'],
  served: ['preparing'],
  rejected: [],
};

router.patch('/orders/:id/status', async (req, res) => {
  const order = await findOwn(Order, req);
  const { status, reason } = req.body || {};
  // Usually means another staff screen moved this order a moment ago.
  if (!NEXT[order.status]?.includes(status)) throw httpError(409, `Order #${order.orderNo} is already "${order.status}". Screen refreshed.`);
  if (order.status === 'served' && !(await Session.exists({ _id: order.session, status: 'open' }))) throw httpError(409, 'This bill is already closed');
  order.status = status;
  order.history.push({ status });
  if (status === 'rejected') order.rejectReason = String(reason || '').slice(0, 120);
  await order.save();
  if (order.status === 'rejected') await releaseIfEmpty(order.session);
  emit.staff(order.restaurant, 'order:updated', order);
  emit.table(order.table, 'table:changed');
  res.json(order);
});

// A waiter takes the order at the table (no phone, or the guest prefers to tell someone).
// sessionId: add to that bill. newBill: open another bill on the table. Neither: the table's only
// bill, or a new one if it has none.
router.post('/orders', async (req, res) => {
  const { tableId, sessionId, newBill, items, note, customerName } = req.body || {};
  const [restaurant, table] = await Promise.all([Restaurant.findById(rid(req)), findOwn(Table, req, tableId)]);
  let bill;
  if (sessionId) {
    const session = await findOwn(Session, req, sessionId);
    if (session.status !== 'open' || String(session.table) !== String(table._id)) throw httpError(409, 'This bill is already closed');
    bill = async () => session;
  } else {
    const open = await Session.find({ table: table._id, status: 'open' });
    if (!newBill && open.length > 1) throw httpError(400, 'This table has more than one bill. Choose which bill.');
    bill = async () => (!newBill && open[0]) || openBill({ restaurant, table });
  }
  res.status(201).json(await createOrder({ restaurant, table, bill, items, note, customerName, source: 'staff' }));
});

// Take dishes off an open bill: sent by mistake, customer changed mind, kitchen ran out.
// Owners only, because a removed dish is money off the bill.
router.post('/orders/:id/void', requireOwner, async (req, res) => {
  const order = await findOwn(Order, req);
  if (order.status === 'rejected') throw httpError(409, 'This order is already cancelled');
  if (!(await Session.exists({ _id: order.session, status: 'open' }))) throw httpError(409, 'This bill is already closed');
  const index = Number(req.body?.index);
  const line = order.items[index];
  if (!line) throw httpError(400, 'Dish not found in this order');
  const qty = Math.min(line.qty, Math.max(1, parseInt(req.body?.qty, 10) || 1));
  if (qty === line.qty) order.items.splice(index, 1); else line.qty -= qty;
  if (order.items.length === 0) {
    order.status = 'rejected';
    order.rejectReason = 'Cancelled';
    order.history.push({ status: 'rejected' });
  }
  order.subtotal = order.items.reduce((sum, l) => sum + l.price * l.qty, 0);
  await order.save();
  if (order.status === 'rejected') await releaseIfEmpty(order.session);
  emit.staff(order.restaurant, 'order:updated', order);
  emit.table(order.table, 'table:changed');
  res.json(order);
});

/* ------------------------------ Tables & bills ------------------------------ */

router.get('/tables', async (req, res) => {
  const [restaurant, tables, sessions, requests] = await Promise.all([
    Restaurant.findById(rid(req)),
    Table.find({ restaurant: rid(req) }).sort({ sort: 1, label: 1 }).lean(),
    Session.find({ restaurant: rid(req), status: 'open' }).lean(),
    ServiceRequest.find({ restaurant: rid(req), status: 'open' }).lean(),
  ]);
  const orders = await Order.find({ session: { $in: sessions.map((s) => s._id) } }).lean();
  // Every open bill of each table (usually one; several when strangers share a big table).
  res.json(tables.map((t) => ({
    ...t,
    requests: requests.filter((r) => String(r.table) === String(t._id)).map((r) => r.type),
    sessions: sessions
      .filter((s) => String(s.table) === String(t._id))
      .sort((a, b) => a.letter.localeCompare(b.letter))
      .map((s) => {
        const own = orders.filter((o) => String(o.session) === String(s._id));
        return {
          _id: s._id,
          letter: s.letter,
          name: own.find((o) => o.customerName)?.customerName || '',
          byWaiter: !s.device,
          openedAt: s.openedAt,
          billRequested: s.billRequested,
          orderCount: own.filter((o) => o.status !== 'rejected').length,
          pending: own.filter((o) => o.status === 'placed').length,
          cooking: own.filter((o) => ['preparing', 'ready'].includes(o.status)).length,
          total: computeBill(own, restaurant).total,
        };
      }),
  })));
});

router.post('/tables', requireOwner, async (req, res) => {
  const { count = 1, prefix = '', area, seats, label } = req.body || {};
  const n = Math.min(50, Math.max(1, parseInt(count, 10) || 1));
  const existing = await Table.find({ restaurant: rid(req) }, 'label sort').lean();
  const used = new Set(existing.map((t) => t.label));
  let sort = existing.reduce((m, t) => Math.max(m, t.sort), -1);
  // One table with the name the owner typed (the admin "Add table" form).
  if (label !== undefined) {
    const name = String(label).trim().slice(0, 12);
    if (!name) throw httpError(400, 'Enter a table name or number');
    if (used.has(name)) throw httpError(409, `Table ${name} already exists`);
    return res.status(201).json(await Table.insertMany([{ restaurant: rid(req), label: name, code: randomCode(), area, seats, sort: sort + 1 }]));
  }
  const docs = [];
  // Next free numbers: with T1..T6 taken, "add 2" gives T7, T8.
  for (let i = 1; docs.length < n; i++) {
    const label = `${prefix}${i}`.slice(0, 12);
    if (used.has(label)) continue;
    docs.push({ restaurant: rid(req), label, code: randomCode(), area, seats, sort: ++sort });
  }
  res.status(201).json(await Table.insertMany(docs));
});

router.patch('/tables/:id', requireOwner, async (req, res) => {
  const table = await findOwn(Table, req);
  Object.assign(table, pick(req.body, ['label', 'seats', 'area', 'sort']));
  await table.save();
  res.json(table);
});

router.post('/tables/:id/new-code', requireOwner, async (req, res) => {
  const table = await findOwn(Table, req);
  table.code = randomCode();
  await table.save();
  res.json(table);
});

router.delete('/tables/:id', requireOwner, async (req, res) => {
  const table = await findOwn(Table, req);
  if (await Session.exists({ table: table._id, status: 'open' })) throw httpError(409, 'Is table ka bill abhi open hai');
  await table.deleteOne();
  res.json({ ok: true });
});

router.get('/sessions/:id', async (req, res) => {
  const session = await findOwn(Session, req);
  const [restaurant, orders] = await Promise.all([
    Restaurant.findById(rid(req)),
    Order.find({ session: session._id }).sort({ createdAt: 1 }).lean(),
  ]);
  const discount = session.status === 'closed' ? session.payment?.discount : Number(req.query.discount) || 0;
  res.json({ session, orders, bill: computeBill(orders, restaurant, discount) });
});

// Move one bill to another table (the guest shifted). It becomes one more bill there, with the next
// free letter. Customers then order from the new table's QR (same phone, same bill).
router.post('/sessions/:id/move', async (req, res) => {
  const session = await findOwn(Session, req);
  if (session.status !== 'open') throw httpError(409, 'This bill is already closed');
  const target = await findOwn(Table, req, req.body?.tableId);
  if (String(target._id) === String(session.table)) throw httpError(400, 'Choose a different table');
  if (session.device && (await Session.exists({ table: target._id, device: session.device, status: 'open' }))) {
    throw httpError(409, 'This guest already has a bill on that table');
  }
  const from = session.table;
  for (let tries = 0; ; tries++) {
    session.table = target._id;
    session.tableLabel = target.label;
    session.letter = await freeLetter(target._id);
    try { await session.save(); break; } catch (err) { if (err.code !== 11000 || tries >= 4) throw err; }
  }
  await Order.updateMany({ session: session._id }, { table: target._id, tableLabel: target.label, bill: session.letter });
  // Waiter/water/bill calls belong to the people, so they move with them.
  const theirs = [{ session: session._id }, ...(session.device ? [{ device: session.device }] : [])];
  await ServiceRequest.updateMany({ table: from, status: 'open', $or: theirs }, { table: target._id, tableLabel: target.label, letter: session.letter });

  emit.staff(rid(req), 'session:closed', { sessionId: session._id, tableId: from });
  emit.table(from, 'table:moved', { sessionId: session._id, label: billLabel(target.label, session.letter) });
  emit.table(target._id, 'table:changed');
  res.json({ ok: true, tableId: target._id, sessionId: session._id, letter: session.letter });
});

router.post('/sessions/:id/close', async (req, res) => {
  const session = await findOwn(Session, req);
  if (session.status !== 'open') throw httpError(409, 'Bill already closed');
  const { method, discount } = req.body || {};
  const orders = await Order.find({ session: session._id });
  const restaurant = await Restaurant.findById(rid(req));
  const bill = computeBill(orders, restaurant, discount);
  if (bill.total > 0 && !PAYMENT_METHODS.includes(method)) throw httpError(400, 'Payment method choose karo');

  session.status = 'closed';
  session.closedAt = new Date();
  session.payment = { method: bill.total > 0 ? method : undefined, ...pick(bill, ['subtotal', 'discount', 'serviceCharge', 'tax', 'roundOff', 'total']) };
  await session.save();
  // Food still on the pass once the bill is paid has clearly reached the table.
  await Order.updateMany(
    { session: session._id, status: { $in: ['placed', 'preparing', 'ready'] } },
    { status: 'served', $push: { history: { status: 'served', at: new Date(), auto: true } } },
  );
  // This guest's calls are settled too; others sharing the table keep theirs.
  const theirs = [{ session: session._id }, ...(session.device ? [{ device: session.device }] : [])];
  await ServiceRequest.updateMany({ table: session.table, status: 'open', $or: theirs }, { status: 'done', doneAt: new Date() });

  emit.staff(rid(req), 'session:closed', { sessionId: session._id, tableId: session.table });
  emit.table(session.table, 'table:closed', { sessionId: session._id, total: bill.total });
  res.json({ session, bill });
});

/* ------------------------------ Service requests ------------------------------ */

router.get('/requests', async (req, res) => {
  res.json(await ServiceRequest.find({ restaurant: rid(req), status: 'open' }).sort({ createdAt: 1 }).lean());
});

router.patch('/requests/:id/done', async (req, res) => {
  const request = await findOwn(ServiceRequest, req);
  request.status = 'done';
  request.doneAt = new Date();
  await request.save();
  emit.staff(rid(req), 'request:done', request);
  emit.table(request.table, 'table:changed');
  res.json(request);
});

/* ------------------------------ Menu ------------------------------ */

const menuChanged = (req) => emit.menu(rid(req), 'menu:changed');

router.get('/menu', async (req, res) => {
  const [categories, items] = await Promise.all([
    Category.find({ restaurant: rid(req) }).sort({ sort: 1, name: 1 }).lean(),
    MenuItem.find({ restaurant: rid(req) }).sort({ sort: 1, name: 1 }).lean(),
  ]);
  res.json({ categories, items });
});

const CATEGORY_FIELDS = ['name', 'nameLocal', 'sort'];
const ITEM_FIELDS = ['category', 'name', 'nameLocal', 'description', 'price', 'diet', 'isAvailable', 'tags', 'spiceLevel', 'imageUrl', 'sort'];

router.post('/categories', requireOwner, async (req, res) => {
  const last = await Category.findOne({ restaurant: rid(req) }).sort({ sort: -1 });
  const cat = await Category.create({ sort: (last?.sort ?? -1) + 1, ...pick(req.body, CATEGORY_FIELDS), restaurant: rid(req) });
  menuChanged(req);
  res.status(201).json(cat);
});

router.patch('/categories/:id', requireOwner, async (req, res) => {
  const cat = await findOwn(Category, req);
  Object.assign(cat, pick(req.body, CATEGORY_FIELDS));
  await cat.save();
  menuChanged(req);
  res.json(cat);
});

router.delete('/categories/:id', requireOwner, async (req, res) => {
  const cat = await findOwn(Category, req);
  if (await MenuItem.exists({ category: cat._id })) throw httpError(409, 'Pehle is category ke items hatao ya move karo');
  await cat.deleteOne();
  menuChanged(req);
  res.json({ ok: true });
});

async function checkCategory(req, id) {
  if (id !== undefined) await findOwn(Category, req, id);
}

router.post('/items', requireOwner, async (req, res) => {
  await checkCategory(req, req.body?.category);
  const item = await MenuItem.create({ ...pick(req.body, ITEM_FIELDS), restaurant: rid(req) });
  menuChanged(req);
  res.status(201).json(item);
});

router.patch('/items/:id', requireOwner, async (req, res) => {
  const item = await findOwn(MenuItem, req);
  await checkCategory(req, req.body?.category);
  Object.assign(item, pick(req.body, ITEM_FIELDS));
  await item.save();
  menuChanged(req);
  res.json(item);
});

// Staff (not just the owner) can mark a dish sold out: the kitchen knows first.
router.patch('/items/:id/availability', async (req, res) => {
  const item = await findOwn(MenuItem, req);
  item.isAvailable = Boolean(req.body?.isAvailable);
  await item.save();
  menuChanged(req);
  emit.staff(rid(req), 'item:availability', { _id: item._id, isAvailable: item.isAvailable });
  res.json(item);
});

router.delete('/items/:id', requireOwner, async (req, res) => {
  const item = await findOwn(MenuItem, req);
  await item.deleteOne();
  menuChanged(req);
  res.json({ ok: true });
});

/* ------------------------------ Restaurant settings ------------------------------ */

router.get('/restaurant', async (req, res) => res.json(await Restaurant.findById(rid(req))));

// Name, logo and colours are set up by us for each client (white-label). Owners change how
// billing and ordering work; the super owner can also keep the contact details up to date.
router.patch('/restaurant', requireOwner, async (req, res) => {
  const r = await Restaurant.findById(rid(req));
  Object.assign(r, pick(req.body, ['taxPercent', 'serviceChargePercent', 'autoAccept', 'isAcceptingOrders']));
  const contact = pick(req.body, ['address', 'phone', 'gstin']);
  if (Object.keys(contact).length) {
    if (req.user.role !== 'superowner') throw httpError(403, 'Only the super owner can change address, phone and GSTIN');
    for (const [k, v] of Object.entries(contact)) r[k] = String(v ?? '').trim();
    if (r.phone && !/^[+\d][\d\s-]{6,19}$/.test(r.phone)) throw httpError(400, 'Enter a valid phone number');
    if (r.gstin && !/^[0-9A-Z]{15}$/i.test(r.gstin)) throw httpError(400, 'GSTIN must be 15 letters and numbers');
    if (r.gstin) r.gstin = r.gstin.toUpperCase();
  }
  await r.save();
  menuChanged(req);
  emit.staff(rid(req), 'restaurant:updated', r);
  res.json(r);
});

router.patch('/restaurant/accepting', async (req, res) => {
  const r = await Restaurant.findByIdAndUpdate(rid(req), { isAcceptingOrders: Boolean(req.body?.isAcceptingOrders) }, { new: true });
  menuChanged(req);
  emit.staff(rid(req), 'restaurant:updated', r);
  res.json(r);
});

/* ------------------------------ Staff accounts ------------------------------ */

router.get('/staff', requireOwner, async (req, res) => {
  res.json((await User.find({ restaurant: rid(req) }).sort({ createdAt: 1 })).map(publicUser));
});

// Who can manage whom: the super owner adds/removes owners and staff; an owner only staff.
// Nobody can add or remove a super owner from the panel.
const canManage = (me, role) => role === 'staff' || (role === 'owner' && me === 'superowner');

router.post('/staff', requireOwner, async (req, res) => {
  const { name, email, password, role = 'staff' } = req.body || {};
  if (!['owner', 'staff'].includes(role)) throw httpError(400, 'A new member can be an owner or staff');
  if (!canManage(req.user.role, role)) throw httpError(403, 'Only the super owner can add owners');
  if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(String(email))) throw httpError(400, 'Naam aur valid email chahiye');
  if (String(password || '').length < 6) throw httpError(400, 'Password kam se kam 6 characters ka ho');
  if (await User.exists({ email: String(email).toLowerCase().trim() })) throw httpError(409, 'Ye email pehle se use me hai');
  const user = await User.create({
    restaurant: rid(req), name, email, role,
    passwordHash: await bcrypt.hash(String(password), 10),
  });
  res.status(201).json(publicUser(user));
});

router.delete('/staff/:id', requireOwner, async (req, res) => {
  if (req.params.id === req.user.uid) throw httpError(400, 'Aap khud ko remove nahi kar sakte');
  const user = await findOwn(User, req);
  if (!canManage(req.user.role, user.role)) throw httpError(403, user.role === 'superowner' ? 'The super owner cannot be removed' : 'Only the super owner can remove owners');
  await user.deleteOne();
  res.json({ ok: true });
});

/* ------------------------------ Reports ------------------------------ */

const DAY = 86_400_000;
const isDayKey = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k || '') && !Number.isNaN(Date.parse(k));

// ?from=YYYY-MM-DD&to=YYYY-MM-DD, both local and inclusive. Defaults to today; never past today.
function reportPeriod(q) {
  const today = dayKey();
  let to = isDayKey(q.to) ? q.to : today;
  let from = isDayKey(q.from) ? q.from : to;
  if (from > to) [from, to] = [to, from];
  if (to > today) to = today;
  if (from > to) from = to;
  const start = startOfLocalKey(from);
  const end = new Date(startOfLocalKey(to).getTime() + DAY);
  const days = Math.round((end - start) / DAY);
  if (days > 366) throw httpError(400, 'Choose a period of one year or less');
  return { from, to, start, end, days };
}

const total = (list, f) => list.reduce((a, x) => a + (f(x) || 0), 0);

router.get('/reports', async (req, res) => {
  const { from, to, start, end, days } = reportPeriod(req.query);
  const prevStart = new Date(start.getTime() - days * DAY);
  const restaurant = new mongoose.Types.ObjectId(rid(req));
  const closedIn = (a, b) => ({ restaurant, status: 'closed', closedAt: { $gte: a, $lt: b } });
  const placedIn = (a, b) => ({ restaurant, createdAt: { $gte: a, $lt: b } });

  const [sessions, prevSessions, orders, prevOrders, rejected, openSessions, menu, cats, rest] = await Promise.all([
    Session.find(closedIn(start, end), 'payment closedAt tableLabel').lean(),
    Session.find(closedIn(prevStart, start), 'payment').lean(),
    Order.find({ ...placedIn(start, end), status: { $ne: 'rejected' } }, 'items createdAt history').lean(),
    Order.countDocuments({ ...placedIn(prevStart, start), status: { $ne: 'rejected' } }),
    Order.countDocuments({ ...placedIn(start, end), status: 'rejected' }),
    Session.find({ restaurant, status: 'open' }, '_id table').lean(),
    MenuItem.find({ restaurant }, 'name nameLocal diet category').lean(),
    Category.find({ restaurant }, 'name nameLocal').sort('sort').lean(),
    Restaurant.findById(restaurant),
  ]);

  // Money in hand right now, on tables that have not paid yet (always "now", whatever the period).
  const runningOrders = await Order.find({ session: { $in: openSessions.map((s) => s._id) }, status: { $ne: 'rejected' } }).lean();
  const running = openSessions.reduce(
    (sum, s) => sum + computeBill(runningOrders.filter((o) => String(o.session) === String(s._id)), rest).total, 0);

  const sales = total(sessions, (s) => s.payment?.total);
  const prevSales = total(prevSessions, (s) => s.payment?.total);
  const byMethod = { cash: 0, upi: 0, card: 0 };
  for (const s of sessions) if (s.payment?.method) byMethod[s.payment.method] += s.payment.total || 0;

  // Dishes: keyed by menu item, so a renamed dish stays one row; old orders without a link key by name.
  const menuById = new Map(menu.map((m) => [String(m._id), m]));
  const catById = new Map(cats.map((c) => [String(c._id), c]));
  const items = new Map();
  for (const o of orders) for (const it of o.items) {
    const key = it.item ? String(it.item) : `name:${it.name}`;
    const m = menuById.get(key);
    const row = items.get(key) || { name: m?.name || it.name, nameLocal: m?.nameLocal || it.nameLocal, diet: m?.diet || it.diet, category: m ? String(m.category) : null, qty: 0, amount: 0 };
    row.qty += it.qty;
    row.amount += it.qty * it.price;
    items.set(key, row);
  }
  const itemRows = [...items.values()].sort((a, b) => b.qty - a.qty || b.amount - a.amount);
  const notSold = menu.filter((m) => !items.has(String(m._id)))
    .map((m) => ({ name: m.name, nameLocal: m.nameLocal, diet: m.diet }));

  const catRows = new Map();
  for (const r of itemRows) {
    const c = catById.get(r.category);
    const key = c ? r.category : 'other';
    const row = catRows.get(key) || { name: c?.name || 'Other', nameLocal: c?.nameLocal, qty: 0, amount: 0 };
    row.qty += r.qty;
    row.amount += r.amount;
    catRows.set(key, row);
  }

  const tables = new Map();
  for (const s of sessions) {
    const row = tables.get(s.tableLabel) || { label: s.tableLabel || '?', sales: 0, bills: 0 };
    row.sales += s.payment?.total || 0;
    row.bills += 1;
    tables.set(s.tableLabel, row);
  }

  // Minutes from "placed" to the food leaving the kitchen (ready, or served when tapped by staff;
  // not the automatic "served" when the bill closes).
  const prepTimes = orders.map((o) => {
    const placed = o.history.find((h) => h.status === 'placed');
    const ready = o.history.find((h) => (h.status === 'ready' || h.status === 'served') && !h.auto);
    return placed && ready ? (new Date(ready.at) - new Date(placed.at)) / 60_000 : null;
  }).filter((m) => m !== null && m < 180);

  // Main chart: by hour for a single day, otherwise by day.
  let series;
  if (days === 1) {
    series = Array.from({ length: 24 }, (_, h) => ({ key: String(h), value: 0, orders: 0 }));
    for (const s of sessions) series[localHour(s.closedAt)].value += s.payment?.total || 0;
    for (const o of orders) series[localHour(o.createdAt)].orders += 1;
  } else {
    series = Array.from({ length: days }, (_, i) => ({ key: dayKey(new Date(start.getTime() + i * DAY + 12 * 3_600_000)), value: 0, orders: 0 }));
    const byKey = new Map(series.map((s) => [s.key, s]));
    for (const s of sessions) { const row = byKey.get(dayKey(s.closedAt)); if (row) row.value += s.payment?.total || 0; }
    for (const o of orders) { const row = byKey.get(dayKey(o.createdAt)); if (row) row.orders += 1; }
  }

  // When it gets busy: orders by hour of day, and average sales per weekday (0 = Sunday).
  const busyHours = Array(24).fill(0);
  for (const o of orders) busyHours[localHour(o.createdAt)] += 1;
  const weekdays = Array.from({ length: 7 }, (_, d) => ({ day: d, sales: 0, orders: 0, days: 0 }));
  const weekdayOf = (d) => new Date(`${dayKey(d)}T12:00:00Z`).getUTCDay();
  for (let i = 0; i < days; i++) weekdays[weekdayOf(new Date(start.getTime() + i * DAY + 12 * 3_600_000))].days += 1;
  for (const s of sessions) weekdays[weekdayOf(s.closedAt)].sales += s.payment?.total || 0;
  for (const o of orders) weekdays[weekdayOf(o.createdAt)].orders += 1;

  const avg = (sum, n) => (n ? Math.round(sum / n) : 0);
  res.json({
    from, to, days,
    sales,
    bills: sessions.length,
    avgBill: avg(sales, sessions.length),
    orders: orders.length,
    itemsSold: total(itemRows, (r) => r.qty),
    rejected,
    discount: total(sessions, (s) => s.payment?.discount),
    tax: total(sessions, (s) => s.payment?.tax),
    avgPrepMinutes: prepTimes.length ? Math.round(prepTimes.reduce((a, b) => a + b, 0) / prepTimes.length) : null,
    prev: { sales: prevSales, bills: prevSessions.length, avgBill: avg(prevSales, prevSessions.length), orders: prevOrders },
    running,
    openTables: new Set(openSessions.map((s) => String(s.table))).size,
    byMethod,
    items: itemRows,
    notSold,
    byCategory: [...catRows.values()].sort((a, b) => b.amount - a.amount),
    byTable: [...tables.values()].sort((a, b) => b.sales - a.sales),
    series,
    busyHours,
    weekdays,
  });
});

// Every closed bill in the period, for the CSV download (accountant / GST filing).
router.get('/reports/bills', async (req, res) => {
  const { start, end } = reportPeriod(req.query);
  const list = await Session.find({ restaurant: rid(req), status: 'closed', closedAt: { $gte: start, $lt: end } }, 'tableLabel closedAt payment')
    .sort('closedAt').lean();
  res.json(list.map((s) => ({ closedAt: s.closedAt, table: s.tableLabel, ...s.payment })));
});

export default router;
