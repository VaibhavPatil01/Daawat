import { Router } from 'express';
import mongoose from 'mongoose';
import { config } from './config.js';
import { Category, MenuItem, Order, Restaurant, ServiceRequest, Session, Table, REQUEST_TYPES } from './models.js';
import { computeBill, httpError, lanAddresses, rateLimit } from './utils.js';
import { billForPhone, createOrder, findTable, phoneId, releaseIfEmpty } from './orderService.js';
import { emit } from './socket.js';

const router = Router();

export const publicRestaurant = (r) => ({
  _id: r._id, name: r.name, slug: r.slug, tagline: r.tagline, address: r.address, phone: r.phone,
  taxPercent: r.taxPercent, serviceChargePercent: r.serviceChargePercent, brandColor: r.brandColor,
  isAcceptingOrders: r.isAcceptingOrders,
});

async function resolveTable(slug, code) {
  const restaurant = await Restaurant.findOne({ slug: String(slug || '').toLowerCase() });
  if (!restaurant) throw httpError(404, 'Restaurant nahi mila');
  const table = await findTable(restaurant._id, code);
  if (!table) throw httpError(404, 'Ye QR code ab valid nahi hai. Staff se baat karein.');
  return { restaurant, table };
}

async function findRestaurant(slug) {
  const restaurant = await Restaurant.findOne({ slug: String(slug || '').toLowerCase() });
  if (!restaurant) throw httpError(404, 'Restaurant nahi mila');
  return restaurant;
}

const menuOf = (restaurant) => Promise.all([
  Category.find({ restaurant: restaurant._id }, 'name nameLocal sort').sort({ sort: 1, name: 1 }).lean(),
  MenuItem.find({ restaurant: restaurant._id }, '-restaurant -createdAt -updatedAt -__v').sort({ sort: 1, name: 1 }).lean(),
]);

// Everything a phone at the table needs to show "my orders" and the running bill.
// Only this phone's own bill: others sharing the table never see each other's orders.
export async function tableState(restaurant, table, device) {
  const session = await Session.findOne({ table: table._id, device, status: 'open' }).lean();
  const requests = await ServiceRequest.find({ table: table._id, device, status: 'open' }, 'type createdAt').lean();
  if (!session) {
    // The kitchen just turned down the only order: keep showing it (with the reason) for a while,
    // so the guest is not left wondering where the order went.
    const recent = await Session.findOne({ table: table._id, device, status: 'void', closedAt: { $gte: new Date(Date.now() - 20 * 60_000) } }).sort({ closedAt: -1 }).lean();
    const orders = recent ? await Order.find({ session: recent._id }).sort({ createdAt: 1 }).lean() : [];
    return { session: null, orders, bill: null, requests };
  }
  const orders = await Order.find({ session: session._id }).sort({ createdAt: 1 }).lean();
  return {
    session: { _id: session._id, letter: session.letter, openedAt: session.openedAt, billRequested: session.billRequested },
    orders,
    bill: computeBill(orders, restaurant),
    requests,
  };
}

router.get('/host-info', (req, res) => res.json({ lan: lanAddresses() }));

// Everything the public website needs: restaurant details, the menu to browse,
// and table 1's QR link so a visitor (or a client watching a demo) can try table ordering.
router.get('/site', async (req, res) => {
  const restaurant = await Restaurant.findOne({ slug: config.restaurantSlug });
  if (!restaurant) throw httpError(404, 'Restaurant data not found. Run: npm run seed');
  const [categories, items, table] = await Promise.all([
    Category.find({ restaurant: restaurant._id }, 'name nameLocal sort').sort({ sort: 1, name: 1 }).lean(),
    MenuItem.find({ restaurant: restaurant._id }, 'category name nameLocal description price diet tags spiceLevel imageUrl isAvailable sort').sort({ sort: 1, name: 1 }).lean(),
    Table.findOne({ restaurant: restaurant._id }).sort({ sort: 1 }),
  ]);
  res.json({
    restaurant: publicRestaurant(restaurant),
    categories,
    items,
    tryTable: config.demoMode && table ? { code: table.code, label: table.label } : null,
  });
});

// "Order now" on the website: the menu before a table is chosen, and the tables to choose from.
router.get('/menu/:slug', async (req, res) => {
  const restaurant = await findRestaurant(req.params.slug);
  const [categories, items] = await menuOf(restaurant);
  res.json({ restaurant: publicRestaurant(restaurant), table: null, categories, items });
});

router.get('/tables/:slug', async (req, res) => {
  const restaurant = await findRestaurant(req.params.slug);
  res.json(await Table.find({ restaurant: restaurant._id }, 'label area').sort({ sort: 1, label: 1 }).lean());
});

