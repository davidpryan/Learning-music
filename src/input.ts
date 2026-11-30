// One event bus for all three inputs: on-screen keyboard, microphone and MIDI.
import { busyUntil, ac, setMicActive, resetAudio, isIOS } from './audio';
import { CFG } from './config';

export type Source = 'screen' | 'mic' | 'midi';
/** `vel` is the MIDI key velocity, 1 to 127, when the source reports one. */
export interface NoteEv { midi: number; t: number; source: Source; cents?: number; vel?: number }
export interface NoteOffEv { midi: number; t: number; source: Source }
export interface ControlEv { cc: number; value: number; t: number }
export interface TapEv { t: number; source: Source }
const noteSubs = new Set<(e: NoteEv) => void>(), tapSubs = new Set<(e: TapEv) => void>(), offSubs = new Set<(e: NoteOffEv) => void>(), ccSubs = new Set<(e: ControlEv) => void>();
/** Key releases (so held lengths and legato can be graded) and controllers such as the sustain pedal (CC 64). */
export const onNoteOff = (cb: (e: NoteOffEv) => void) => { offSubs.add(cb); return () => { offSubs.delete(cb); }; };
export const onControl = (cb: (e: ControlEv) => void) => { ccSubs.add(cb); return () => { ccSubs.delete(cb); }; };
export const emitNoteOff = (midi: number, source: Source, t = performance.now()) => offSubs.forEach((f) => f({ midi, t, source }));
/** Keys held down right now on the MIDI keyboard. */
export const midiHeld = new Set<number>();
export const onNote = (cb: (e: NoteEv) => void) => { noteSubs.add(cb); return () => { noteSubs.delete(cb); }; };
export const onTap = (cb: (e: TapEv) => void) => { tapSubs.add(cb); return () => { tapSubs.delete(cb); }; };
export function emitNote(midi: number, source: Source, cents?: number, t = performance.now(), vel?: number) {
  const e = { midi, t, source, cents, vel }; noteSubs.forEach((f) => f(e)); tapSubs.forEach((f) => f({ t, source }));
}
export function emitTap(source: Source, t = performance.now()) { tapSubs.forEach((f) => f({ t, source })); }

// ---------- MIDI ----------
export const midiState = { supported: typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator, ready: false, devices: [] as string[], error: '' };
const stateSubs = new Set<() => void>();
export const onInputState = (cb: () => void) => { stateSubs.add(cb); return () => { stateSubs.delete(cb); }; };
const bump = () => stateSubs.forEach((f) => f());
export async function initMidi(): Promise<boolean> {
  if (!midiState.supported) {
    // No browser on iPhone or iPad has Web MIDI (they all run on Safari's engine), so say what does work.
    midiState.error = isIOS() ? 'iPhone and iPad browsers cannot use MIDI. To play from a MIDI keyboard, open this app in the free "MIDIWeb Browser" app from the App Store. The microphone and on-screen keys work here.' : 'This browser does not support Web MIDI. Chrome, Edge and Firefox on a computer or Android do.';
    bump(); return false;
  }
  try {
    const access: any = await (navigator as any).requestMIDIAccess();
    const wire = () => {
      midiState.devices = [];
      access.inputs.forEach((inp: any) => {
        midiState.devices.push(inp.name || 'MIDI device');
        inp.onmidimessage = (m: any) => {
          const [st, note, vel] = m.data; const cmd = st & 0xf0;
          // the message's own time stamp is on the same clock as performance.now(), and more exact than the moment it is handled
          const t = typeof m.timeStamp === 'number' && m.timeStamp > 0 ? m.timeStamp : performance.now();
          if (cmd === 0x90 && vel > 0) { midiHeld.add(note); emitNote(note, 'midi', undefined, t, vel); }
          else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) { midiHeld.delete(note); emitNoteOff(note, 'midi', t); }
          else if (cmd === 0xb0) ccSubs.forEach((f) => f({ cc: note, value: vel, t }));
        };
      });
      bump();
    };
    access.onstatechange = wire; wire();
    midiState.ready = true; midiState.error = ''; bump(); return true;
  } catch (e: any) { midiState.error = 'MIDI access was refused or is unavailable here.'; bump(); return false; }
}

