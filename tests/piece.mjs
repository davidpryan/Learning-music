// "Your piece" and play-along in the browser: choose a piece, loop a section, Wait for me with real notes, the
// session item, and the screens at phone and folded-Duo sizes. Screenshots go to /tmp/shots/piece-*.png.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const URL = process.env.APP_URL || 'http://localhost:5173/';
const shots = '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(URL, { waitUntil: 'networkidle0' });
const fails = []; const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = async (text, sel = 'button') => { const ok = await page.evaluate((text, sel) => { const root = document.querySelector('.sheet-bg') ?? document.querySelector('.shell:not([hidden])') ?? document; const b = [...(sel.startsWith('.tabbar') ? document : root).querySelectorAll(sel)].find((x) => x.textContent.trim().includes(text) && !x.disabled); if (b) { b.click(); return true; } return false; }, text, sel); await sleep(250); return ok; };
const has = (t) => page.evaluate((t) => (document.querySelector('.sheet-bg') ?? document.querySelector('.shell:not([hidden])') ?? document.body).innerText.includes(t), t);
const shot = (n) => page.screenshot({ path: `${shots}/piece-${n}.png` });
const state = () => page.evaluate(async () => { const { get } = await import('/src/store.ts'); return JSON.parse(JSON.stringify(get())); });

await click('Skip setup');
check('no piece card for a brand-new learner', !(await has('Your piece')));
await page.evaluate(async () => { const { set } = await import('/src/store.ts'); set((s) => { s.lessons['1.1'] = { passedAt: Date.now(), best: 5 }; }); });
await sleep(300);
const sess0 = await page.evaluate(async () => { const { buildSession } = await import('/src/sched.ts'); const { get } = await import('/src/store.ts'); return buildSession(get()).map((i) => i.kind); });
check('Home offers to choose a piece', await has('Choose a piece to learn')); await shot('01-home-none');
await click('Choose a piece to learn'); check('chooser lists the pieces', await has('Choose a piece you are learning') && await has('Ode to Joy (two hands)')); await shot('02-chooser');
await click('Ode to Joy (two hands)');
const st1 = await state();
check('choosing stores profile.piece', st1.profile.piece?.id === 'ode2' && st1.profile.piece.len === 4, JSON.stringify(st1.profile.piece));
check('overview shows sections and the suggestion', await has('Bars 1–4') && await has('Bars 5–8') && await has('Practise bars 1–4 at')); await shot('03-overview');
const sess1 = await page.evaluate(async () => { const { buildSession } = await import('/src/sched.ts'); const { get } = await import('/src/store.ts'); return buildSession(get()).map((i) => i.kind); });
check('the session gains one piece item and is otherwise unchanged', JSON.stringify(sess1.filter((k) => k !== 'piece')) === JSON.stringify(sess0) && sess1.filter((k) => k === 'piece').length === 1, JSON.stringify([sess0, sess1]));

// 2-bar sections keep the loop short
await click('2 bars'); check('section length switches to 2 bars', (await state()).profile.piece.len === 2 && await has('Bars 7–8'));
await click('Practise bars 1–2'); check('the performer opens on the section', await has('Start now') && await has('Play-along')); await shot('04-performer');
await click('Play-along'); check('play-along sheet opens', await has('You play') && await has('Teacher plays') && await has('Wait for me') && await has('Loop some bars')); await shot('05-sheet');
await click('Right hand'); await click('Chords'); await click('Done');
check('the summary names the options', await has('Right hand · with teacher · loop bars 1–2'));
const skills0 = JSON.stringify((await state()).skills), att0 = (await state()).attempts.length;
await click('Start now');
await page.waitForFunction(() => document.querySelector('.shell:not([hidden]) .perf-status')?.textContent.includes('Pass 1'), { timeout: 15000 }); await shot('06-looping');
await page.waitForFunction(() => document.querySelector('.shell:not([hidden]) .perf-status')?.textContent.includes('Pass 2'), { timeout: 20000 });
check('the loop runs on to a second pass, with the last score shown', await has('last 0%'));
await click('Stop'); await sleep(300);
check('Stop shows the passes', await has('pass') && await has('at ') && await has('Again')); await shot('07-loop-result');
const st2 = await state();
check('the section score was kept', Array.isArray(st2.profile.piece.secs[0]) && st2.profile.piece.secs[0][0] === 0, JSON.stringify(st2.profile.piece));
check('a poor run lowers the working tempo', st2.profile.piece.bpm === st1.profile.piece.bpm - 4, `${st1.profile.piece.bpm} -> ${st2.profile.piece.bpm}`);
check('piece practice records no skill and no attempt', JSON.stringify(st2.skills) === skills0 && st2.attempts.length === att0);

