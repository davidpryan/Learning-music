// The performer grading a two-hand chordal passage by microphone, end to end: the app's sampled piano is fed in as
// the microphone and played in time (once right, once with a wrong and a missing note).
import puppeteer from 'puppeteer-core';
const URL = process.env.APP_URL || 'http://localhost:5173/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails.push(name); };
const page = await browser.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.setViewport({ width: 390, height: 844 });
await page.goto(URL, { waitUntil: 'networkidle0' });
const run = (wrong) => page.evaluate(async (wrong) => {
  // the same React the app uses (Vite adds a version query to its pre-bundled modules)
  // and the same module instances it imports (a dev server that has reloaded a file adds a time query)
  const src = await (await fetch('/src/ui/Perform.tsx')).text(), v = /react\.js\?v=(\w+)/.exec(src)?.[1], url = (f) => new RegExp(`"(/src/${f}(\\?[^"]*)?)"`).exec(src)?.[1] ?? `/src/${f}`;
  const React = (await import(`/node_modules/.vite/deps/react.js?v=${v}`)).default, rdc = await import(`/node_modules/.vite/deps/react-dom_client.js?v=${v}`), createRoot = rdc.createRoot ?? rdc.default.createRoot;
  const audio = await import(url('audio.ts')), input = await import(url('input.ts')), { mk } = await import(url('passage.ts')), { Performer } = await import('/src/ui/Perform.tsx'), store = await import(url('store.ts'));
  store.set((s) => { s.profile.latency.mic = 0; });
  await audio.loadPiano(); const c = audio.ac(); await c.resume();
  if (!window.__bus) {
    const dest = c.createMediaStreamDestination(), bus = c.createGain(); bus.gain.value = 0.5; bus.connect(dest); window.__bus = bus;
    navigator.mediaDevices.getUserMedia = async () => dest.stream;
    if (!(await input.startMic())) return { err: 'mic did not start' };
  }
  input.micState.gate = 0.006;
  const passage = mk('[C4,E4,G4]/2 [F4,A4,C5]/2 | [D4,G4,B4]/2 [C4,E4,G4]/2', { bass: 'C3/2 F3/2 | G2/2 C3/2', tempo: 60 });
  const q = { prompt: 'x', answer: { kind: 'perform', passage, tempo: 60 }, item: 'x', explain: 'x' };
  const host = document.createElement('div'); host.id = 'perf-host'; document.body.prepend(host);
  let done = null; const root = createRoot(host);
  root.render(React.createElement(Performer, { a: q.answer, q, mode: 'mic', scan: 0, tempoOverride: 60, onFinish: (ok, x) => { done = { ok, ...x }; } }));
  await new Promise((r) => setTimeout(r, 400));
  const note = host.innerText.includes('approximate');
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Start now')); btn.click();
  const startA = c.currentTime + 0.25 + 4; // the count-in: one bar of 4/4 at 60
  const chords = [[48, 60, 64, 67], [53, 65, 69, 72], [43, 62, 67, 71], [48, 60, 64, 67]];
  if (wrong) { chords[1] = [53, 65, 70, 72]; chords[3] = [48, 60, 67]; } // B flat for A, then E left out
  chords.forEach((ch, i) => ch.forEach((m) => audio.playNote(m, startA + i * 2, 1.8, 'piano', 0.6, false, window.__bus)));
  const t0 = performance.now(); while (!done && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 200));
  const text = host.innerText; root.unmount(); host.remove();
  return { note, done, text: text.slice(0, 400) };
}, wrong);
const good = await run(false);
if (good.err) check('mic starts', false, good.err);
check('says that mic chord checking is approximate', good.note);
check('a chordal passage played right passes by microphone', good.done?.ok && good.done.pp >= 0.95 && good.done.rp >= 0.9, JSON.stringify(good.done) + ' ' + good.text.replace(/\s+/g, ' ').slice(0, 200));
const bad = await run(true);
check('a wrong and a missing note are marked down', bad.done && bad.done.pp < 0.9 && bad.done.pp >= 0.6, JSON.stringify(bad.done) + ' ' + bad.text.replace(/\s+/g, ' ').slice(0, 200));
check('the result says chords were checked by microphone', /checked by microphone/.test(good.text));
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(fails.length ? `\n${fails.length} FAILED: ${fails.join('; ')}` : '\nALL PASSED');
await browser.close(); process.exit(fails.length ? 1 : 0);
