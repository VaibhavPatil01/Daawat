import express from 'express';
import cors from 'cors';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { Session } from './models.js';
import { config } from './config.js';
import { initSocket } from './socket.js';
import authRoutes, { requireAuth } from './auth.js';
import publicRoutes from './publicRoutes.js';
import staffRoutes from './staffRoutes.js';

const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: config.clientUrls.length ? config.clientUrls : true }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api', requireAuth, staffRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// In production the built React app is served from here, so one process runs everything.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message;
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    status = 400;
    message = Object.values(err.errors || {})[0]?.message || 'Invalid data';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
  }
  if (status >= 500) {
    console.error(err);
    message = 'Kuch gadbad ho gayi. Dobara try karein.';
  }
  res.status(status).json({ error: message });
});

await mongoose.connect(config.mongoUri);
// Bills used to be one per table. Swap the old index for the per-letter / per-phone ones,
// and give bills from before that change their letter.
await Session.syncIndexes();
await Session.updateMany({ letter: { $exists: false } }, { letter: 'A' });
const server = http.createServer(app);
initSocket(server);
// No host given = listen on IPv4 and IPv6, so both "localhost" (::1) and phones on Wi-Fi can reach it.
server.listen(config.port, () => {
  console.log(`Mezbaan API running on http://localhost:${config.port}`);
});
