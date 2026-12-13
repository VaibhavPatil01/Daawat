// Demo data: a believable restaurant with two weeks of history, so the
// dashboard, reports and menu look alive when you show it to an owner.
// Run: npm run seed   (wipes and recreates ONLY this restaurant's data)
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config } from './config.js';
import { Category, Counter, MenuItem, Order, Restaurant, ServiceRequest, Session, Table, User } from './models.js';
import { computeBill, dayKey, randomCode, startOfLocalDay } from './utils.js';

const SLUG = config.restaurantSlug;

const MENU = [
  ['Starters', 'स्टार्टर्स', [
    ['Paneer Tikka', 'पनीर टिक्का', 'Hung-curd marinade, charred in the tandoor with onion & capsicum', 260, 'veg', ['bestseller'], 1],
    ['Hara Bhara Kebab', 'हरा भरा कबाब', 'Spinach, peas & potato patties, crisp outside, soft inside', 210, 'veg', [], 0],
    ['Crispy Corn', 'क्रिस्पी कॉर्न', 'Golden fried corn tossed with pepper, onion & chaat masala', 190, 'veg', ['new'], 1],
    ['Masala Papad', 'मसाला पापड', 'Roasted papad topped with onion, tomato & coriander', 60, 'veg', [], 0],
    ['Chicken Tikka', 'चिकन टिक्का', 'Boneless chicken, smoky tandoori marinade, mint chutney', 300, 'nonveg', ['bestseller'], 2],
    ['Chicken Lollipop', 'चिकन लॉलीपॉप', 'Six pieces, schezwan dip on the side', 290, 'nonveg', [], 2],
    ['Kolhapuri Chicken Sukka', 'कोल्हापुरी चिकन सुक्का', 'Dry roast in fiery Kolhapuri masala with fresh coconut', 320, 'nonveg', ['chef'], 3],
    ['Anda Bhurji Pav', 'अंडा भुर्जी पाव', 'Street-style spicy scrambled eggs with two buttered pav', 120, 'egg', [], 1],
  ]],
  ['Main Course', 'मेन कोर्स', [
    ['Paneer Butter Masala', 'पनीर बटर मसाला', 'Soft paneer in a silky tomato, butter & cashew gravy', 280, 'veg', ['bestseller'], 0],
    ['Dal Makhani', 'दाल मखनी', 'Black lentils slow-cooked overnight, finished with cream', 230, 'veg', [], 0],
    ['Dal Tadka', 'दाल तड़का', 'Yellow dal with a sizzling ghee, jeera & garlic tadka', 180, 'veg', [], 1],
    ['Kaju Masala', 'काजू मसाला', 'Roasted cashews in a rich onion-tomato gravy', 290, 'veg', [], 1],
    ['Shev Bhaji', 'शेव भाजी', 'Khandeshi style spicy gravy with crunchy besan shev', 170, 'veg', [], 2],
    ['Bharli Vangi', 'भरली वांगी', 'Baby brinjals stuffed with peanut, coconut & goda masala', 210, 'veg', ['chef'], 2],
    ['Butter Chicken', 'बटर चिकन', 'Tandoori chicken in the classic makhani gravy', 340, 'nonveg', ['bestseller'], 1],
    ['Chicken Kolhapuri', 'चिकन कोल्हापुरी', 'Red-hot Kolhapuri rassa, not for the faint-hearted', 330, 'nonveg', [], 3],
    ['Mutton Rassa', 'मटण रस्सा', 'Slow-cooked mutton in a thin, peppery Maharashtrian curry', 420, 'nonveg', ['chef'], 2],
    ['Egg Curry', 'अंडा करी', 'Boiled eggs in a home-style onion-tomato masala', 190, 'egg', [], 1],
  ]],
  ['Breads', 'रोटी', [
    ['Tandoori Roti', 'तंदूरी रोटी', '', 30, 'veg', [], 0],
    ['Butter Roti', 'बटर रोटी', '', 35, 'veg', [], 0],
    ['Butter Naan', 'बटर नान', '', 55, 'veg', ['bestseller'], 0],
    ['Garlic Naan', 'गार्लिक नान', 'Topped with chopped garlic & coriander', 70, 'veg', [], 0],
    ['Lachha Paratha', 'लच्छा पराठा', 'Flaky, layered whole-wheat paratha', 60, 'veg', [], 0],
    ['Jowar Bhakri', 'ज्वारी भाकरी', 'Hand-patted sorghum flatbread, gluten free', 40, 'veg', ['new'], 0],
  ]],
  ['Rice & Biryani', 'भात आणि बिर्याणी', [
    ['Jeera Rice', 'जीरा राइस', 'Basmati tempered with cumin & ghee', 150, 'veg', ['jain'], 0],
    ['Veg Dum Biryani', 'व्हेज बिर्याणी', 'Layered basmati & vegetables, sealed and dum-cooked', 240, 'veg', [], 1],
    ['Chicken Dum Biryani', 'चिकन बिर्याणी', 'Our signature: saffron basmati, tender chicken, raita & salan', 320, 'nonveg', ['bestseller'], 2],
    ['Mutton Biryani', 'मटण बिर्याणी', 'Slow-cooked mutton pieces, fragrant long-grain rice', 420, 'nonveg', [], 2],
    ['Egg Biryani', 'अंडा बिर्याणी', 'Masala-fried eggs layered in spiced rice', 250, 'egg', [], 1],
  ]],
  ['Thali', 'थाळी', [
    ['Maharashtrian Veg Thali', 'महाराष्ट्रीयन थाळी', 'Two sabzi, varan bhaat, 3 chapati, koshimbir, papad & a sweet', 260, 'veg', ['bestseller'], 1],
    ['Special Non-Veg Thali', 'स्पेशल नॉनव्हेज थाळी', 'Chicken sukka, tambda & pandhra rassa, rice, 2 bhakri, solkadhi', 380, 'nonveg', ['chef'], 2],
  ]],
  ['Beverages', 'पेय', [
    ['Masala Chai', 'मसाला चहा', 'Cutting or full, the way Pune likes it', 30, 'veg', [], 0],
    ['Masala Chaas', 'मसाला ताक', 'Spiced buttermilk with roasted jeera', 50, 'veg', ['jain'], 0],
    ['Kokum Sharbat', 'कोकम सरबत', 'Tangy Konkan cooler', 60, 'veg', ['new'], 0],
    ['Fresh Lime Soda', 'लिंबू सोडा', 'Sweet, salted or mixed', 70, 'veg', [], 0],
    ['Sweet Lassi', 'गोड लस्सी', 'Thick Punjabi lassi with malai on top', 90, 'veg', [], 0],
    ['Cold Coffee', 'कोल्ड कॉफी', 'Blended with ice cream', 120, 'veg', [], 0],
  ]],
  ['Desserts', 'मिठाई', [
    ['Gulab Jamun (2 pc)', 'गुलाब जामून', 'Served warm', 80, 'veg', [], 0],
    ['Gajar Halwa', 'गाजर हलवा', 'Slow-cooked with khoya & dry fruits', 120, 'veg', [], 0],
    ['Malai Kulfi', 'मलई कुल्फी', 'Traditional kulfi on a stick', 90, 'veg', [], 0],
    ['Ukadiche Modak', 'उकडीचे मोदक', 'Steamed modak with coconut-jaggery, weekends only', 120, 'veg', ['chef'], 0],
  ]],
];

