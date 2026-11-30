// Sound: a sampled piano (with a synthesised fallback), other Web Audio voices, the metronome click and simple drums.
import { freq } from './music';

export type Timbre = 'piano' | 'guitar' | 'strings' | 'sine' | 'epiano' | 'pad' | 'pluck';
/** Extra voices that ear exercises may use when "vary the sound" is on (off by default; everything else stays piano). */
export const EAR_TIMBRES: Timbre[] = ['epiano', 'pad', 'pluck'];
/** The sound for one ear question: the chosen instrument, or with variety on, sometimes one of the extra voices. */
export function earTimbre(base: Timbre, vary: boolean, r: () => number = Math.random): Timbre {
  if (!vary) return base;
  const all = [base, ...EAR_TIMBRES]; return all[Math.floor(r() * all.length) % all.length];
}
let ctx: AudioContext | null = null, master: GainNode, metGain: GainNode;
let vol = 0.8, metVol = 0.7, sfxOn = true;
const live = new Set<AudioScheduledSourceNode>();
/** Audio-clock time until which the app itself is sounding a prompt (the mic ignores input until then). */
export let busyUntil = 0;

export function ac(): AudioContext {
  if (!ctx) {
    const C = (window as any).AudioContext || (window as any).webkitAudioContext;
    ctx = new C() as AudioContext;
    master = ctx.createGain(); master.gain.value = vol;
    // Compress, then add make-up gain: single notes come out clearly on small speakers and chords do not clip.
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    const makeup = ctx.createGain(); makeup.gain.value = 1.8;
    master.connect(comp); comp.connect(makeup); makeup.connect(ctx.destination);
    metGain = ctx.createGain(); metGain.gain.value = metVol; metGain.connect(ctx.destination);
  }
  // 'suspended' before the first tap; iOS also uses 'interrupted' after a call, a tab switch or a microphone change
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
export const now = () => ac().currentTime;
/** Where other sound sources (the teaching synth) plug in, so they share the volume setting and the limiter. */
export const synthOut = (): AudioNode => { ac(); return master; };
/** Called by stopAll, so anything else making sound stops with it. */
export const stopHooks: (() => void)[] = [];

// ---- getting sound out on phones ----
// 1. Browsers only start audio from a tap, so every tap, click and key press makes sure the context is running.
// 2. On iPhone and iPad, Web Audio obeys the ring/silent switch unless the page counts as media playback.
//    Newer Safari lets us say so directly; older Safari needs a silent <audio> element playing alongside.
let silentEl: HTMLAudioElement | null = null, micActive = false;
export const isIOS = () => typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
function applySession() {
  // 'playback' ignores the silent switch but cannot record; 'play-and-record' is needed while the microphone is on.
  try { const s = (navigator as any).audioSession; if (s) { const want = micActive ? 'play-and-record' : 'playback'; if (s.type !== want) s.type = want; return true; } } catch { /* unsupported */ }
  return false;
}
/** Tell the audio system whether the microphone is in use, so playback keeps coming out of the speaker. */
export function setMicActive(on: boolean) { micActive = on; applySession(); }
/**
 * Start again with a fresh audio context. On iPhone and iPad, turning the microphone on or off changes the
 * audio hardware underneath a running context, which can leave it silent; a new context picks up the new route.
 */
export function resetAudio() {
  if (!ctx) return;
  live.clear(); busyUntil = 0;
  try { ctx.close().catch(() => {}); } catch { /* already closed */ }
  ctx = null;
}
function silentWavUrl(): string {
  const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
export function unlockAudio() {
  try {
    const c = ac(); if (c.state !== 'running') c.resume().catch(() => {});
    loadPiano();
    if (applySession()) return;
    if (!isIOS() || micActive) return;
    if (!silentEl) { silentEl = new Audio(silentWavUrl()); silentEl.loop = true; silentEl.setAttribute('playsinline', ''); }
    if (silentEl.paused) silentEl.play().catch(() => {});
  } catch { /* no audio available */ }
}
export function installAudioUnlock() {
  ['touchend', 'pointerup', 'click', 'keydown'].forEach((e) => window.addEventListener(e, unlockAudio, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) silentEl?.pause(); else if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
}
/** 'running' when sound can play. */
export const audioState = () => (ctx ? ctx.state : 'not started');
export function setVolumes(v: number, m: number, fx = true) { vol = v; metVol = m; sfxOn = fx; if (ctx) { master.gain.value = v; metGain.gain.value = m; } }
// ---------- sampled piano ----------
// 21 recorded notes of a Yamaha C5 grand (every minor third, C2 to C7) from the Salamander Grand Piano by Alexander Holm,
// CC BY 3.0, via the Tone.js audio repository; shortened to 4 to 6 seconds, mixed to mono. Notes in between are the
// nearest sample played slightly faster or slower. Until the files have loaded, or if they cannot be fetched, the
// built-in synthesised piano plays instead, so sound never depends on the download.
const SAMPLE_NAMES = ['C', 'Eb', 'Gb', 'A'];
const samples = new Map<number, { buf: AudioBuffer; off: number; gain: number }>();
let sampleLoad: Promise<void> | null = null;
export const pianoState = () => (samples.size >= 21 ? 'sampled' : sampleLoad ? 'loading' : 'synth');
export function loadPiano(): Promise<void> {
  if (sampleLoad) return sampleLoad;
  const c = ac(), jobs: Promise<void>[] = [];
  for (let o = 2; o <= 7; o++) SAMPLE_NAMES.forEach((n, i) => {
    if (o === 7 && i > 0) return;
    const m = 12 * (o + 1) + i * 3;
    jobs.push(fetch(new URL(`piano/${n}${o}.mp3`, document.baseURI).href).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then((ab) => new Promise<AudioBuffer>((res, rej) => { const pr = c.decodeAudioData(ab, res, rej) as any; if (pr?.then) pr.then(res, rej); }))
      .then((buf) => {
        // mp3 files start with a few milliseconds of silence; skip it so notes land exactly on the beat
        const d = buf.getChannelData(0); let peak = 0; for (let k = 0; k < d.length; k += 4) peak = Math.max(peak, Math.abs(d[k]));
        let first = 0; while (first < d.length && Math.abs(d[first]) < peak * 0.02) first++;
        samples.set(m, { buf, off: Math.max(0, first / buf.sampleRate - 0.002), gain: peak > 0 ? 0.9 / peak : 1 });
      }));
  });
  sampleLoad = Promise.all(jobs).then(() => undefined).catch(() => { samples.clear(); });
  return sampleLoad;
}
function sampleFor(m: number) {
  if (samples.size < 21) return null;
  const base = Math.max(36, Math.min(96, 36 + Math.round((m - 36) / 3) * 3)), sm = samples.get(base);
  return sm && Math.abs(m - base) <= 7 ? { ...sm, rate: Math.pow(2, (m - base) / 12) } : null;
}

const plucks = new Map<string, AudioBuffer>();
function pluckBuf(c: BaseAudioContext, m: number): AudioBuffer {
  const key = `${m}@${c.sampleRate}`, hit = plucks.get(key); if (hit) return hit;
  const sr = c.sampleRate, len = Math.floor(sr * 2.5), buf = c.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const p = sr / freq(m), n = Math.max(2, Math.floor(p)), frac = p - n, line = new Float32Array(n + 1);
  let seed = 12345 + m; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  for (let i = 0; i <= n; i++) line[i] = rnd();
  // a softer pluck: smooth the initial noise a little
  for (let k = 0; k < 2; k++) for (let i = 1; i <= n; i++) line[i] = 0.5 * (line[i] + line[i - 1]);
  const damp = m < 60 ? 0.996 : 0.993;
  let idx = 0, prev = 0, peak = 0;
  for (let i = 0; i < len; i++) {
    const a = line[idx], b = line[(idx + 1) % (n + 1)], out = a + frac * (b - a);
    d[i] = out; peak = Math.max(peak, Math.abs(out));
    line[idx] = damp * 0.5 * (out + prev); prev = out; idx = (idx + 1) % (n + 1);
  }
  if (peak > 0) for (let i = 0; i < len; i++) d[i] *= 0.8 / peak;
  plucks.set(key, buf); return buf;
}
function track(n: AudioScheduledSourceNode) { live.add(n); n.onended = () => live.delete(n); }
export function stopAll() { stopHooks.forEach((f) => f()); live.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } }); live.clear(); busyUntil = 0; }

