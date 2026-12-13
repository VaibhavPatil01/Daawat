// How many button-triggered API calls are running. <BusyOverlay /> shows a spinner while this is above 0.
let count = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(count));

export function startBusy() {
  count += 1;
  emit();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    count -= 1;
    emit();
  };
}

export function onBusy(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
