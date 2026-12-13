import 'dotenv/config';

const DEV_SECRET = 'dev-only-secret-change-me';

export const config = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mezbaan',
  jwtSecret: process.env.JWT_SECRET || DEV_SECRET,
  tzOffsetMinutes: Number(process.env.TZ_OFFSET_MINUTES ?? 330),
  // This build runs one restaurant. Its slug is in every table QR link.
  restaurantSlug: process.env.RESTAURANT_SLUG || 'daawat',
  // Demo mode puts table 1's live menu on the website so a visitor can try ordering.
  // Turn it off for a real restaurant, or anyone online could send orders to table 1.
  demoMode: (process.env.DEMO_MODE ?? 'true') === 'true',
  isProd: process.env.NODE_ENV === 'production',
  // The website(s) allowed to call this API from a browser, comma separated
  // (e.g. https://daawat.vercel.app). Empty = any site (fine for local development).
  clientUrls: (process.env.CLIENT_URL || '').split(',').map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean),
};

if (config.isProd && config.jwtSecret === DEV_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}