// loop tempo: the app nudges it after each pass; a change by hand starts with the next pass and then the app leaves it alone
{
  const chip = () => page.evaluate(() => document.querySelector('.shell:not([hidden]) .perf-status .chip.accent')?.textContent ?? '');
  // "Pass n" shows once pass n-1 is graded, a moment before pass n is put on the clock
  const passIs = async (n) => { await page.waitForFunction((n) => document.querySelector('.shell:not([hidden]) .perf-status')?.textContent.includes('Pass ' + n), { timeout: 25000 }, n); await sleep(900); };
  const b = st2.profile.piece.bpm;
  await click('Again'); await click('Start now'); await passIs(1);
  check('pass 1 plays at the working tempo', (await chip()) === `${b} bpm`, await chip());
  await passIs(2);
  check('a poor pass slows the very next pass', (await chip()) === `${b - 4} bpm`, await chip());
  await page.click('.shell:not([hidden]) [aria-label="Faster from the next pass"]'); await page.click('.shell:not([hidden]) [aria-label="Faster from the next pass"]'); await sleep(100);
  check('a change by hand waits for the next pass', (await chip()) === `${b - 4}→${b + 4} bpm`, await chip());
  await passIs(3);
  check('the next pass plays at the new tempo', (await chip()) === `${b + 4} bpm`, await chip());
  await passIs(4);
  check('after a change by hand the app no longer nudges', (await chip()) === `${b + 4} bpm`, await chip());
  await click('Stop'); await sleep(300);
  const st3 = await state();
  check('the loop result names the tempos', await has(`from ${b} bpm, last at ${b + 4} bpm`));
  check('the working tempo keeps the nudge made before the change by hand', st3.profile.piece.bpm === b - 4, `${b} -> ${st3.profile.piece.bpm}`);
  // put the piece back as it was, for the checks below
  await page.evaluate(async (piece) => { const { set } = await import('/src/store.ts'); set((s) => { s.profile.piece = piece; }); }, st2.profile.piece);
}

// Wait for me, played with the real notes through the input bus
await click('Sections'); await click('Bars 3–4', '.node');
await click('Play-along'); await click('Right hand'); check('the section is preselected in the sheet', await has('Some bars') || await has('Loop some bars')); await page.evaluate(() => { const g = [...document.querySelectorAll('.sheet [role=group]')].find((x) => x.getAttribute('aria-label') === 'Wait for me'); [...g.querySelectorAll('button')].find((b) => b.textContent === 'On').click(); }); await sleep(200); await click('Done');
await click('Start now'); await sleep(300);
check('Wait for me starts without a count-in', await has('Your turn')); await shot('08-wait');
const notes = await page.evaluate(async () => {
  const { PIECES } = await import('/src/content/pieces.ts'); const { sliceBars } = await import('/src/playalong.ts'); const { onsets } = await import('/src/passage.ts');
  return onsets(sliceBars(PIECES.find((p) => p.id === 'ode2').passage, 2, 3)).filter((o) => o.staff === 0).map((o) => o.midis[0]);
});
await page.evaluate(async (notes) => { const { emitNote } = await import('/src/input.ts'); emitNote(30, 'screen'); for (const m of notes) { emitNote(m, 'screen'); await new Promise((r) => setTimeout(r, 60)); } }, notes);
await sleep(900);
check('Wait for me finishes once every note is played', await has('right first time'), await page.evaluate(() => document.querySelector('.shell:not([hidden])').innerText.slice(0, 300)));
check('one wrong key is counted, the rest right first time', await has(`${notes.length - 1} of ${notes.length} right first time, 1 wrong key`)); await shot('09-wait-result');
await click('Done');

