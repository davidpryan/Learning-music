// Mic chord check through the real pipeline: the app's sampled piano is fed in as the "microphone"
// (getUserMedia is replaced by a stream from the audio context), onsets come from input.ts and chord.ts judges them.
import puppeteer from 'puppeteer-core';
const URL = process.env.APP_URL || 'http://localhost:5173/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails.push(name); };
const page = await browser.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL, { waitUntil: 'networkidle0' });
const r = await page.evaluate(async () => {
  const audio = await import('/src/audio.ts'), input = await import('/src/input.ts'), chord = await import('/src/chord.ts');
  await audio.loadPiano(); const c = audio.ac(); await c.resume();
  const dest = c.createMediaStreamDestination(), bus = c.createGain(); bus.gain.value = 0.5; bus.connect(dest);
  // a little room noise
  const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.004;
  const ns = c.createBufferSource(); ns.buffer = nb; ns.loop = true; ns.connect(bus); ns.start();
  navigator.mediaDevices.getUserMedia = async () => dest.stream;
  if (!(await input.startMic())) return { err: 'mic did not start' };
  input.micState.gate = 0.006;
  const plan = [
    { at: 0.6, play: [60, 64, 67], exp: [60, 64, 67] },
    { at: 1.6, play: [65, 69, 72], exp: [65, 69, 72] },
    { at: 2.6, play: [48, 55, 64], exp: [48, 55, 64] },
    { at: 3.6, play: [60, 67], exp: [60, 64, 67] },          // missing E
    { at: 4.6, play: [60, 65, 67], exp: [60, 64, 67] },      // F instead of E
    { at: 5.6, play: [43, 59, 62, 67], exp: [43, 59, 62, 67] },
    { at: 6.6, play: [48, 60], exp: [48, 60] },              // octave
    { at: 7.6, play: [48], exp: [48, 60] },                  // octave, upper missing
    { at: 8.6, play: [57, 60, 64, 69], exp: [57, 60, 64, 69] },
    { at: 9.6, play: [72, 76, 79], exp: [72, 76, 79] },     // higher up
    { at: 10.6, play: [77, 81, 84], exp: [77, 81, 84] },
    { at: 11.6, play: [55, 60, 64], exp: [55, 60, 64], dur: 1.2 },   // legato: each chord still sounds when the next starts
    { at: 12.1, play: [53, 59, 62], exp: [53, 59, 62], dur: 1.2, ignore: [55, 60, 64] },
    { at: 12.6, play: [52, 60, 67], exp: [52, 60, 67], dur: 1.2, ignore: [53, 59, 62] },
  ];
  const t0 = c.currentTime + 0.2, perf0 = performance.now() + 200, seen = [];
  const off = input.onMicOnset((t) => {
    setTimeout(() => {
      const fr = input.micFrame(performance.now() - t - 25), when = (t - perf0) / 1000;
      let k = 0; plan.forEach((p, i) => { if (Math.abs(p.at - when) < Math.abs(plan[k].at - when)) k = i; });
      const res = chord.checkChord(fr.buf, fr.sr, plan[k].exp, { ignore: plan[k].ignore });
      seen.push({ k, when: +when.toFixed(3), present: res.present, extras: res.extras, rel: res.relDb.map((x) => Math.round(x)) });
    }, 150);
  });
  plan.forEach((p) => p.play.forEach((m) => audio.playNote(m, t0 + p.at, p.dur ?? 0.8, 'piano', 0.6, false, bus)));
  await new Promise((res) => setTimeout(res, 14600));
  // the metronome while the mic listens: short, high, quiet notes (as click() plays them) should not count as onsets
  const before = seen.length, t1 = c.currentTime + 0.2;
  for (let i = 0; i < 8; i++) audio.playNote(i % 4 ? 91 : 96, t1 + i * 0.5, 0.03, 'piano', i % 4 ? 0.28 : 0.4, false, bus);
  await new Promise((res) => setTimeout(res, 4600)); off(); input.stopMic();
  return { plan, seen: seen.slice(0, before), clicks: seen.length - before };
});
if (r.err) check('mic starts', false, r.err);
else {
  const byK = (k) => r.seen.filter((s) => s.k === k);
  const timing = r.plan.map((p, k) => byK(k)[0] ? Math.round((byK(k)[0].when - p.at) * 1000) : null);
  check('every chord onset is found, once, close to its time', r.plan.every((p, k) => byK(k).length >= 1 && Math.abs(byK(k)[0].when - p.at) < 0.08) && r.seen.length <= r.plan.length + 1, JSON.stringify({ timing, n: r.seen.length, at: r.seen.map((s) => s.when) }));
  const want = r.plan.map((p) => p.exp.map((m) => p.play.includes(m)));
  const got = r.plan.map((p, k) => byK(k)[0]?.present);
  r.plan.forEach((p, k) => check(`chord ${k + 1} (${p.play.join(' ')} for ${p.exp.join(' ')}) judged right`, JSON.stringify(got[k]) === JSON.stringify(want[k]), JSON.stringify(byK(k)[0])));
  check('the wrong note is named', byK(4)[0]?.extras.includes(65), JSON.stringify(byK(4)[0]));
  check('no wrong notes reported for chords played right', [0, 1, 2, 5, 6, 8, 9, 10, 11, 12, 13].every((k) => (byK(k)[0]?.extras ?? []).length === 0), JSON.stringify(r.seen.map((s) => s.extras)));
}
if (!r.err) check('metronome clicks are not taken for notes', r.clicks <= 1, `${r.clicks} of 8 clicks heard as onsets`);
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(fails.length ? `\n${fails.length} FAILED: ${fails.join('; ')}` : '\nALL PASSED');
await browser.close(); process.exit(fails.length ? 1 : 0);
