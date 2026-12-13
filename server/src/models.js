import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true, index: true });
const timestamps = { timestamps: true };

export const DIETS = ['veg', 'nonveg', 'egg'];
export const ORDER_STATUSES = ['placed', 'preparing', 'ready', 'served', 'rejected'];
export const REQUEST_TYPES = ['waiter', 'water', 'bill'];
export const PAYMENT_METHODS = ['cash', 'upi', 'card'];

export const Restaurant = model('Restaurant', new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  tagline: { type: String, trim: true, maxlength: 120 },
  address: { type: String, trim: true, maxlength: 200 },
  phone: { type: String, trim: true, maxlength: 20 },
  gstin: { type: String, trim: true, maxlength: 20 },
  taxPercent: { type: Number, default: 5, min: 0, max: 28 },
  serviceChargePercent: { type: Number, default: 0, min: 0, max: 20 },
  brandColor: { type: String, default: '#EDAE45', match: /^#[0-9a-fA-F]{6}$/ },
  isAcceptingOrders: { type: Boolean, default: true },
  autoAccept: { type: Boolean, default: false },
  publicBaseUrl: { type: String, trim: true, maxlength: 200 },
}, timestamps));

export const User = model('User', new Schema({
  restaurant: ref('Restaurant'),
  name: { type: String, required: true, trim: true, maxlength: 60 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  // superowner: the account we hand to the client. Same powers as owner, plus adding/removing owners.
  role: { type: String, enum: ['superowner', 'owner', 'staff'], default: 'staff' },
}, timestamps));

export const Category = model('Category', new Schema({
  restaurant: ref('Restaurant'),
  name: { type: String, required: true, trim: true, maxlength: 50 },
  nameLocal: { type: String, trim: true, maxlength: 50 },
  sort: { type: Number, default: 0 },
}, timestamps));

export const MenuItem = model('MenuItem', new Schema({
  restaurant: ref('Restaurant'),
  category: ref('Category'),
  name: { type: String, required: true, trim: true, maxlength: 80 },
  nameLocal: { type: String, trim: true, maxlength: 80 },
  description: { type: String, trim: true, maxlength: 240 },
  price: { type: Number, required: true, min: 0 },
  diet: { type: String, enum: DIETS, default: 'veg' },
  isAvailable: { type: Boolean, default: true },
  tags: [{ type: String, enum: ['bestseller', 'chef', 'new', 'jain'] }],
  spiceLevel: { type: Number, default: 0, min: 0, max: 3 },
  imageUrl: { type: String, trim: true, maxlength: 500 },
  sort: { type: Number, default: 0 },
}, timestamps));

const tableSchema = new Schema({
  restaurant: ref('Restaurant'),
  label: { type: String, required: true, trim: true, maxlength: 12 },
  code: { type: String, required: true, unique: true },
  seats: { type: Number, default: 4, min: 1, max: 30 },
  area: { type: String, trim: true, maxlength: 30 },
  sort: { type: Number, default: 0 },
}, timestamps);
export const Table = model('Table', tableSchema);

const sessionSchema = new Schema({
  restaurant: ref('Restaurant'),
  table: ref('Table'),
  tableLabel: String,
  // A table can carry several bills at once (strangers sharing a big table): A, B, C...
  // The first bill on a table is A and is shown as just the table ("3"); the next ones as "3-B".
  letter: { type: String, default: 'A' },
  // The phone that opened this bill (random id kept in its browser). Its later orders join this bill.
  // Empty for a bill a waiter opened.
  device: String,
  // 'void': every order on it was cancelled or rejected, so there was nothing to bill and the table is free again.
  status: { type: String, enum: ['open', 'closed', 'void'], default: 'open' },
  billRequested: { type: Boolean, default: false },
  openedAt: { type: Date, default: Date.now },
  closedAt: Date,
  payment: {
    method: { type: String, enum: PAYMENT_METHODS },
    subtotal: Number,
    discount: Number,
    serviceCharge: Number,
    tax: Number,
    roundOff: Number,
    total: Number,
  },
}, timestamps);
// One open bill per table, even if two phones order at the same moment.
// One open bill per letter per table, and one open bill per phone per table, even if two orders
// arrive at the same moment.
sessionSchema.index({ table: 1, letter: 1 }, { name: 'one_open_bill_per_letter', unique: true, partialFilterExpression: { status: 'open' } });
sessionSchema.index({ table: 1, device: 1 }, { name: 'one_open_bill_per_phone', unique: true, partialFilterExpression: { status: 'open', device: { $type: 'string' } } });
sessionSchema.index({ restaurant: 1, closedAt: -1 });
export const Session = model('Session', sessionSchema);

const orderSchema = new Schema({
  restaurant: ref('Restaurant'),
  table: ref('Table'),
  session: ref('Session'),
  tableLabel: String,
  bill: String, // the bill's letter on the table (see Session.letter)
  orderNo: Number,
  items: [{
    _id: false,
    item: { type: Schema.Types.ObjectId, ref: 'MenuItem' },
    name: String,
    nameLocal: String,
    price: Number,
    qty: Number,
    note: String,
    diet: String,
  }],
  note: { type: String, maxlength: 200 },
  customerName: { type: String, maxlength: 40 },
  status: { type: String, enum: ORDER_STATUSES, default: 'placed' },
  // auto: set by the system (e.g. everything still open is marked served when the bill closes),
  // so reports can tell it apart from a real kitchen tap.
  history: [{ _id: false, status: String, at: { type: Date, default: Date.now }, auto: Boolean }],
  // qr: the customer ordered from their phone; staff: a waiter entered it for the table.
  // qr: scanned at the table. web: table picked on the website. staff: a waiter took it.
  source: { type: String, enum: ['qr', 'web', 'staff'], default: 'qr' },
  subtotal: Number,
  rejectReason: String,
}, timestamps);
orderSchema.index({ restaurant: 1, status: 1 });
orderSchema.index({ restaurant: 1, createdAt: -1 });
export const Order = model('Order', orderSchema);

export const ServiceRequest = model('ServiceRequest', new Schema({
  restaurant: ref('Restaurant'),
  table: ref('Table'),
  tableLabel: String,
  type: { type: String, enum: REQUEST_TYPES, required: true },
  session: { type: Schema.Types.ObjectId, ref: 'Session' }, // the asking phone's bill, if it has one
  letter: String,
  device: String,
  by: { type: String, maxlength: 40 },   // the name the customer gave on their phone, if any
  status: { type: String, enum: ['open', 'done'], default: 'open' },
  doneAt: Date,
}, timestamps));

export const Counter = model('Counter', new Schema({ _id: String, seq: Number }));
