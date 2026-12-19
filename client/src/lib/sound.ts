import { prefs } from './prefs';

let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (prefs.muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, slideTo?: number) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + start;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export type SoundName = 'grab' | 'drop' | 'snap' | 'win' | 'msg' | 'click';

export function play(name: SoundName) {
  switch (name) {
    case 'grab':
      tone(520, 0, 0.06, 'triangle', 0.05);
      break;
    case 'drop':
      tone(240, 0, 0.08, 'triangle', 0.08, 160);
      break;
    case 'snap':
      tone(660, 0, 0.07, 'sine', 0.12);
      tone(990, 0.06, 0.12, 'sine', 0.1);
      break;
    case 'msg':
      tone(880, 0, 0.08, 'sine', 0.07);
      tone(1320, 0.07, 0.1, 'sine', 0.05);
      break;
    case 'click':
      tone(700, 0, 0.04, 'square', 0.03);
      break;
    case 'win':
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.25, 'triangle', 0.1));
      break;
  }
}