// Deterministic randomness, so every seed gives the same "story".
let state = 42;
const rand = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));
const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];
const minutes = (m) => m * 60_000;

await mongoose.connect(config.mongoUri);
await Promise.all([Restaurant, User, Category, MenuItem, Table, Session, Order, ServiceRequest, Counter].map((m) => m.syncIndexes()));

// 'masala-mitra' was the old demo name; clear it too so only Daawat is left.
for (const old of await Restaurant.find({ slug: { $in: [SLUG, 'masala-mitra'] } })) {
  const where = { restaurant: old._id };
  await Promise.all([User, Category, MenuItem, Table, Session, Order, ServiceRequest].map((m) => m.deleteMany(where)));
  await Counter.deleteMany({ _id: new RegExp(`^order:${old._id}:`) });
  await old.deleteOne();
}

const restaurant = await Restaurant.create({
  name: 'Daawat',
  slug: SLUG,
  tagline: 'Good Food. Good Mood.',
  address: 'Shop 4, Laxmi Road, Sadashiv Peth, Pune 411030',
  phone: '+91 98220 00000',
  gstin: '27ABCDE1234F1Z5',
  taxPercent: 5,
  brandColor: '#EDAE45',
});
const R = restaurant._id;

const hash = await bcrypt.hash('demo1234', 10);
await User.insertMany([
  { restaurant: R, name: 'Sunita Joshi', email: 'owner@daawat.demo', passwordHash: hash, role: 'superowner' },
  { restaurant: R, name: 'Amit (Manager)', email: 'manager@daawat.demo', passwordHash: hash, role: 'owner' },
  { restaurant: R, name: 'Raju (Counter)', email: 'staff@daawat.demo', passwordHash: hash, role: 'staff' },
]);

