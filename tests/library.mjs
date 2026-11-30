// Just play: library browse, filter, favourite, open, play at a tempo; import .mxl with a part picker.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const URL = process.env.APP_URL || 'http://localhost:5173/';
const shots = '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails.push(name); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
{ // every library piece draws
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 }); await page.goto(URL, { waitUntil: 'networkidle0' });
  const r = await page.evaluate(async () => {
    const { drawScore, loadNotation } = await import('/src/notation.tsx'); await loadNotation(); const { LIBRARY } = await import('/src/content/library.ts');
    const el = document.createElement('div'); el.style.width = '340px'; document.body.appendChild(el); const bad = [];
    for (const p of LIBRARY) { try { drawScore(el, { passage: p.passage }, 1); if (!el.querySelector('svg')) bad.push(p.id + ': no svg'); } catch (e) { bad.push(p.id + ': ' + e.message); } }
    el.remove(); return { n: LIBRARY.length, bad };
  });
  check(`all ${r.n} library pieces draw`, r.bad.length === 0, r.bad.slice(0, 5).join(' | '));
  await page.close();
}
for (const vp of [{ name: 'iphone', width: 390, height: 844 }, { name: 'duo', width: 540, height: 720 }, { name: 'se', width: 375, height: 667 }]) {
  const page = await browser.newPage(); await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 2 }); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.evaluate(() => { try { indexedDB.deleteDatabase('learning-music'); localStorage.clear(); } catch {} });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  const click = async (text, sel = 'button') => { const ok = await page.evaluate((text, sel) => { const root = document.querySelector('.sheet-bg') ?? document.querySelector('.shell:not([hidden])') ?? document; const b = [...(sel.startsWith('.tabbar') ? document : root).querySelectorAll(sel)].find((x) => x.textContent.trim().includes(text) && !x.disabled); if (b) { b.click(); return true; } return false; }, text, sel); await sleep(300); return ok; };
  const text = () => page.evaluate(() => document.querySelector('.shell:not([hidden])').innerText);
  const shot = (n) => page.screenshot({ path: `${shots}/lib-${vp.name}-${n}.png` });
  await click('Skip setup');
  await click('Play', '.tabbar button');
  check(`${vp.name}: Play tab links to Just play`, await click('Just play'));
  await sleep(300);
  let t = await text();
  check(`${vp.name}: library lists pieces`, /\d+ pieces/.test(t), t.slice(0, 120));
  await shot('list');
  const n0 = await page.evaluate(() => document.querySelectorAll('.shell:not([hidden]) .lib-row').length);
  // filter: level 2
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(1) select', '2'); await sleep(200);
  const n2 = await page.evaluate(() => document.querySelectorAll('.shell:not([hidden]) .lib-row').length);
  check(`${vp.name}: level filter narrows the list`, n2 > 0 && n2 < n0, `${n2} of ${n0}`);
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(1) select', '0');
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(2) select', 'lh'); await sleep(200);
  const lh = await page.evaluate(() => [...document.querySelectorAll('.shell:not([hidden]) .lib-row')].map((r) => r.innerText));
  check(`${vp.name}: hands filter shows left-hand pieces`, lh.length >= 3 && lh.every((x) => /left hand/.test(x)), lh.length + '');
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(2) select', '');
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(3) select', 'Am'); await sleep(200);
  const am = await page.evaluate(() => [...document.querySelectorAll('.shell:not([hidden]) .lib-row')].map((r) => r.innerText));
  check(`${vp.name}: key filter`, am.length > 0 && am.every((x) => /A minor/.test(x)), am.length + '');
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(3) select', '');
  await page.select('.shell:not([hidden]) .lib-filters label:nth-child(4) select', 'carol'); await sleep(200);
  const carols = await page.evaluate(() => document.querySelectorAll('.shell:not([hidden]) .lib-row').length);
  check(`${vp.name}: style filter`, carols > 3 && carols < n0, carols + '');
  await click('Clear');
  await page.type('.shell:not([hidden]) .lib-search', 'burgmuller'); await sleep(250);
  const bm = await page.evaluate(() => [...document.querySelectorAll('.shell:not([hidden]) .lib-row')].map((r) => r.innerText));
  check(`${vp.name}: search matches composers without accents`, bm.length >= 4 && bm.every((x) => /Burgmüller/.test(x)), bm.length + '');
  await page.evaluate(() => { const i = document.querySelector('.shell:not([hidden]) .lib-search'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.type('.shell:not([hidden]) .lib-search', 'ode to joy'); await sleep(250);
  // favourite the first result
  await page.click('.shell:not([hidden]) .lib-row .lib-star'); await sleep(200);
  const favd = await page.evaluate(() => document.querySelector('.shell:not([hidden]) .lib-row .lib-star').getAttribute('aria-pressed'));
  check(`${vp.name}: star marks a favourite`, favd === 'true');
  await click('Clear'); await click('Favourites');
  const fl = await page.evaluate(() => [...document.querySelectorAll('.shell:not([hidden]) .lib-row')].map((r) => r.innerText));
  check(`${vp.name}: favourites filter`, fl.length === 1 && /Ode to Joy/.test(fl[0]), fl.join('|'));
  const saved = await page.evaluate(async () => { const { get } = await import('/src/store.ts'); return get().profile.favPieces; });
  check(`${vp.name}: favourite saved in the profile`, Array.isArray(saved) && saved.length === 1, JSON.stringify(saved));
  await click('Favourites');
  // open a two-hand piece
  await page.type('.shell:not([hidden]) .lib-search', 'minuet in g, bwv'); await sleep(250);
  await page.click('.shell:not([hidden]) .lib-row .node'); await sleep(700);
  t = await text();
  check(`${vp.name}: piece page shows tempo, hands and the score`, /Tempo/.test(t) && /Right hand/.test(t) && !!(await page.$('.shell:not([hidden]) svg')), t.slice(0, 160));
  await shot('piece');
  await page.click('.shell:not([hidden]) button[aria-label=Faster]'); await page.click('.shell:not([hidden]) button[aria-label=Faster]'); await sleep(200);
  t = await text();
  check(`${vp.name}: tempo changes`, /108 bpm/.test(t), (t.match(/\d+ bpm/) || [''])[0]);
  await click('Right hand', '.seg button');
  t = await text(); check(`${vp.name}: one hand with the other played along`, /plays the other hand/.test(t));
  const attempts0 = await page.evaluate(async () => { const { get } = await import('/src/store.ts'); return [get().attempts.length, Object.keys(get().tempo).length, Object.keys(get().skills).length]; });
  await click('Play', '.btn.primary'); await sleep(500);
  t = await text();
  check(`${vp.name}: Play opens the performer at the chosen tempo`, /108 bpm/.test(t) && !!(await page.$('.shell:not([hidden]) .kb')), t.slice(0, 200));
  await shot('play');
  // run it to the end quickly: start now, then wait past the end is long; instead stop and check nothing recorded
  await click('Start now'); await sleep(1500); await click('Stop'); await sleep(300);
  const attempts1 = await page.evaluate(async () => { const { get } = await import('/src/store.ts'); return [get().attempts.length, Object.keys(get().tempo).length, Object.keys(get().skills).length]; });
  check(`${vp.name}: nothing recorded to skills or tempo`, JSON.stringify(attempts0) === JSON.stringify(attempts1), JSON.stringify([attempts0, attempts1]));
  // layout: no horizontal overflow
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${vp.name}: no sideways scrolling`, over <= 1, over + 'px');
  await page.click('.shell:not([hidden]) .topbar .iconbtn'); await sleep(300); // back to setup
  await page.click('.shell:not([hidden]) .topbar .iconbtn'); await sleep(500); // back to list
  t = await text(); check(`${vp.name}: back returns to the list`, /Search titles/.test(await page.evaluate(() => document.querySelector('.shell:not([hidden]) .lib-search')?.placeholder ?? '')), t.slice(0, 80));
  check(`${vp.name}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  if (vp.name === 'iphone') {
    // import a compressed .mxl with two parts and pick the second
    const { zipSync, strToU8 } = await import('fflate');
    const note = (s, o, d) => `<note><pitch><step>${s}</step><octave>${o}</octave></pitch><duration>${d}</duration></note>`;
    const xml = `<?xml version="1.0"?><score-partwise><work><work-title>Two Parts</work-title></work><part-list><score-part id="P1"><part-name>Flute</part-name></score-part><score-part id="P2"><part-name>Cello</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${note('E', 5, 4)}</measure></part><part id="P2"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>${note('C', 3, 2)}${note('G', 2, 2)}</measure></part></score-partwise>`;
    const zip = zipSync({ 'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="s.xml"/></rootfiles></container>'), 's.xml': strToU8(xml) });
    fs.writeFileSync('/tmp/lm-two.mxl', zip);
    const input = await page.$('.shell:not([hidden]) input[type=file]');
    await input.uploadFile('/tmp/lm-two.mxl'); await sleep(600);
    const sheet = await page.evaluate(() => document.querySelector('.sheet')?.innerText ?? '');
    check('import: a score with several parts asks which part', /Which part/.test(sheet) && /Cello/.test(sheet), sheet.slice(0, 100));
    await shot('parts');
    await page.evaluate(() => { [...document.querySelectorAll('.sheet label')].find((l) => /Cello/.test(l.textContent)).querySelector('input').click(); }); await sleep(150);
    await click('Import this part'); await sleep(300);
    t = await text();
    check('import: the chosen part is imported', /Imported "Two Parts", part: Cello/.test(t), t.match(/Imported[^\n]*/)?.[0]);
    const up = await page.evaluate(async () => { const { get } = await import('/src/store.ts'); const u = get().userPieces[0]; return u && JSON.parse(u.xml).staves[0].clef; });
    check('import: cello part comes in on the bass staff', up === 'bass', up);
    await page.evaluate(() => { [...document.querySelectorAll('.shell:not([hidden]) .card.line')].find((c) => /Two Parts/.test(c.textContent)).querySelector('button').click(); }); await sleep(600);
    t = await text(); check('import: your piece opens in Just play', /Two Parts/.test(t) && /Tempo/.test(t), t.slice(0, 80));
    await shot('userpiece');
  }
  await page.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASSED'); process.exit(fails.length ? 1 : 0);
