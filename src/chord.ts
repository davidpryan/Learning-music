// Score-informed chord check for the microphone. We already know which notes should sound at an onset, so instead of
// transcribing freely we ask a narrower question: are THESE pitches present, and is anything else clearly there?
//
// Method (pure functions, no Web Audio, so it can be tested with synthesised signals):
//  1. Magnitude spectrum of a Hann-windowed frame taken just after the onset.
//  2. For each expected note, from the lowest up, look for a peak near each of its first partials. Piano strings are
//     stiff, so partial h sits a little sharp of h x f0 (inharmonicity); each search band widens upward to allow for it.
//  3. Partials that coincide with a partial of a HIGHER expected note are not trusted as evidence (C4 played alone
//     would otherwise "prove" C3's second partial). Once a note is judged, its partials are removed from the spectrum:
//     shared partials only by a smooth estimate from its neighbouring partials, so a note an octave up keeps its share.
//  4. A note is present when its evidence is well above the noise floor and not far below the loudest expected note.
//  5. Whatever is left is scanned for a clearly strong note that was not expected (a wrong note).
// It is approximate: soft inner voices, notes an octave apart and very low notes are the hardest cases.

export interface ChordOpts {
  /** Notes that may legitimately be sounding but are not being checked (held or pedalled notes, a backing part). */
  ignore?: number[];
  /** Evidence must be this many dB above the noise floor. */
  snrDb?: number;
  /** ...and no more than this many dB below the loudest expected note. */
  relDb?: number;
  /** An unexpected note counts as wrong when it is within this many dB of the loudest expected note. */
  extraRelDb?: number;
  /** How far out of tune the piano may be, in cents. */
  tolCents?: number;
}
export interface ChordResult {
  /** One entry per expected note, in the order given. */
  present: boolean[];
  /** Evidence per expected note, in dB relative to the loudest one (0 is the loudest). */
  relDb: number[];
  /** Clearly sounding notes that were not expected (at most 3). */
  extras: number[];
  /** Loudest evidence above the noise floor, in dB. Low means nothing much was heard. */
  snrDb: number;
}

const B_MAX = 0.0012, H = 8, F_MAX = 6000;
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const weight = (h: number) => (h <= 3 ? 1 : h <= 5 ? 0.6 : 0.4);

/** In-place radix-2 FFT. `re` and `im` have a power-of-two length. */
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
/** Magnitude spectrum (Hann window, zero-padded to a power of two, at least 4096 points). */
export function magSpectrum(x: ArrayLike<number>, sr: number): { mag: Float64Array; binHz: number } {
  let n = 4096; while (n < x.length && n < 32768) n <<= 1;
  const len = Math.min(x.length, n), re = new Float64Array(n), im = new Float64Array(n);
  let mean = 0; for (let i = 0; i < len; i++) mean += x[i]; mean /= len || 1;
  for (let i = 0; i < len; i++) re[i] = (x[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1)));
  fft(re, im);
  const mag = new Float64Array(n / 2); for (let k = 0; k < n / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
  return { mag, binHz: sr / n };
}

interface Band { h: number; lo: number; hi: number; fLo: number; fHi: number } // search bins (inclusive), and the band in Hz
function bands(m: number, binHz: number, tolCents: number, nBins: number): Band[] {
  const f0 = hz(m), t = Math.pow(2, tolCents / 1200), out: Band[] = [];
  for (let h = 1; h <= H; h++) {
    const lo = (h * f0) / t, hi = h * f0 * Math.sqrt(1 + B_MAX * h * h) * t;
    if (hi > F_MAX) break;
    // at least one bin either side, so a peak between bins is still caught
    const bl = Math.max(1, Math.floor(lo / binHz - 0.5)), bh = Math.min(nBins - 2, Math.ceil(hi / binHz + 0.5));
    if (bh > bl) out.push({ h, lo: bl, hi: bh, fLo: lo, fHi: hi });
  }
  return out;
}
let BIN = 1; // bin width in Hz of the spectrum being searched (set by checkChord)
/**
 * The largest local maximum whose interpolated frequency lies inside the band. A slope leaking from a neighbouring
 * peak does not count, nor does a neighbour's peak that only falls in the band's rounding to whole bins.
 */