const items = [];
for (const [ci, [name, nameLocal, rows]] of MENU.entries()) {
  const cat = await Category.create({ restaurant: R, name, nameLocal, sort: ci });
  rows.forEach(([n, l, description, price, diet, tags, spiceLevel], i) => {
    items.push({ restaurant: R, category: cat._id, name: n, nameLocal: l, description, price, diet, tags, spiceLevel, sort: i, isAvailable: n !== 'Ukadiche Modak' });
  });
}
const menu = await MenuItem.insertMany(items);
// Popular dishes come up more often in the fake history, like in real life.
const weighted = menu.flatMap((m) => Array(m.tags.includes('bestseller') ? 5 : m.category.equals(menu[20].category) ? 3 : 1).fill(m));

const tables = await Table.insertMany(Array.from({ length: 12 }, (_, i) => ({
  restaurant: R, label: String(i + 1), code: randomCode(), seats: [2, 4, 4, 6][i % 4], area: i < 8 ? 'AC Hall' : 'Family Section', sort: i,
})));

const line = (m, qty) => ({ item: m._id, name: m.name, nameLocal: m.nameLocal, price: m.price, qty, diet: m.diet, note: '' });
function randomLines() {
  const chosen = new Map();
  for (let i = between(1, 4); i > 0; i--) { const m = pickOne(weighted); chosen.set(String(m._id), m); }
  return [...chosen.values()].map((m) => line(m, m.price < 80 ? between(1, 4) : rand() < 0.8 ? 1 : 2));
}
function makeOrder(session, table, at, status, orderNo, lines = randomLines()) {
  const history = [{ status: 'placed', at }];
  const steps = { placed: [], preparing: ['preparing'], ready: ['preparing', 'ready'], served: ['preparing', 'ready', 'served'] }[status];
  let t = at.getTime();
  for (const s of steps) { t += minutes(s === 'preparing' ? between(1, 3) : s === 'ready' ? between(9, 22) : between(2, 5)); history.push({ status: s, at: new Date(t) }); }
  return {
    _id: new mongoose.Types.ObjectId(), restaurant: R, table: table._id, session: session._id, tableLabel: table.label,
    orderNo, items: lines, note: '', customerName: '', status, history, subtotal: lines.reduce((s, l) => s + l.price * l.qty, 0),
    createdAt: at, updatedAt: new Date(t),
  };
}

const sessions = [];
const orders = [];
const now = Date.now();
const todayCount = { n: 0 };

