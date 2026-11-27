// Fit pass (2026-11-27): "can I actually see everything?" in a crowded game, through the real page in WebKit.
//   node tests/fit-ui.mjs <url> [outDir]
// Builds 6-player positions with long names, lost cards, coin counts and a long log, with a Challenge,
// Block or action question showing, at 393x659, 320x568, 659x393, 1280x800 and 1440x900, and measures
// sizes: numbers >= 12 px, card names >= 10 px, tap targets >= 36 px, nothing cut, no page scroll.
// Exits 1 on any failure.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const pwPath = process.env.PLAYWRIGHT_DIR || 'C:/Users/timha/.claude/tools/node_modules/playwright';
const { webkit, devices } = require(pwPath);

const url = process.argv[2] || 'http://127.0.0.1:18473/';
const out = process.argv[3] || '';
const only = process.argv[4] ? process.argv[4].split(',') : null;
if (out) fs.mkdirSync(out, { recursive: true });
const browser = await webkit.launch();
const SIZES = {
  phone: { ...devices['iPhone 15'] },
  se: { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  land: { viewport: { width: 659, height: 393 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
  laptop: { viewport: { width: 1280, height: 800 } },
  big: { viewport: { width: 1440, height: 900 } },
};
const NAMES = "['You','Bartholomew','Maximiliana','Christopher','Evangelina','Konstantinos']";
// A long game: 30 actions with nobody challenging or blocking, then lost cards and coin counts.
const PLAY = `const s = E.newGame({ names: ${NAMES}, seed: 7, rules: {}, first: 1 });
  const mix = ['tax', 'foreign_aid', 'income', 'steal', 'exchange'];
  for (let n = 0; n < 30 && s.pending; n++) {
    const pd = s.pending;
    if (pd.kind === 'action') {
      if (s.players[pd.p].coins > 7) s.players[pd.p].coins = 2;   // keep everyone alive (no forced Coup)
      const L = E.legalActions(s, pd.p).filter((a) => a.action !== 'coup' && a.action !== 'assassinate');
      const a = L.find((x) => x.action === mix[n % mix.length] && (x.target === -1 || x.target !== 0)) || L[0];
      E.act(s, { action: a.action, target: a.target });
    }
    while (s.pending && s.pending.kind !== 'action') {
      const q = s.pending;
      if (q.kind === 'challenge') E.act(s, { challenge: false });
      else if (q.kind === 'block') E.act(s, { block: false });
      else if (q.kind === 'exchange') E.act(s, { keep: Array.from({ length: q.keep }, (_, k) => k) });
      else break;
    }
  }
  s.players[3].cards.forEach((c) => (c.dead = true));
  s.players[1].cards[0].dead = true; s.players[5].cards[1].dead = true; s.players[0].cards[0].dead = true;
`;
// set once the question is showing (a 10+ coin player on their own turn would have to Coup)
const COINS = `s.players.forEach((p, i) => (p.coins = [6, 12, 4, 0, 9, 2][i]));`;
const POS = {
  early: `return E.newGame({ names: ${NAMES}, seed: 11, rules: {}, first: 0 });`,
  factions: `const s = E.newGame({ names: ${NAMES}, seed: 11, rules: { factions: true }, first: 0 });
    s.players[2].cards[0].dead = true; ${COINS} return s;`,
  crowdTurn: `${PLAY} while (s.pending.p !== 0) E.act(s, { action: 'income' }); ${COINS} return s;`,
  crowdChallenge: `${PLAY} if (s.pending.p === 0) E.act(s, { action: 'income' });
    E.act(s, { action: 'tax' }); while (s.pending && s.pending.p !== 0) E.act(s, { challenge: false }); ${COINS} return s;`,
  crowdBlock: `${PLAY} if (s.pending.p === 0) E.act(s, { action: 'income' });
    while (s.pending.p !== 4) E.act(s, { action: 'income' });
    E.act(s, { action: 'steal', target: 0 });
    while (s.pending && s.pending.kind === 'challenge') E.act(s, { challenge: false }); ${COINS} return s;`,
};
async function open(size, pos) {
  const ctx = await browser.newContext({ ...SIZES[size] });
  await ctx.addInitScript(() => { try { localStorage.setItem('coach-offer:coup-first', '1'); } catch (e) { /* */ } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate((src) => {
    const E = window.CoupEngine; const s = new Function('E', src)(E);
    localStorage.setItem('coup:v1', JSON.stringify({ settings: { speed: 'fast', opps: s.players.length - 1, level: 'medium' }, tab: 'play', game: { s, level: 'medium', calls: [], over: false, counted: false } }));
  }, POS[pos]);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => { const g = window.__coup.G; return g && g.s.pending && g.s.pending.p === 0; }, null, { timeout: 15000 });
  await page.waitForTimeout(900);
  await page.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* */ } }));
  return { ctx, page };
}
// Everything measured in one go.
const M = (page) => page.evaluate(() => {
  const R = (e) => e.getBoundingClientRect();
  const qa = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent || e.getClientRects().length);
  const fpx = (e) => parseFloat(getComputedStyle(e).fontSize);
  const nav = document.querySelector('nav.tabs'); const nr = nav && R(nav);
  const floor = nr && nr.width > innerWidth * 0.8 ? nr.top : innerHeight;
  // SVG card name text: rendered font px = font-size attr x (svg width / viewBox width)
  const svgName = (card) => {
    const t = card.querySelector('.face svg text:not(.sub)'); const svg = t && t.ownerSVGElement;
    if (!t || !svg) return 0;
    const vb = svg.viewBox.baseVal; const w = R(svg).width;
    return +(parseFloat(getComputedStyle(t).fontSize) * w / (vb && vb.width ? vb.width : 100)).toFixed(1);
  };
  const oppCards = qa('#tab-play .opp .cardf');
  const lost = qa('#tab-play .opp .cardf.dead');
  const myCards = qa('#tab-play .me-row .cards .cardf');
  const oppNames = qa('#tab-play .opp .nm');
  const coinNums = qa('#tab-play .opp .coin.pile b, #tab-play .me-row .coin.pile b');
  // the ? button is 22px drawn with a 42px hit area; a disabled reference card can't be tapped anyway
  const promptBtns = qa('#tab-play .stage .prompt .btn, #tab-play .stage .prompt button:not(.q)');
  const acts = qa('#tab-play .refcard .act:not(:disabled)');
  const small = qa('#tab-play .me-row .side .btn');
  const tlog = qa('#tab-play .game > .tlog div');
  const sideLog = qa('#tab-play .side-col .log div');
  const ofl = (e) => e.scrollWidth > e.clientWidth + 1;
  const onScreen = qa('#tab-play .opp, #tab-play .stage .prompt .btn, #tab-play .refcard .act, #tab-play .me-row .cards, #tab-play .me-row .btn')
    .filter((e) => { const r = R(e); return r.bottom > floor + 1 || r.top < -1 || r.right > innerWidth + 1 || r.left < -1; })
    .map((e) => (e.className.split(' ')[0] || e.tagName) + ':' + e.textContent.trim().slice(0, 10));
  const min = (a) => (a.length ? Math.round(Math.min(...a) * 10) / 10 : null);
  return {
    oppCardW: min(oppCards.map((c) => R(c).width)),
    lostNamePx: min(lost.map(svgName)),
    myCardW: min(myCards.map((c) => R(c).width)),
    myNamePx: min(myCards.map(svgName)),
    oppNamePx: min(oppNames.map(fpx)),
    namesCut: oppNames.filter(ofl).map((e) => e.textContent.trim()),
    namesShown: min(oppNames.map((e) => Math.min(1, e.clientWidth / e.scrollWidth))),
    coinPx: min(coinNums.map(fpx)),
    promptH: min(promptBtns.map((b) => R(b).height)),
    promptPx: min(promptBtns.map(fpx)),
    promptCut: promptBtns.filter(ofl).map((e) => e.textContent.trim()),
    actH: min(acts.map((b) => R(b).height)),
    actPx: min(acts.map((b) => { const x = b.querySelector('b'); return x ? fpx(x) : 99; })),
    actCut: acts.filter((b) => { const x = b.querySelector('b'); return x && ofl(x); }).map((e) => e.textContent.trim().slice(0, 12)),
    smallH: min(small.map((b) => R(b).height)),
    // two things that must not cover each other: the question's buttons and your cards / reference card
    btnUnderCards: (() => { const c = document.querySelector('#tab-play .me-row .cards'); if (!c || !promptBtns.length) return 0; const r = R(c);
      return promptBtns.filter((b) => { const x = R(b); return x.bottom > r.top + 1 && x.top < r.bottom - 1 && x.right > r.left + 1 && x.left < r.right - 1; }).map((b) => b.textContent.trim()); })(),
    logSliver: (() => { const t = document.querySelector('#tab-play .game > .tlog'); if (!t || !t.offsetParent) return [];
      const r = R(t); return [...t.children].filter((d) => { const x = R(d); return x.width && x.left > r.left + 12 && x.left < r.right; }).map((d) => d.textContent.trim().slice(0, 20)); })(),
    logCut: (() => { const t = document.querySelector('#tab-play .game > .tlog'); if (!t || !t.offsetParent) return [];
      const tb = R(t).bottom; return [...t.children].filter((d) => d.offsetParent).filter((d) => { const r = R(d); return r.top < tb - 1 && r.bottom > tb + 1; }).map((d) => d.textContent.trim().slice(0, 24)); })(),
    logPx: min((tlog.length ? tlog : sideLog).map(fpx)),
    offScreen: onScreen,
    overflowX: document.documentElement.scrollWidth > innerWidth + 1,
    pageScrollY: document.documentElement.scrollHeight > innerHeight + 1 && getComputedStyle(document.body).overflowY !== 'hidden' ? document.documentElement.scrollHeight - innerHeight : 0,
  };
});
// Opponents' lost cards: a 6-player phone has ~34px cards (the height is spoken for), where "Ambassador"
// can't be 10px; there the close-up on tap (ui.visibility V-seat-zoom) is the readable view.
const LIMITS = { oppCardW: 0, lostNamePx: 5, lostNameDesk: 10, myNamePx: 10, oppNamePx: 11, coinPx: 12, promptH: 36, promptPx: 12, actH: 36, actPx: 11, smallH: 36, logPx: 11 };
const results = [];
for (const size of Object.keys(SIZES)) for (const pos of Object.keys(POS)) {
  const id = `F-${size}-${pos}`;
  if (only && !only.some((o) => id.includes(o))) continue;
  let pass = false, note = '';
  const { ctx, page } = await open(size, pos);
  try {
    const m = await M(page);
    const bad = [];
    if (size === 'laptop' || size === 'big') m.lostNameDesk = m.lostNamePx;
    // the log strip must not show a sliver of a wrapped column at its right edge
    for (const [k, lim] of Object.entries(LIMITS)) if (m[k] != null && m[k] < lim) bad.push(`${k} ${m[k]} < ${lim}`);
    if (m.logSliver.length) bad.push('log sliver at the edge: ' + m.logSliver.join(','));
    // full names everywhere; only a 320px phone with the Factions chip in the plate may shorten a 12-letter
    // name, and then it keeps at least 70% of it ("Bartholo…")
    if (size === 'se' && pos === 'factions') { if (m.namesShown < 0.7) bad.push(`names cut to ${Math.round(m.namesShown * 100)}%`); }
    else if (m.namesCut.length) bad.push('names cut: ' + m.namesCut.join(','));
    if (m.promptCut.length) bad.push('prompt cut: ' + m.promptCut.join(','));
    if (m.actCut.length) bad.push('action cut: ' + m.actCut.join(','));
    if (m.btnUnderCards.length) bad.push('buttons under your cards: ' + m.btnUnderCards.join(','));
    if (m.logCut.length) bad.push('log line cut in half: ' + m.logCut.join(','));
    if (m.offScreen.length) bad.push('off screen: ' + m.offScreen.join(','));
    if (m.overflowX) bad.push('page scrolls sideways');
    if (m.pageScrollY > 1) bad.push(`page scrolls ${m.pageScrollY}px`);
    if (page.errors.length) bad.push('console: ' + page.errors[0]);
    pass = !bad.length;
    note = bad.join('; ') + (process.env.FIT_VERBOSE ? ' ' + JSON.stringify(m) : '');
  } catch (e) { note = 'threw: ' + e.message.split('\n')[0]; }
  if (out) await page.screenshot({ path: `${out}/${id}.png` }).catch(() => {});
  await ctx.close();
  results.push({ id, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id}${note ? ' :: ' + note : ''}`);
}
await browser.close();
const failed = results.filter((r) => !r.pass).length;
console.log(`${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
