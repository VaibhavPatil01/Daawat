# Daawat: restaurant website + QR table ordering (backend)

A website and table-ordering system for one restaurant, **Daawat**. Guests scan the QR on their
table (or tap "Order now" on the website and pick their table) and order from their phone; the
kitchen and counter see orders live with a bell; bills are paid at the counter.

**Stack:** MongoDB · Express 5 · Socket.IO · Node 20+. The frontend (React + Vite) is in
[`../client`](../client/README.md).

```
client/   React website, customer menu, staff dashboard   -> deploy on Vercel
server/   API + live updates (Socket.IO), this folder     -> deploy on Render
```

## Run locally

Two terminals:

```bash
# terminal 1: API on http://localhost:5000
cd server
npm install
cp .env.example .env      # then fill in MONGO_URI and the rest
npm run dev

# terminal 2: website on http://localhost:5173
cd client
npm install
npm run dev
```

| What | Where |
|---|---|
| Restaurant website | `/` |
| Order from the website (guest picks the table) | `/order` |
| Customer menu for a table (printed on the QR stands) | `/m/daawat/<table-code>` |
| Staff dashboard | `/admin` (login at `/admin/login`, not linked from the website) |

Demo logins (password `demo1234`; the login page has quick-fill buttons in development):

| Role | Email | Can do |
|---|---|---|
| Super owner | `owner@daawat.demo` | everything, adds owners, edits address/phone/GSTIN |
| Owner | `manager@daawat.demo` | everything except adding owners |
| Staff | `staff@daawat.demo` | live orders, tables, bills, sold-out |

Scripts (in `server/`):

- `npm run seed`: **wipes and recreates** the restaurant's data (menu, tables, demo orders,
  logins) in the database named in `MONGO_URI`. Do not run it against data you want to keep.
- `npm run super-owner -- --email x@y.com --name "Name" --password "secret"`: create the
  restaurant's super owner login for a client.

## Deploy the backend on Render

Vercel is not used for the backend: live orders, the kitchen bell and the customer's order
tracker use Socket.IO, which needs a server that keeps running. Vercel functions stop after
each request.

1. Render → **New → Web Service** → connect the GitHub repo.
2. Settings:
   - **Root Directory:** `server`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. **Environment variables** (see `.env.example`):

   | Key | Value |
   |---|---|
   | `MONGO_URI` | the Atlas connection string (database `daawat`) |
   | `JWT_SECRET` | a long random string |
   | `NODE_ENV` | `production` |
   | `CLIENT_URL` | the Vercel site, e.g. `https://daawat.vercel.app` (no trailing slash) |
   | `RESTAURANT_SLUG` | `daawat` |
   | `TZ_OFFSET_MINUTES` | `330` |
   | `DEMO_MODE` | `true` for client demos, `false` for a real restaurant |

   Render sets `PORT` itself.
4. MongoDB Atlas → **Network Access**: allow `0.0.0.0/0` (Render's free plan has no fixed IP).
5. After deploying, open `https://<your-app>.onrender.com/api/health`: it should show `{"ok":true}`.

Render's free plan sleeps after about 15 minutes without visits; the first request then takes
about a minute. Before a client meeting, open the site a few minutes early.

## Code map

```
src/
  index.js          Express app; also serves ../client/dist if it exists (single-server setup)
  config.js         settings from .env
  models.js         Restaurant, User, Category, MenuItem, Table, Session (one bill), Order, ServiceRequest
  orderService.js   creating orders, bills per phone (several bills can share one table)
  publicRoutes.js   customer endpoints: menu, tables, order, cancel, waiter/water/bill requests
  staffRoutes.js    staff endpoints: live orders, waiter orders, tables, bills, menu, reports, staff
  auth.js           login, JWT, roles (superowner / owner / staff); no public sign-up
  socket.js         rooms: staff:<restaurant>, table:<table>, menu:<restaurant>
  seed.js           demo data
  superOwner.js     creates a super owner login
```

## How ordering works

- **New → In kitchen → Served.** QR orders wait in "New" for staff to accept (unless
  auto-accept is on). Website orders always wait, since nothing proves the guest is at that
  table. Waiter orders go straight to the kitchen.
- **One bill per phone.** Each browser keeps a random id (no login). The same phone always adds
  to its own bill; strangers sharing a big table get separate bills (shown as `3`, `3-B`, `3-C`).
- Prices always come from the database. Each phone can have at most 3 unconfirmed orders, and
  ordering is rate-limited per phone.
