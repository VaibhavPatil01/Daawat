import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { Restaurant, User } from './models.js';
import { httpError, rateLimit } from './utils.js';

export const publicUser = (u) => ({ _id: u._id, name: u.name, email: u.email, role: u.role });

const sign = (u) =>
  jwt.sign({ uid: String(u._id), rid: String(u.restaurant), role: u.role, name: u.name }, config.jwtSecret, { expiresIn: '30d' });

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please login first' });
  try {
    req.user = jwt.verify(token, config.jwtSecret);
  } catch {
    return res.status(401).json({ error: 'Session expired. Please login again.' });
  }
  // A removed staff member must lose access at once, and a role change applies at once too,
  // so the role comes from the database, not from the token.
  const user = await User.findById(req.user.uid, 'role').lean();
  if (!user) return res.status(401).json({ error: 'Account no longer exists' });
  req.user.role = user.role;
  next();
}

export const isOwnerRole = (role) => role === 'owner' || role === 'superowner';

export function requireOwner(req, res, next) {
  if (!isOwnerRole(req.user.role)) return res.status(403).json({ error: 'Only the owner can do this' });
  next();
}

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60_000, max: 20, message: 'Too many attempts. 15 minute baad try karo.' });

router.post('/login', authLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').toLowerCase().trim() });
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
    throw httpError(401, 'Email ya password galat hai');
  }
  const restaurant = await Restaurant.findById(user.restaurant);
  res.json({ token: sign(user), user: publicUser(user), restaurant });
});

// Change your own password (needs the current one).
router.patch('/me/password', requireAuth, authLimiter, async (req, res) => {
  const { current, next } = req.body || {};
  if (String(next || '').length < 6) throw httpError(400, 'New password must be at least 6 characters');
  const user = await User.findById(req.user.uid);
  if (!(await bcrypt.compare(String(current || ''), user.passwordHash))) throw httpError(400, 'Current password is wrong');
  user.passwordHash = await bcrypt.hash(String(next), 10);
  await user.save();
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const [user, restaurant] = await Promise.all([User.findById(req.user.uid), Restaurant.findById(req.user.rid)]);
  res.json({ user: publicUser(user), restaurant });
});

export default router;