export function playNote(m: number, when = now(), dur = 0.8, timbre: Timbre = 'piano', vel = 0.7, prompt = false, out?: AudioNode) {
  const c = ac(), f = freq(m), g = c.createGain(); g.connect(out ?? master);
  const t0 = Math.max(when, c.currentTime), end = t0 + dur;
  const osc = (type: OscillatorType, mult: number, gain: number, detune = 0) => {
    const o = c.createOscillator(), og = c.createGain();
    o.type = type; o.frequency.value = f * mult; o.detune.value = detune; og.gain.value = gain;
    o.connect(og); track(o); return { o, og };
  };
  let tail = 0.25;
  const smp = timbre === 'piano' ? sampleFor(m) : null;
  if (smp) {
    // Softer notes are a little darker, as on a real piano; at the usual loudness the filter is almost open.
    const src = c.createBufferSource(), lp = c.createBiquadFilter(); src.buffer = smp.buf; src.playbackRate.value = smp.rate;
    lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = Math.min(18000, 2000 * Math.pow(2, Math.max(0, Math.min(1, vel)) * 4));
    src.connect(lp); lp.connect(g); track(src);
    // the damper: a quick fall, then a short tail rather than a cut
    tail = 0.45;
    const level = vel * smp.gain * 1.15;
    g.gain.setValueAtTime(level, t0); g.gain.setValueAtTime(level, end); g.gain.setTargetAtTime(0, end, 0.07);
    src.start(t0, smp.off); src.stop(end + tail + 0.02);
  } else if (timbre === 'piano') {
    // Phone and laptop speakers barely reproduce anything below about 250 Hz, so low notes lean on their
    // upper harmonics: the ear fills in the missing fundamental and still hears the right pitch.
    const low = Math.max(0, Math.min(1, (66 - m) / 24));
    const a = osc('triangle', 1, 0.7), b = osc('sine', 2, 0.22 + 0.4 * low), d = osc('sine', 3, 0.08 + 0.32 * low);
    const hi = [osc('sine', 4, 0.03 + 0.22 * low), osc('sine', 5, 0.12 * low)];
    [a, b, d, ...hi].forEach((x) => x.og.connect(g));
    hi.forEach((x) => { x.o.start(Math.max(when, c.currentTime)); x.o.stop(Math.max(when, c.currentTime) + dur + 0.3); });
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vel, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(vel * 0.35, t0 + 0.35); g.gain.exponentialRampToValueAtTime(vel * 0.12, Math.max(end, t0 + 0.4));
    g.gain.exponentialRampToValueAtTime(0.0008, end + tail);
    [a, b, d].forEach((x) => { x.o.start(t0); x.o.stop(end + tail + 0.02); });
  } else if (timbre === 'guitar') {
    const a = osc('sawtooth', 1, 0.5), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t0); lp.frequency.exponentialRampToValueAtTime(700, t0 + 0.5);
    a.og.connect(lp); lp.connect(g);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vel, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, Math.max(end, t0 + 0.5) + tail);
    a.o.start(t0); a.o.stop(Math.max(end, t0 + 0.5) + tail + 0.02);
  } else if (timbre === 'strings') {
    const a = osc('sawtooth', 1, 0.3, -6), b = osc('sawtooth', 1, 0.3, 6), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1900; a.og.connect(lp); b.og.connect(lp); lp.connect(g);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vel * 0.8, t0 + 0.08); g.gain.setValueAtTime(vel * 0.8, end); g.gain.linearRampToValueAtTime(0, end + 0.18);
    [a, b].forEach((x) => { x.o.start(t0); x.o.stop(end + 0.2); }); tail = 0.2;
  } else if (timbre === 'epiano') {
    // soft electric piano: a sine whose FM brightness fades quickly, leaving a mellow tone
    const car = osc('sine', 1, 0.75), mod = c.createOscillator(), mg = c.createGain(), stopAt = Math.max(end, t0 + 0.3) + 0.3;
    mod.frequency.value = f; mg.gain.setValueAtTime(f * 1.6 * vel, t0); mg.gain.exponentialRampToValueAtTime(f * 0.15, t0 + 0.7);
    mod.connect(mg); mg.connect(car.o.frequency); car.og.connect(g); track(mod);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vel, t0 + 0.005); g.gain.exponentialRampToValueAtTime(vel * 0.3, t0 + 1.6);
    g.gain.setValueAtTime(vel * 0.3, end); g.gain.setTargetAtTime(0, Math.max(end, t0 + 0.01), 0.06);
    car.o.start(t0); mod.start(t0); car.o.stop(stopAt); mod.stop(stopAt); tail = 0.3;
  } else if (timbre === 'pad') {
    // string pad: three slightly detuned saws through a gentle low-pass, slow attack and release
    const vs = [-9, 0, 9].map((dt) => osc('sawtooth', 1, 0.22, dt)), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = Math.min(4000, f * 3 + 500); lp.Q.value = 0.3;
    vs.forEach((v) => v.og.connect(lp)); lp.connect(g);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vel * 0.8, t0 + 0.15); g.gain.setValueAtTime(vel * 0.8, Math.max(end, t0 + 0.15)); g.gain.linearRampToValueAtTime(0, Math.max(end, t0 + 0.15) + 0.4);
    vs.forEach((v) => { v.o.start(t0); v.o.stop(Math.max(end, t0 + 0.15) + 0.42); }); tail = 0.4;
  } else if (timbre === 'pluck') {
    // plucked string (Karplus-Strong), computed once per note and kept
    const src = c.createBufferSource(); src.buffer = pluckBuf(c, m); src.connect(g); track(src);
    g.gain.setValueAtTime(vel * 1.1, t0); g.gain.setValueAtTime(vel * 1.1, end); g.gain.setTargetAtTime(0, end, 0.05);
    src.start(t0); src.stop(end + 0.3); tail = 0.3;
  } else {
    const a = osc('sine', 1, 0.8); a.og.connect(g);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vel, t0 + 0.01); g.gain.setValueAtTime(vel, end); g.gain.linearRampToValueAtTime(0, end + 0.06);
    a.o.start(t0); a.o.stop(end + 0.08); tail = 0.08;
  }
  if (prompt) busyUntil = Math.max(busyUntil, end + 0.15);
}
/** The beat. A short, soft piano note (not a beep): a higher one on the first beat of the bar. Uses the metronome volume. */
export function click(when: number, accent = false) {
  ac();
  // While the microphone listens, the beat moves high and very short so it is not mistaken for a note you played.
  if (micActive) playNote(accent ? 96 : 91, when, 0.03, 'piano', accent ? 0.4 : 0.28, false, metGain);
  else playNote(accent ? 72 : 67, when, 0.09, 'piano', accent ? 0.55 : 0.36, false, metGain);
}
/** Arcade backing, also piano: a low note on the beat, a light high one off it. */
export function drum(when: number, kind: 'kick' | 'hat') {
  if (kind === 'kick') playNote(48, when, 0.1, 'piano', 0.4); else playNote(84, when, 0.05, 'piano', 0.1);
}
/** Short interface sounds: a right answer, a win, a lost life. Off when sound effects are disabled. */
export function sfx(kind: 'ok' | 'win' | 'life') {
  if (!sfxOn) return;
  try {
    const t = now() + 0.01;
    if (kind === 'ok') { playNote(84, t, 0.08, 'piano', 0.3); playNote(88, t + 0.08, 0.14, 'piano', 0.3); }
    else if (kind === 'win') [72, 76, 79, 84].forEach((m, i) => playNote(m, t + i * 0.09, 0.16, 'piano', 0.34));
    else { playNote(64, t, 0.16, 'piano', 0.4); playNote(59, t + 0.14, 0.24, 'piano', 0.4); }
  } catch { /* audio not ready */ }
}
export interface SeqEv { t: number; d: number; midis: number[] } // beats
/** Schedule a sequence; returns its length in seconds. `prompt` mutes the mic while it sounds. */
export function playSeq(evs: SeqEv[], tempo: number, timbre: Timbre = 'piano', delay = 0.05, prompt = true): number {
  // A just-started audio device can swallow the first few hundred milliseconds, so give it a moment.
  const c = ac(), warm = c.currentTime < 0.35 ? 0.35 - c.currentTime : 0;
  delay += warm;
  const spb = 60 / tempo, t0 = c.currentTime + delay; let end = 0;
  for (const e of evs) {
    e.midis.forEach((m) => playNote(m, t0 + e.t * spb, Math.max(0.12, e.d * spb * 0.95), timbre, e.midis.length > 2 ? 0.45 : 0.65, prompt));
    end = Math.max(end, (e.t + e.d) * spb);
  }
  return end + delay;
}
