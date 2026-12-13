import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL } from './api';

let socket;
export function getSocket() {
  // Same server as the API (see API_URL): the backend runs separately from the website in production.
  socket ||= io(API_URL || undefined, { transports: ['websocket', 'polling'] });
  return socket;
}

/**
 * Joins a room (again after every reconnect, since rooms are lost on disconnect)
 * and listens to events. `handlers` may change on every render without re-subscribing.
 */
export function useSocket(join, handlers, deps = []) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const s = getSocket();
    const doJoin = () => join?.(s);
    if (s.connected) doJoin();
    s.on('connect', doJoin);
    const names = Object.keys(ref.current);
    const listeners = names.map((name) => [name, (...args) => ref.current[name]?.(...args)]);
    for (const [name, fn] of listeners) s.on(name, fn);
    return () => {
      s.off('connect', doJoin);
      for (const [name, fn] of listeners) s.off(name, fn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function useConnected() {
  const [connected, setConnected] = useState(() => getSocket().connected);
  useEffect(() => {
    const s = getSocket();
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    s.on('connect', on);
    s.on('disconnect', off);
    return () => {
      s.off('connect', on);
      s.off('disconnect', off);
    };
  }, []);
  return connected;
}
