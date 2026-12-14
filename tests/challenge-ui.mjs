// Challenge games + game log, headless: node tests/challenge-ui.mjs <url> [shotDir]
import { check } from '../../_profile/tools/challenge-check.mjs';
// one tap of mine, if it is my decision: 'over' | 'me' (tapped) | 'wait'
const tap = (p) => p.evaluate(() => {
  const $ = (q) => [...document.querySelectorAll(q)], any = (l) => l[Math.floor(Math.random() * l.length)];
  if ($('[data-review]').length) return 'over';
  if ($('.pf-dlg').length) return 'wait';
  const ok = $('.sheet [data-s="ok"]')[0];
  if ($('.sheet .choose').length && ok) { const n = +ok.textContent.match(/\/(\d)/)[1]; for (let k = 0; k < n; k++) $(`.sheet .choose [data-s="c${k}"]`)[0].click(); $('.sheet [data-s="ok"]')[0].click(); return 'me'; }
  for (const q of ['[data-ch="0"]', '[data-blk]', '.me-row [data-card]', '[data-exam]', '.opp.targetable', '.act:not([disabled])']) { const l = $(q); if (l.length) { any(l).click(); return 'me'; } }
  return 'wait';
});
await check({
  game: 'coup', url: process.argv[2], out: process.argv[3],
  init: () => { try { if (!localStorage.getItem('coup:v1')) localStorage.setItem('coup:v1', JSON.stringify({ settings: { speed: 'fast', opps: 2, level: 'easy', showOdds: true, peek: false } })); } catch (e) {} },
  start: async (p) => { await p.click('[data-new]'); await p.waitForTimeout(300); const d = p.locator('.pf-dlg [data-a="1"]'); if (await d.isVisible()) await d.click(); await p.waitForTimeout(900); },
  off: (p) => p.evaluate(() => !document.querySelector('[data-undo], [data-hint], .opp .bars, .opp .pct')),
  move: async (p) => { for (let i = 0, n = 0; i < 80 && n < 3; i++) { const r = await tap(p); if (r === 'over') break; if (r === 'me') n++; await p.waitForTimeout(150); } await p.waitForTimeout(300); },
  resume: async () => {},
  leave: (p) => p.click('[data-quit]'),
  home: async (p) => { await p.waitForTimeout(300); },
  lost: () => { const s = JSON.parse(localStorage['coup:v1']); s.game = null; localStorage['coup:v1'] = JSON.stringify(s); },
  finish: async (p) => { for (let i = 0; i < 3000; i++) { if (await tap(p) === 'over') return; await p.waitForTimeout(60); } },
  finishMs: 4000, need: ['n', 'f', 'k', 'l', 'v', 'o'], x: ['place', 'claims', 'calls', 'cards'],
});