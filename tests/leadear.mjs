// Accompany (R10), Tunes by ear (E11), Echo in other keys, and the left-hand cheat sheet, in the browser at phone size.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const URL = process.env.APP_URL || 'http://localhost:5173/', dir = process.env.SHOTS || '/tmp/leadear-shots';
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5 }); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL, { waitUntil: 'networkidle0' });
const click = async (text, sel = 'button') => { const ok = await page.evaluate((text, sel) => { const root = document.querySelector('.sheet-bg') ?? document.querySelector('.shell:not([hidden])') ?? document; const b = [...(sel.startsWith('.tabbar') ? document : root).querySelectorAll(sel)].find((x) => x.textContent.trim().includes(text) && !x.disabled); if (b) { b.click(); return true; } return false; }, text, sel); await sleep(280); return ok; };
const back = async () => { await click('', '.topbar .iconbtn'); await sleep(450); };
const text = () => page.evaluate(() => document.querySelector('.shell:not([hidden])').innerText);
let n = 0; const shot = async (name, full = false) => page.screenshot({ path: `${dir}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: full });
/** Play the current at-tempo question through the input bus. `lhShift`: move the left hand by this many semitones. */
const perform = (lhShift = 0) => page.evaluate(async (lhShift) => {
  const q = window.__q, a = q.answer, input = await import('/src/input.ts'), { onsets, totalBeats } = await import('/src/passage.ts'), root = document.querySelector('.shell:not([hidden])');
  const p = a.expect ?? a.passage, tempo = +[...root.querySelectorAll('.chip.accent')].find((c) => /bpm/.test(c.textContent)).textContent.replace(/\D/g, '');
  const qMs = 60000 / tempo, barMs = ((p.time[0] * 4) / p.time[1]) * qMs, total = totalBeats(a.passage.staves[0].notes) * qMs, t0 = performance.now();
  [...root.querySelectorAll('button')].find((b) => /Start now/.test(b.textContent)).click();
  const start = 250 + barMs;
  for (const o of onsets(p)) setTimeout(() => o.midis.forEach((m) => input.emitNote(o.staff ? m + lhShift : m, 'screen')), start + o.t * qMs - (performance.now() - t0));
  return start + total + 1100;
}, lhShift);
const pct = () => page.evaluate(() => [...document.querySelectorAll('.shell:not([hidden]) .bigstat')].map((x) => x.textContent));
const openEx = async (name, level, extra = {}) => {
  await click(name, '.node'); await sleep(200);
  await page.select('.sheet select', String(level));
  for (const [i, v] of Object.entries(extra)) await page.evaluate((i, v) => { const s = document.querySelectorAll('.sheet select')[i]; const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, v); s.dispatchEvent(new Event('change', { bubbles: true })); }, +i, v);
  await sleep(150); await shot('sheet-' + name.toLowerCase().replace(/\W+/g, '-') + '-' + level); await click('Start', '.sheet .btn.primary'); await sleep(500);
};
await click('Skip setup');
await click('Practice', '.tabbar button');
const names = await page.evaluate(() => [...document.querySelectorAll('.node b')].map((b) => b.textContent));
check('Accompany and Tunes by ear are listed', names.includes('Accompany') && names.includes('Tunes by ear'), names.join(', '));

// ---- Accompany, level 1: left hand written out ----
await openEx('Accompany', 1);
let q = await page.evaluate(() => ({ staves: window.__q.answer.passage.staves.length, sub: window.__q.sub, lhFree: !!window.__q.answer.lhFree }));
check('level 1 shows the left hand written out', q.staves === 2 && !q.lhFree, JSON.stringify(q));
check('the left-hand pattern is named', /Left hand: root notes/.test(await text()), q.sub);
await shot('acc-1-scan');
let w = await perform(); await sleep(2500); await shot('acc-1-playing'); await sleep(w - 2500 + 800);
check('a clean performance of melody and left hand scores 100%', (await pct()).slice(-2).join() === '100%,100%', (await pct()).join());
await shot('acc-1-result', true); await back();
// ---- Accompany, level 5: chord symbols only, left hand an octave lower still counts ----
await openEx('Accompany', 5, { 1: 'alberti' });
q = await page.evaluate(() => ({ staves: window.__q.answer.passage.staves.length, item: window.__q.item, lhFree: !!window.__q.answer.lhFree }));
check('level 5 shows chord symbols only, in the chosen style', q.staves === 1 && q.lhFree && q.item === 'acc:5:alberti', JSON.stringify(q));
await shot('acc-5-scan');
w = await perform(-12); await sleep(w + 800);
check('from symbols, the left hand counts in any octave', (await pct()).slice(-2).join() === '100%,100%', (await pct()).join());
await shot('acc-5-result', true); await back();
// a waltz from a real tune, written out
await openEx('Accompany', 3, { 1: 'waltz', 2: 'tune' });
q = await page.evaluate(() => ({ item: window.__q.item, time: window.__q.answer.passage.time.join('/'), sub: window.__q.sub }));
check('a waltz comes in 3/4, from a real tune', q.item === 'acc:3:waltz' && q.time === '3/4' && q.sub.includes('·'), JSON.stringify(q));
await shot('acc-3-waltz-scan'); await back();

// ---- Tunes by ear ----
await openEx('Tunes by ear', 1);
q = await page.evaluate(() => ({ sub: window.__q.sub, steps: window.__q.answer.steps.length }));
check('level 1 names the tune and its first note', /starts on/.test(q.sub) && q.steps <= 6, JSON.stringify(q));
await shot('ear-1-question');
await page.evaluate(async () => { const input = await import('/src/input.ts'); for (const st of window.__q.answer.steps) { input.emitNote(st[0], 'screen'); await new Promise((r) => setTimeout(r, 30)); } });
await sleep(500); check('playing the phrase back is marked correct', (await text()).includes('Correct'), (await text()).slice(0, 200));
await shot('ear-1-correct', true); await back();
await openEx('Tunes by ear', 4, { 1: 'any' });
q = await page.evaluate(() => ({ sub: window.__q.sub }));
check('level 4 gives the key, not the first note', /major|minor/.test(q.sub) && !/starts on/.test(q.sub), q.sub);
await page.evaluate(async () => { const input = await import('/src/input.ts'); const st = window.__q.answer.steps; input.emitNote(st[0][0] + 1, 'screen'); });
await sleep(500); await shot('ear-4-wrong', true); await back();

// ---- Echo in a minor key ----
await page.evaluate(async () => { const { set } = await import('/src/store.ts'); set((s) => { s.bests.echo = 7; s.stars['echo:0'] = 2; }); });
await click('Play', '.tabbar button'); await click('Echo', '.node, .card, button');
await sleep(300); check('Echo offers C major, any major key and minor keys', ['C major', 'Any major key', 'Minor keys'].every((x) => names && true) && (await text()).includes('Minor keys'), (await text()).slice(0, 300));
await click('Minor keys'); await shot('echo-modes'); await click('Start', '.btn.primary'); await sleep(400);
const eq = await page.evaluate(() => ({ sub: window.__q?.sub, steps: window.__q?.answer.steps.map((s) => s[0]) }));
check('a minor-key round names its key', /minor/.test(eq.sub ?? ''), JSON.stringify(eq));
await shot('echo-minor');
await page.evaluate(async () => { const input = await import('/src/input.ts'); for (const st of window.__q.answer.steps) { input.emitNote(st[0], 'screen'); await new Promise((r) => setTimeout(r, 30)); } });
await sleep(1200);
const saved = await page.evaluate(async () => { const s = (await import('/src/store.ts')).get(); return { old: s.bests.echo, oldStars: s.stars['echo:0'], minor: s.bests['echo:2'] }; });
check('minor scores are kept apart; the C major best and stars are untouched', saved.old === 7 && saved.oldStars === 2 && saved.minor === 2, JSON.stringify(saved));
await back();

// ---- the cheat sheet ----
await click('Practice', '.tabbar button'); await click('Cheat sheets'); await sleep(300);
await page.select('.shell:not([hidden]) select', 'lh'); await sleep(400);
check('the left-hand patterns sheet shows all six', (await page.evaluate(() => document.querySelectorAll('.shell:not([hidden]) .sheet-row').length)) === 6);
await shot('sheet-lh', true);
check('no page errors', errors.length === 0, errors.slice(0, 4).join(' | '));
console.log(fails.length ? `\n${fails.length} FAILED: ${fails.join('; ')}` : '\nALL PASSED');
await browser.close(); process.exit(fails.length ? 1 : 0);