// ---------- Microphone ----------
export const micState = { on: false, error: '', note: null as number | null, cents: 0, level: 0, gate: 0.012 };
let micStream: MediaStream | null = null, micTimer: any = null, bigAn: AnalyserNode | null = null;
const onsetSubs = new Set<(t: number) => void>();
/**
 * Note onsets heard by the microphone (a sharp rise in energy below about 1 kHz, so the high metronome click is mostly
 * ignored). Used by the chord check, which then looks at the sound just after the onset. `t` is on performance.now().
 */
export const onMicOnset = (cb: (t: number) => void) => { onsetSubs.add(cb); return () => { onsetSubs.delete(cb); }; };
/** The most recent `ms` milliseconds from the microphone (at most 8192 samples, at least 256), or null when it is off. */
export function micFrame(ms = 1000): { buf: Float32Array; sr: number } | null {
  if (!bigAn || !micState.on) return null;
  const sr = bigAn.context.sampleRate, n = Math.round((ms * sr) / 1000);
  const all = new Float32Array(bigAn.fftSize); bigAn.getFloatTimeDomainData(all);
  return { buf: all.subarray(Math.max(0, all.length - Math.max(256, Math.min(n, all.length)))), sr };
}
/** YIN-style pitch detection. Returns Hz or null. Exported for tests. */
export function detectPitch(buf: Float32Array, sr: number, fmin = 70, fmax = 1200): number | null {
  const n = buf.length, half = Math.floor(n / 2);
  const tauMin = Math.max(2, Math.floor(sr / fmax)), tauMax = Math.min(half - 1, Math.floor(sr / fmin));
  const d = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1; tau++) { let s = 0; for (let i = 0; i < half; i++) { const x = buf[i] - buf[i + tau]; s += x * x; } d[tau] = s; }
  let run = 0; const c = new Float32Array(tauMax + 2); c[0] = 1;
  for (let tau = 1; tau <= tauMax + 1; tau++) { run += d[tau]; c[tau] = run ? (d[tau] * tau) / run : 1; }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) if (c[t] < 0.12) { while (t + 1 <= tauMax && c[t + 1] < c[t]) t++; tau = t; break; }
  if (tau < 0) return null;
  const a = c[tau - 1], b = c[tau], cc = c[tau + 1], den = a - 2 * b + cc;
  const shift = den ? (0.5 * (a - cc)) / den : 0;
  return sr / (tau + shift);
}
export async function startMic(): Promise<boolean> {
  if (micState.on) return true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
    setMicActive(true);
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as any });
    if (isIOS()) resetAudio();
    const c = ac(), src = c.createMediaStreamSource(micStream), an = c.createAnalyser();
    an.fftSize = 2048; src.connect(an);
    // for the chord check: a longer window of the raw signal, and a low-passed copy to find onsets in
    bigAn = c.createAnalyser(); bigAn.fftSize = 8192; src.connect(bigAn);
    const lp1 = c.createBiquadFilter(), lp2 = c.createBiquadFilter(), lowAn = c.createAnalyser();
    lp1.type = lp2.type = 'lowpass'; lp1.frequency.value = lp2.frequency.value = 1000; lowAn.fftSize = 1024;
    src.connect(lp1); lp1.connect(lp2); lp2.connect(lowAn);
    const buf = new Float32Array(an.fftSize), lowBuf = new Float32Array(lowAn.fftSize), lowHist: number[] = [];
    let cand = -1, candSince = 0, emitted = -1, lastRms = 0, lastTap = 0, quietSince = 0, lastOnset = 0, holdHist = 0;
    micTimer = setInterval(() => {
      if (c.state !== 'running') { c.resume().catch(() => {}); return; }
      an.getFloatTimeDomainData(buf);
      let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length), t = performance.now();
      micState.level = rms;
      if (onsetSubs.size) {
        lowAn.getFloatTimeDomainData(lowBuf);
        let ls = 0; for (let i = 0; i < lowBuf.length; i++) ls += lowBuf[i] * lowBuf[i];
        const lr = Math.sqrt(ls / lowBuf.length), before = lowHist.length ? Math.min(...lowHist) : 0;
        if (holdHist > 0) holdHist--; else { lowHist.push(lr); if (lowHist.length > 4) lowHist.shift(); }
        // the same stretch unfiltered: a metronome click is mostly above 1 kHz, a piano chord mostly below
        let fs = 0; for (let i = buf.length - lowBuf.length; i < buf.length; i++) fs += buf[i] * buf[i];
        const low = lr / Math.max(1e-9, Math.sqrt(fs / lowBuf.length));
        if (c.currentTime >= busyUntil && lr > micState.gate * 1.5 && lr > before * 1.8 && low > 0.9 && t - lastOnset > 100) {
          // an attack can straddle two readings: start the history again after it, so its second half is not a new onset
          lastOnset = t; lowHist.length = 0; holdHist = 2; onsetSubs.forEach((f) => f(t - 25));
        }
      }
      if (c.currentTime < busyUntil) { cand = -1; emitted = -1; lastRms = rms; return; }
      // claps / taps: a sharp rise above the gate
      if (rms > micState.gate * 4 && rms > lastRms * 2.2 && t - lastTap > 120) { lastTap = t; emitTap('mic', t - 30); }
      if (rms < micState.gate) {
        if (!quietSince) quietSince = t;
        if (t - quietSince > 60) { cand = -1; emitted = -1; micState.note = null; }
      } else {
        quietSince = 0;
        const hz = detectPitch(buf, c.sampleRate);
        if (hz) {
          const mf = 69 + 12 * Math.log2(hz / 440), m = Math.round(mf), cents = (mf - m) * 100;
          micState.note = m; micState.cents = cents;
          const reattack = rms > lastRms * 2.5 && m === emitted;
          if (m !== cand || reattack) { cand = m; candSince = t; if (reattack) emitted = -1; }
          else if (Math.abs(cents) <= CFG.micCents && t - candSince >= CFG.micStableMs && emitted !== m) { emitted = m; emitNote(m, 'mic', cents, candSince); }
        }
      }
      lastRms = rms; bump();
    }, 25);
    micState.on = true; micState.error = ''; bump(); return true;
  } catch (e: any) {
    setMicActive(false);
    micState.error = e?.name === 'NotAllowedError' ? 'Microphone permission was refused. Allow it in your browser\'s site settings, then try again.' : e?.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'The microphone is not available here (blocked by this page or browser).';
    micState.on = false; bump(); return false;
  }
}
export function stopMic() {
  if (micTimer) clearInterval(micTimer); micTimer = null;
  const was = micState.on || !!micStream;
  micStream?.getTracks().forEach((t) => t.stop()); micStream = null; bigAn = null; micState.on = false; micState.note = null; micState.level = 0;
  setMicActive(false);
  if (was && isIOS()) resetAudio(); // back to the normal speaker route
  bump();
}
// A page in the background should not keep listening.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden && micState.on) stopMic(); });
/** Sample room noise for a moment and set the gate just above it. */
export async function calibrateGate(ms = 1500): Promise<number> {
  const t0 = performance.now(); let peak = 0;
  await new Promise<void>((res) => { const id = setInterval(() => { peak = Math.max(peak, micState.level); if (performance.now() - t0 > ms) { clearInterval(id); res(); } }, 25); });
  micState.gate = Math.min(0.08, Math.max(0.008, peak * 2.2)); return micState.gate;
}