// Home card and the session step
await click('', '.topbar .iconbtn'); await sleep(500);
const card = await page.evaluate(() => [...document.querySelectorAll('.shell:not([hidden]) .card.tap')].map((b) => b.innerText).find((t) => t.includes('Your piece')) ?? '');
check('Home card names the piece, section and tempo', /Your piece: Ode to Joy \(two hands\)\s+Bars 3–4 at 62 bpm/.test(card), card); await shot('10-home-card');
await click("Start today's session");
for (let i = 0; i < 12 && !(await has('Your piece ·')); i++) { if (!(await click('Skip'))) { await click('', '.topbar .iconbtn'); await sleep(400); } }
check('the session includes the piece step', await has('Your piece · Ode to Joy (two hands)') && await has('Done for today')); await shot('11-session');

await click('', '.topbar .iconbtn'); await sleep(500); await click('Your piece:', '.card'); await sleep(300);
// small screens: iPhone SE, the folded Duo cover display, the Duo unfolded on its side
for (const [w, h, n] of [[375, 667, 'se'], [466, 580, 'duo-folded'], [951, 575, 'duo-open']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2 }); await sleep(300);
  await click('Practise'); await sleep(300); await shot(`12-${n}-performer`);
  const fit = await page.evaluate(() => { const root = document.querySelector('.shell:not([hidden])'); const kb = root.querySelector('.kb'), st = root.querySelector('.perf-status'); const r = kb?.getBoundingClientRect(), row = st?.querySelector('.row'); return { kb: !!r && r.bottom <= innerHeight + 1, row: !!row && row.scrollWidth <= row.clientWidth + 1 }; });
  check(`${n}: keys on screen and the status row does not overflow`, fit.kb && fit.row, JSON.stringify(fit));
  await click('Play-along'); await shot(`13-${n}-sheet`);
  const sheetOk = await page.evaluate(() => { const s = document.querySelector('.sheet'); if (!s) return false; const r = s.getBoundingClientRect(); return r.top >= 0 && r.width <= innerWidth; });
  check(`${n}: the play-along sheet fits`, sheetOk); await click('Done'); await click('Sections'); await sleep(200);
}
// play-along in an ordinary exercise: right hand only marks only the right hand, and is not a skill review
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 }); await click('', '.topbar .iconbtn'); await sleep(400);
await click('Practice', '.tabbar button'); await click('Two-hand phrase', '.node'); await click('Start', '.sheet .btn.primary'); await sleep(300);
await click('Play-along'); await click('Right hand'); await click('Done');
const rh = await page.evaluate(async () => { const { onsets } = await import('/src/passage.ts'); return onsets(window.__q.answer.passage).filter((o) => o.staff === 0).length; });
const att1 = (await state()).attempts.length;
await click('Start now');
await page.waitForFunction(() => document.querySelector('.shell:not([hidden])').innerText.includes('missed'), { timeout: 60000 }); await sleep(300); await shot('14-exercise-right-hand');
check('right hand only: only the right hand is marked', await has(`, ${rh} missed`), String(rh));
const st3 = await state(), last = st3.attempts[st3.attempts.length - 1];
check('right hand only: the attempt is kept without a skill', st3.attempts.length === att1 + 1 && last.skill === '', JSON.stringify(last));
check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
console.log(fails.length ? `\n${fails.length} FAILED: ${fails.join('; ')}` : '\nall passed');
process.exit(fails.length ? 1 : 0);