for (let day = 14; day >= 0; day--) {
  const dayStart = startOfLocalDay(day).getTime();
  const weekend = [0, 6].includes(new Date(dayStart + minutes(330)).getUTCDay());
  const count = between(16, 26) + (weekend ? 10 : 0);
  let orderNo = 0;
  const starts = Array.from({ length: count }, () => {
    const lunch = rand() < 0.45;
    return dayStart + minutes(lunch ? between(12 * 60, 15 * 60 + 30) : between(19 * 60, 22 * 60 + 45));
  }).sort((a, b) => a - b);

  for (const start of starts) {
    const closeAt = start + minutes(between(40, 85));
    if (closeAt > now - minutes(30)) continue; // anything still "in progress" is created below
    const table = pickOne(tables);
    const session = { _id: new mongoose.Types.ObjectId(), restaurant: R, table: table._id, tableLabel: table.label, letter: 'A', status: 'closed', billRequested: true, openedAt: new Date(start), closedAt: new Date(closeAt), createdAt: new Date(start), updatedAt: new Date(closeAt) };
    const own = [];
    for (let k = rand() < 0.65 ? 1 : 2, t = start; k > 0; k--, t += minutes(between(10, 25))) {
      own.push(makeOrder(session, table, new Date(t), 'served', ++orderNo));
    }
    const bill = computeBill(own, restaurant, rand() < 0.1 ? 50 : 0);
    session.payment = { method: rand() < 0.55 ? 'upi' : rand() < 0.8 ? 'cash' : 'card', subtotal: bill.subtotal, discount: bill.discount, serviceCharge: bill.serviceCharge, tax: bill.tax, roundOff: bill.roundOff, total: bill.total };
    sessions.push(session);
    orders.push(...own);
  }
  if (day === 0) todayCount.n = orderNo;
}

// What the staff sees right now on the live board.
const byName = (n) => menu.find((m) => m.name === n);
const live = [
  [1, [['placed', 2, [['Paneer Tikka', 1], ['Masala Chaas', 2]]]]],
  [3, [['served', 34, [['Chicken Dum Biryani', 2], ['Masala Papad', 1]]], ['preparing', 9, [['Butter Chicken', 1], ['Butter Naan', 4]]]]],
  [4, [['ready', 16, [['Maharashtrian Veg Thali', 2], ['Kokum Sharbat', 2]]]]],
  [6, [['served', 52, [['Dal Makhani', 1], ['Jeera Rice', 1], ['Garlic Naan', 3]]], ['served', 38, [['Gulab Jamun (2 pc)', 2]]]]],
  [8, [['preparing', 4, [['Kolhapuri Chicken Sukka', 1], ['Jowar Bhakri', 4], ['Sweet Lassi', 2]]]]],
  [9, [['placed', 1, [['Special Non-Veg Thali', 1], ['Veg Dum Biryani', 1], ['Cold Coffee', 2]]]]],
];
let liveNo = todayCount.n;
const liveSessions = [];
for (const [ti, list] of live) {
  const table = tables[ti];
  const opened = new Date(now - minutes(Math.max(...list.map((o) => o[1])) + 6));
  const session = { _id: new mongoose.Types.ObjectId(), restaurant: R, table: table._id, tableLabel: table.label, letter: 'A', status: 'open', billRequested: ti === 6, openedAt: opened, createdAt: opened, updatedAt: opened };
  liveSessions.push(session);
  for (const [status, ago, rows] of list) {
    const o = makeOrder(session, table, new Date(now - minutes(ago)), status, ++liveNo, rows.map(([n, q]) => line(byName(n), q)));
    if (ti === 8 && status === 'preparing') o.items[0].note = 'Kam teekha please';
    if (ti === 9) o.note = 'Ek plate extra dena';
    orders.push(o);
  }
}

await Session.collection.insertMany([...sessions, ...liveSessions]);
await Order.collection.insertMany(orders);
await ServiceRequest.insertMany([
  { restaurant: R, table: tables[6]._id, tableLabel: tables[6].label, type: 'bill' },
  { restaurant: R, table: tables[9]._id, tableLabel: tables[9].label, type: 'waiter' },
]);
await Counter.create({ _id: `order:${R}:${dayKey()}`, seq: liveNo });

console.log(`\n  Seeded "${restaurant.name}"  ->  ${menu.length} dishes, ${tables.length} tables, ${sessions.length} past bills\n`);
console.log('  Admin login :  /admin/login');
console.log('  Super owner :  owner@daawat.demo  /  demo1234');
console.log('  Owner       :  manager@daawat.demo  /  demo1234');
console.log('  Staff       :  staff@daawat.demo  /  demo1234');
console.log(`  Table 1 menu:  /m/${SLUG}/${tables[0].code}\n`);
await mongoose.disconnect();
