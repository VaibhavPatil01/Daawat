import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { Restaurant } from './models.js';
import { findTable } from './orderService.js';

let io;

// Rooms:
//   staff:<restaurantId>  every logged-in staff screen of a restaurant
//   table:<tableId>       every customer phone sitting at that table
//   menu:<restaurantId>   every customer phone of that restaurant (live sold-out updates)
export function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: config.clientUrls.length ? config.clientUrls : true } });

  io.on('connection', (socket) => {
    socket.on('staff:join', (token, ack) => {
      try {
        const payload = jwt.verify(token, config.jwtSecret);
        socket.join(`staff:${payload.rid}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false });
      }
    });

    socket.on('table:join', async ({ slug, code } = {}, ack) => {
      try {
        const restaurant = await Restaurant.findOne({ slug: String(slug) }, '_id');
        const table = restaurant && (await findTable(restaurant._id, code));
        if (!table) return ack?.({ ok: false });
        socket.join(`table:${table._id}`);
        socket.join(`menu:${restaurant._id}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false });
      }
    });
  });
}

export const emit = {
  staff: (restaurantId, event, data) => io?.to(`staff:${restaurantId}`).emit(event, data),
  table: (tableId, event, data) => io?.to(`table:${tableId}`).emit(event, data),
  menu: (restaurantId, event, data) => io?.to(`menu:${restaurantId}`).emit(event, data),
};
