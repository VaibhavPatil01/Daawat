// Create the client's super owner login, or turn an existing login into the super owner.
//   npm run super-owner -- --email sunita@example.com --name "Sunita Joshi" --password "secret123"
// The restaurant is the one this build runs (RESTAURANT_SLUG). An existing email keeps its
// password unless --password is given.
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { config } from './config.js';
import { Restaurant, User } from './models.js';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean)
  .map((s) => { const [k, ...v] = s.trim().split(' '); return [k, v.join(' ').replace(/^"|"$/g, '')]; }));

const email = String(args.email || '').toLowerCase().trim();
if (!/^\S+@\S+\.\S+$/.test(email)) {
  console.error('Usage: npm run super-owner -- --email you@example.com --name "Full Name" --password "at least 6 chars"');
  process.exit(1);
}

await mongoose.connect(config.mongoUri);
try {
  const restaurant = await Restaurant.findOne({ slug: config.restaurantSlug });
  if (!restaurant) throw new Error(`No restaurant with slug "${config.restaurantSlug}". Run npm run seed first.`);

  let user = await User.findOne({ email });
  if (user && String(user.restaurant) !== String(restaurant._id)) throw new Error('This email belongs to another restaurant');
  if (!user && (!args.name || String(args.password || '').length < 6)) throw new Error('A new login needs --name and a --password of 6+ characters');

  user ||= new User({ restaurant: restaurant._id, email });
  if (args.name) user.name = args.name;
  if (args.password) {
    if (args.password.length < 6) throw new Error('Password must be at least 6 characters');
    user.passwordHash = await bcrypt.hash(args.password, 10);
  }
  user.role = 'superowner';
  await user.save();
  console.log(`Super owner ready: ${user.name} <${user.email}> for ${restaurant.name}`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
