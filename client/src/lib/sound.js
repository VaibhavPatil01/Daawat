// Sounds are synthesised, so there are no audio files to ship or fail to load.
// Browsers only allow audio after a tap, so the staff screen calls unlockAudio() on one.
let ctx;

export function unlockAudio() {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx.state !== 'closed';
}

export const audioReady = () => ctx?.state === 'running';

function tone(freq, start, duration, { type = 'sine', gain = 0.2 } = {}) {
  const t = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

/** A bright three-note bell, loud enough to cut through a kitchen. */
export function playNewOrder() {
  if (!audioReady()) return;
  [880, 1175, 1568].forEach((f, i) => {
    tone(f, i * 0.14, 0.9, { type: 'triangle', gain: 0.22 });
    tone(f * 2, i * 0.14, 0.4, { gain: 0.05 });
  });
}

/** A softer double ding for "table 4 is calling". */
export function playRequest() {
  if (!audioReady()) return;
  tone(1046, 0, 0.5, { gain: 0.18 });
  tone(1046, 0.22, 0.7, { gain: 0.18 });
}
