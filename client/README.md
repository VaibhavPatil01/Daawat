# Daawat: website, customer menu and staff dashboard (frontend)

React 19 + Vite. Talks to the API in [`../server`](../server/README.md), which also has the full
project notes and demo logins.

## Run locally

Start the server first (`cd server && npm run dev`), then:

```bash
cd client
npm install
npm run dev        # http://localhost:5173 (also on your Wi-Fi IP, for testing on a phone)
```

In development Vite forwards `/api` and `/socket.io` to `http://127.0.0.1:5000`, so no
`.env` is needed.

## Deploy on Vercel

1. Vercel → **Add New → Project** → import the GitHub repo.
2. **Root Directory:** `client`. Vercel reads `vercel.json` (Vite build, output `dist`, and every
   page path such as `/admin` or `/m/daawat/...` served by `index.html`).
3. **Environment Variables:** `VITE_API_URL` = the backend address, e.g.
   `https://daawat-api.onrender.com` (no trailing slash). It is built into the site, so after
   changing it, redeploy.
4. Deploy. Then put the Vercel address in the backend's `CLIENT_URL` on Render.

The QR stands (Admin → QR stands) use the address the dashboard is opened from, so print them
from the live Vercel site, not from `localhost`.

## Where things are

```
src/
  Landing.jsx        restaurant website (home)
  site/              website pages: menu, header/footer
  customer/          ordering screen (from a QR or /order) and its sheets
  admin/             staff dashboard: live orders, tables & bills, menu, QR stands, reports, settings
  lib/               api, socket, i18n + strings.js (en / hi / mr), bill maths, brand
  styles/            base, landing, customer, admin CSS
public/
  brand/             logo and icons
  images/            website photos
```

Rebranding for another restaurant: logo in `public/brand/` (used as a mask, any colour),
palette at the top of `src/styles/base.css`, website text in `src/lib/strings.js` (`l.*` keys),
the customer-menu colour in the restaurant's `brandColor` in the database.