function peakIn(R: Float64Array, b: Band): number {
  let best = 0;
  for (let k = b.lo; k <= b.hi; k++) {
    if (!(R[k] >= R[k - 1] && R[k] >= R[k + 1] && R[k] > best)) continue;
    const a = R[k - 1], c = R[k + 1], den = a - 2 * R[k] + c, f = (k + (den ? (0.5 * (a - c)) / den : 0)) * BIN;
    if (f >= b.fLo - 0.25 * BIN && f <= b.fHi + 0.25 * BIN) best = R[k];
  }
  return best;
}
const overlaps = (a: Band, b: Band) => a.fLo <= b.fHi && b.fLo <= a.fHi;
function wmean(amps: number[], hs: number[]) { let s = 0, w = 0; hs.forEach((h, i) => { s += weight(h) * amps[i]; w += weight(h); }); return w ? s / w : 0; }
/**
 * Remove a peak, or the part of it given by `est`, from the residual spectrum: the band itself plus the skirts of the
 * window's main lobe on either side, but only while they keep falling, so a neighbouring note's peak is left alone.
 */
function remove(R: Float64Array, b: Band, est: number | null, floor: number) {
  if (peakIn(R, b) <= 0) return; // no peak of this note here: leave whatever is there (a neighbour's slope) alone
  let lo = Math.max(b.lo, Math.floor(b.fLo / BIN)), hi = Math.min(b.hi, Math.ceil(b.fHi / BIN));
  for (let i = 0; i < 3 && lo > 1 && R[lo - 1] < R[lo]; i++) lo--;
  for (let i = 0; i < 3 && hi < R.length - 2 && R[hi + 1] < R[hi]; i++) hi++;
  let A = 0; for (let k = lo; k <= hi; k++) A = Math.max(A, R[k]);
  const f = est == null || A <= 0 ? 0 : Math.max(0, (A - est) / A);
  for (let k = lo; k <= hi; k++) R[k] = Math.max(Math.min(R[k], floor), R[k] * f);
}
/** Judge one note against the residual spectrum, then take it out. Returns its evidence. */
function judge(R: Float64Array, bs: Band[], higher: Band[], floor: number, keepBelow: number): number {
  const amps = bs.map((b) => peakIn(R, b)), shared = bs.map((b) => higher.some((o) => overlaps(b, o)));
  const own = bs.map((_, i) => i).filter((i) => !shared[i]);
  const use = own.length >= 2 || (own.length >= 1 && bs.length <= 2) ? own : bs.map((_, i) => i);
  let ev = wmean(use.map((i) => amps[i]), use.map((i) => bs[i].h));
  // a real note shows more than one partial (one stray peak is not enough)
  if (use.length >= 2 && use.filter((i) => amps[i] > floor * 4).length < 2) ev = Math.min(ev, floor);
  // a note that is not there is left alone, so it does not eat into a wrong note played next to it
  if (ev < keepBelow) return ev;
  bs.forEach((b, i) => {
    if (!shared[i]) { remove(R, b, null, floor); return; }
    // a shared partial: estimate this note's share from the nearest partials of its own, assuming levels fall
    // roughly as 1/h, and take the smaller estimate (taking too much would hide the other note). With only one
    // partial of its own to go by, the estimate is shaky, so leave at least half of the peak to the other note.
    const near = own.map((j) => ({ j, d: Math.abs(bs[j].h - b.h) })).sort((x, y) => x.d - y.d).slice(0, 2);
    let est = near.length ? Math.min(...near.map((x) => (amps[x.j] * bs[x.j].h) / b.h)) : amps[i] * 0.5;
    if (own.length < 2) est = Math.min(est, amps[i] * 0.5);
    remove(R, b, est, floor);
  });
  return ev;
}

