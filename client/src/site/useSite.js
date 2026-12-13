import { useEffect, useState } from 'react';
import { api } from '../lib/api';

// The public website data (restaurant, categories, dishes). One request is shared by every page,
// so going from Home to Menu and back does not load it again.
let cache = null;

export function useSite() {
  const [state, setState] = useState(() => ({ site: cache?.data || null, failed: false }));
  useEffect(() => {
    if (!cache) {
      const entry = { data: null };
      entry.promise = api('/public/site').then((d) => (entry.data = d));
      entry.promise.catch(() => { if (cache === entry) cache = null; }); // let the next visit try again
      cache = entry;
    }
    let alive = true;
    cache.promise
      .then((d) => alive && setState({ site: d, failed: false }))
      .catch(() => alive && setState({ site: null, failed: true }));
    return () => { alive = false; };
  }, []);
  return state;
}