router.get('/menu/:slug/:code', async (req, res) => {
  const { restaurant, table } = await resolveTable(req.params.slug, req.params.code);
  const [categories, items] = await menuOf(restaurant);
  res.json({
    restaurant: publicRestaurant(restaurant),
    table: { _id: table._id, label: table.label, area: table.area },
    categories,
    items,
  });
});

router.get('/table/:slug/:code', async (req, res) => {
  const { restaurant, table } = await resolveTable(req.params.slug, req.params.code);
  res.json(await tableState(restaurant, table, phoneId(req)));
});

// Counted per phone: everyone in the restaurant shares one Wi-Fi address, so a per-address limit
// would make ten strangers at one table block each other. The second limit is a ceiling per address.
const addressLimiter = rateLimit({ windowMs: 60_000, max: 60, message: 'Bahut saare orders ek saath. Ek minute ruk ke try karo.' });
const orderLimiter = rateLimit({
  windowMs: 60_000, max: 8, key: (req) => `${req.ip}:${req.get('x-device')}`,
  message: 'Bahut saare orders ek saath. Ek minute ruk ke try karo.',
});

router.post('/orders', addressLimiter, orderLimiter, async (req, res) => {
  const { slug, code, items, note, customerName } = req.body || {};
  const { restaurant, table } = await resolveTable(slug, code);
  const device = phoneId(req);
  if (!restaurant.isAcceptingOrders) throw httpError(409, 'Kitchen abhi orders nahi le raha. Staff se baat karein.');

  // Stops someone outside the restaurant from flooding the kitchen with a photographed QR.
  // Counted per phone, so ten strangers at one big table do not block each other.
  const mine = await Session.findOne({ table: table._id, device, status: 'open' }, '_id').lean();
  const waiting = mine ? await Order.countDocuments({ session: mine._id, status: 'placed' }) : 0;
  if (waiting >= 3) throw httpError(429, 'Aapke pichhle orders abhi confirm hone baaki hain. Thoda wait karein.');

  const bill = () => billForPhone({ restaurant, table, device });
  res.status(201).json(await createOrder({ restaurant, table, bill, items, note, customerName, source: table.picked ? 'web' : 'qr' }));
});

// A customer can take back an order until the restaurant accepts it (ordered twice, changed mind).
router.post('/orders/:id/cancel', orderLimiter, async (req, res) => {
  const { slug, code } = req.body || {};
  const { table } = await resolveTable(slug, code);
  if (!mongoose.isValidObjectId(req.params.id)) throw httpError(404, 'Order not found');
  const order = await Order.findOne({ _id: req.params.id, table: table._id });
  // Only from the phone whose bill it is.
  if (!order || !(await Session.exists({ _id: order.session, device: phoneId(req) }))) throw httpError(404, 'Order not found');
  if (order.status !== 'placed') throw httpError(409, 'The kitchen has already started this order. Please ask a waiter.');
  order.status = 'rejected';
  order.rejectReason = 'Cancelled by customer';
  order.history.push({ status: 'rejected' });
  await order.save();
  await releaseIfEmpty(order.session);
  emit.staff(order.restaurant, 'order:updated', order);
  emit.table(table._id, 'table:changed');
  res.json(order);
});

const requestLimiter = rateLimit({ windowMs: 60_000, max: 10, key: (req) => `${req.ip}:${req.get('x-device')}` });

router.post('/requests', addressLimiter, requestLimiter, async (req, res) => {
  const { slug, code, type, name } = req.body || {};
  if (!REQUEST_TYPES.includes(type)) throw httpError(400, 'Unknown request');
  const { restaurant, table } = await resolveTable(slug, code);
  const device = phoneId(req);

  const session = await Session.findOne({ table: table._id, device, status: 'open' });
  if (type === 'bill') {
    if (!session) throw httpError(400, 'Abhi tak koi order nahi hua hai');
    session.billRequested = true;
    await session.save();
  }
  // Pressing the bell five times should still be one alert on the staff screen (per phone).
  let request = await ServiceRequest.findOne({ table: table._id, device, type, status: 'open' });
  if (!request) {
    request = await ServiceRequest.create({
      restaurant: restaurant._id, table: table._id, tableLabel: table.label, type, device,
      session: session?._id, letter: session?.letter, by: String(name || '').trim().slice(0, 40) || undefined,
    });
    emit.staff(restaurant._id, 'request:new', request);
  }
  emit.table(table._id, 'table:changed');
  res.status(201).json(request);
});

export default router;
