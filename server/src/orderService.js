import mongoose from 'mongoose';
import { MenuItem, Order, Session, Table } from './models.js';
import { httpError, nextOrderNo } from './utils.js';
import { emit } from './socket.js';

/**
 * A table from what the customer's page sends: the secret code printed in the table's QR, or
 * "id:<tableId>" when the guest picked the table on the website. `picked` marks the second kind:
 * nothing proves the guest is really sitting there, so such orders always wait for staff.
 */
export async function findTable(restaurantId, key) {
  key = String(key || '');
  const picked = key.startsWith('id:');
  const id = key.slice(3);
  if (picked && !mongoose.isValidObjectId(id)) return null;
  const table = await Table.findOne({ restaurant: restaurantId, ...(picked ? { _id: id } : { code: key }) });
  return table && Object.assign(table, { picked });
}

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

// The random id a customer's browser keeps (see client lib/device.js). No login: it only ties a
// phone to its own bill.
export function phoneId(req) {
  const id = String(req.get('x-device') || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id)) throw httpError(400, 'Please refresh the page and try again.');
  return id;
}

export async function freeLetter(tableId) {
  const used = new Set((await Session.find({ table: tableId, status: 'open' }, 'letter').lean()).map((s) => s.letter));
  const letter = LETTERS.find((l) => !used.has(l));
  if (!letter) throw httpError(409, 'Too many open bills on this table');
  return letter;
}

/** Opens a new bill on a table: for a phone (`device`) or for a waiter (no device). */
export async function openBill({ restaurant, table, device }) {
  for (let tries = 0; tries < 5; tries++) {
    try {
      return await Session.create({ restaurant: restaurant._id, table: table._id, tableLabel: table.label, letter: await freeLetter(table._id), device, openedAt: new Date() });
    } catch (err) {
      if (err.code !== 11000) throw err;
      // The same phone sent twice at once: its bill exists now. Otherwise another phone took this
      // letter a moment ago, so try the next one.
      const mine = device && (await Session.findOne({ table: table._id, device, status: 'open' }));
      if (mine) return mine;
    }
  }
  throw httpError(409, 'Please try again');
}

/** The phone's open bill on this table, or a new one: the same phone always orders onto its own bill. */
export async function billForPhone({ restaurant, table, device }) {
  return (await Session.findOne({ table: table._id, device, status: 'open' })) || openBill({ restaurant, table, device });
}

// One way to create an order, whether the customer sent it from the table QR or a waiter
// entered it for the table. Prices always come from the menu, never from the request.
// `bill` is a function giving the bill (Session) to add to: it is only called once the dishes
// are valid, so a rejected order never leaves an empty bill behind.
export async function createOrder({ restaurant, table, bill, items, note, customerName, source = 'qr' }) {
  if (!Array.isArray(items) || items.length === 0) throw httpError(400, 'The order is empty');
  if (items.length > 40) throw httpError(400, 'Too many dishes in one order');

  const ids = items.map((i) => String(i?.itemId)).filter((id) => mongoose.isValidObjectId(id));
  const dbItems = await MenuItem.find({ _id: { $in: ids }, restaurant: restaurant._id });
  const byId = new Map(dbItems.map((d) => [String(d._id), d]));

  const lines = items.map((i) => {
    const d = byId.get(String(i?.itemId));
    if (!d) throw httpError(400, 'Some dishes are no longer on the menu. Refresh the page.');
    if (!d.isAvailable) throw httpError(409, `"${d.name}" is sold out right now. Remove it and try again.`);
    const qty = Math.min(25, Math.max(1, parseInt(i.qty, 10) || 1));
    return { item: d._id, name: d.name, nameLocal: d.nameLocal, price: d.price, qty, diet: d.diet, note: String(i.note || '').trim().slice(0, 120) };
  });

  const session = await bill();

  // A waiter's order is already accepted; a QR order waits for the counter unless auto-accept is on.
  // A website order (table picked from a list) always waits: staff check someone is at that table.
  const accepted = source === 'staff' || (source === 'qr' && restaurant.autoAccept);
  const order = await Order.create({
    restaurant: restaurant._id,
    table: table._id,
    session: session._id,
    tableLabel: table.label,
    bill: session.letter,
    orderNo: await nextOrderNo(restaurant._id),
    items: lines,
    note: String(note || '').trim().slice(0, 200),
    customerName: String(customerName || '').trim().slice(0, 40),
    status: accepted ? 'preparing' : 'placed',
    history: [{ status: 'placed' }, ...(accepted ? [{ status: 'preparing' }] : [])],
    subtotal: lines.reduce((s, l) => s + l.price * l.qty, 0),
    source,
  });

  emit.staff(restaurant._id, 'order:new', order);
  emit.table(table._id, 'table:changed');
  return order;
}

// After an order is rejected or cancelled: if nothing is left to bill on the table, release it,
// so the floor plan does not show a "busy" table at Rs 0 that no one can close.
export async function releaseIfEmpty(sessionId) {
  if (await Order.exists({ session: sessionId, status: { $ne: 'rejected' } })) return false;
  const session = await Session.findOneAndUpdate({ _id: sessionId, status: 'open' }, { status: 'void', closedAt: new Date() }, { new: true });
  if (!session) return false;
  emit.staff(session.restaurant, 'session:closed', { sessionId: session._id, tableId: session.table });
  return true;
}