export function checkChord(x: ArrayLike<number>, sr: number, expected: number[], o: ChordOpts = {}): ChordResult {
  const snrDb = o.snrDb ?? 14, relDb = o.relDb ?? 24, extraRelDb = o.extraRelDb ?? 10, tol = o.tolCents ?? 30;
  const { mag, binHz } = magSpectrum(x, sr), N = mag.length; BIN = binHz;
  const R = Float64Array.from(mag);
  // noise floor: median magnitude between 60 Hz and 5 kHz
  const k0 = Math.ceil(60 / binHz), k1 = Math.min(N - 1, Math.floor(5000 / binHz)), sorted = Array.from(mag.subarray(k0, k1)).sort((a, b) => a - b);
  const floor = Math.max(sorted[Math.floor(sorted.length / 2)] ?? 0, 1e-12);
  const exp = [...new Set(expected)], ign = [...new Set(o.ignore ?? [])].filter((m) => !exp.includes(m));
  const all = [...exp.map((m) => ({ m, check: true })), ...ign.map((m) => ({ m, check: false }))].sort((a, b) => a.m - b.m);
  const bandsOf = new Map(all.map((n) => [n.m, bands(n.m, binHz, tol, N)]));
  const ev = new Map<number, number>(), heard: number[] = [];
  all.forEach((n, i) => {
    const higher = all.slice(i + 1).flatMap((h) => bandsOf.get(h.m)!);
    // held notes are always taken out, however faint: what is left of them must not look like a wrong note
    const e = judge(R, bandsOf.get(n.m)!, higher, floor, n.check ? floor * Math.pow(10, snrDb / 20) : 0);
    if (n.check) ev.set(n.m, e);
    if (e >= floor * Math.pow(10, snrDb / 20)) heard.push(n.m);
  });
  const maxE = Math.max(1e-12, ...ev.values()), loudDb = 20 * Math.log10(maxE / floor);
  const rel = expected.map((m) => 20 * Math.log10(Math.max(ev.get(m) ?? 0, 1e-12) / maxE));
  const present = expected.map((m, i) => 20 * Math.log10(Math.max(ev.get(m) ?? 0, 1e-12) / floor) >= snrDb && rel[i] >= -relDb);
  // wrong notes: the strongest clear note left over, up to three, each removed before looking for the next
  const extras: number[] = [];
  let ref = maxE; // the loudest note heard so far, expected or not
  if (exp.length) {
    const lo = Math.max(21, Math.min(...exp) - 24), hi = Math.min(108, Math.max(...exp) + 12), skip = new Set([...exp, ...ign]);
    for (let round = 0; round < 3; round++) {
      let best = -1, bestE = 0;
      // judge a candidate only on partials that no note already heard shares (those were taken out above)
      const known = heard.flatMap((k) => bandsOf.get(k) ?? bands(k, binHz, tol, N));
      for (let m = lo; m <= hi; m++) {
        if (skip.has(m)) continue;
        const bs = bands(m, binHz, tol, N).slice(0, 6).filter((b) => !known.some((k) => overlaps(b, k))).slice(0, 4); if (bs.length < 1) continue;
        const amps = bs.map((b) => peakIn(R, b));
        // a real note shows its fundamental or its second partial, and at least two partials in all
        if (bs[0].h > 2 || Math.max(amps[0] ?? 0, amps[1] ?? 0) < floor * 4 || amps.filter((a) => a > floor * 3).length < Math.min(2, bs.length)) continue;
        const e = wmean(amps, bs.map((b) => b.h));
        if (e > bestE) { bestE = e; best = m; }
      }
      if (best < 0 || 20 * Math.log10(bestE / ref) < -extraRelDb || 20 * Math.log10(bestE / floor) < snrDb + 6) break;
      extras.push(best); skip.add(best); heard.push(best); ref = Math.max(ref, bestE);
      bands(best, binHz, tol, N).forEach((b) => remove(R, b, null, floor));
    }
  }
  return { present, relDb: rel, extras, snrDb: loudDb };
}

/** Notes that start together, across staves, merged into one chord per moment. Times in whatever unit is given. */
export function groupOnsets(os: { t: number; midis: number[] }[], eps = 1e-3): { t: number; midis: number[] }[] {
  const out: { t: number; midis: number[] }[] = [];
  [...os].sort((a, b) => a.t - b.t).forEach((o) => {
    const last = out[out.length - 1];
    if (last && Math.abs(last.t - o.t) <= eps) o.midis.forEach((m) => { if (!last.midis.includes(m)) last.midis.push(m); });
    else out.push({ t: o.t, midis: [...o.midis] });
  });
  return out;
}
/** Index of the chord whose time is nearest `t` (-1 when there are none). */
export function nearestGroup(groups: { t: number }[], t: number): number {
  let k = -1; groups.forEach((g, i) => { if (k < 0 || Math.abs(g.t - t) < Math.abs(groups[k].t - t)) k = i; });
  return k;
}
