/* ============================================================================
 * app.js: the screens. One IIFE, one saved store, full redraw per panel,
 * event delegation on data-* attributes (no inline handlers).
 *   Play     - you vs 1-5 computers (Easy/Medium/Hard), odds on every claim,
 *              Hint, and a Review after the game (study mode).
 *   Table    - real-table companion: record each turn, same odds.
 *   Learn    - characters, rules, how the odds work, measured data.
 *   Settings - speed, variants, odds model, stats.
 * ==========================================================================*/
(function () {
  'use strict';
  const E = window.CoupEngine, O = window.CoupOdds, AI = window.CoupAI, T = window.CoupTable;
  const Art = window.CoupArt || null;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'coup:v1';
  const BOT_NAMES = ['Ava', 'Ben', 'Cleo', 'Dax', 'Esme'];
  const FALLBACK_COLORS = { Duke: '#9b6bd6', Assassin: '#4a4f5c', Captain: '#4f8fe0', Ambassador: '#48b07a', Contessa: '#d9534f', Inquisitor: '#3fa3a8' };
  const COLORS = (Art && Art.COLORS) || FALLBACK_COLORS;
  const SPEED = { slow: 1500, normal: 850, fast: 380 };
  const VERB = { income: 'takes Income', foreign_aid: 'takes Foreign aid', tax: 'takes Tax', steal: 'steals from', assassinate: 'assassinates', exchange: 'exchanges', examine: 'examines', coup: 'launches a Coup on', convert: 'converts', embezzle: 'embezzles the Almshouse' };
  const WHAT = { tax: 'to take 3 coins', steal: 'to steal 2 coins', assassinate: 'to kill a card', exchange: 'to swap cards', examine: 'to look at a card', embezzle: "to take the Almshouse's coins" };
  // Factions variant: the two sides (0 / 1 in the engine)
  const SIDE = ['Loyalist', 'Reformist'];
  const facChip = (side) => (side === 0 || side === 1 ? `<b class="fac f${side}" title="${SIDE[side]}" aria-label="${SIDE[side]}">${SIDE[side][0]}</b>` : '');

  // ------------------------------------------------------------------ store
  const DEFAULTS = {
    settings: { speed: 'normal', showOdds: true, peek: false, inquisitor: false, twoDeal: false, factions: false, confirmChallenge: false, bluff: 0.3, opps: 3, level: 'medium' },
    stats: { easy: { g: 0, w: 0 }, medium: { g: 0, w: 0 }, hard: { g: 0, w: 0 } },
    game: null, lastWinner: null, table: null, tableArchive: [], tab: 'play',
  };
  let store = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const o = JSON.parse(raw);
        return Object.assign({}, DEFAULTS, o, { settings: Object.assign({}, DEFAULTS.settings, o.settings || {}), stats: Object.assign({}, DEFAULTS.stats, o.stats || {}) });
      }
    } catch (e) { /* private mode or bad data: start fresh */ }
    return JSON.parse(JSON.stringify(DEFAULTS));
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage full or blocked */ } }
  const S = () => store.settings;

  // ------------------------------------------------------------------ art
  function cardSVG(ch, small) {
    if (Art && ch) return Art.card(ch, { small });
    if (Art && !ch) return Art.back();
    if (!ch) return '<div class="fallback-card" style="background:repeating-linear-gradient(45deg,#2b3550 0 5px,#232c44 5px 10px)"></div>';
    return `<div class="fallback-card" style="background:${COLORS[ch]}">${small ? ch[0] : ch}</div>`;
  }
  // A card that can flip. ch=null means we only know the back.
  function cardEl(ch, o) {
    o = o || {};
    const cls = ['cardf'];
    const rot = o.rot ? ` style="rotate:${o.rot}deg"` : '';
    if (o.size) cls.push(o.size);
    if (ch && !o.flip) cls.push('up');
    if (o.dead) cls.push('dead');
    if (o.pick) cls.push('pickable');
    if (o.chosen) cls.push('chosen');
    const small = o.size === 'sm';
    const data = o.data ? Object.entries(o.data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('') : '';
    return `<div class="${cls.join(' ')}"${data}${rot}${o.flip ? ' data-flip="1"' : ''} role="${o.pick ? 'button' : 'img'}" aria-label="${esc(ch || 'hidden card')}">` +
      `<div class="in"><div class="back">${cardSVG(null)}</div><div class="face">${ch ? cardSVG(ch, small) : ''}</div></div></div>`;
  }
  const coin = (n) => `<span class="coin"><i></i>${n}</span>`;
  // ------------------------------------------------------------------ the table (shared game-table kit, js/tablekit.js)
  // Real coins in front of a player: short stacks of up to 5, at most 3 stacks drawn, the count beside them.
  const TK = window.TABLE && window.TABLE.version ? window.TABLE : null;
  function coinPile(n) {
    const k = Math.min(n, 15), stacks = Math.max(1, Math.ceil(k / 5));
    const coins = Array.from({ length: k }, (_, i) => `<i class="tbl-coin" style="--j:${Math.floor(i / 5)};--k:${i % 5}"></i>`).join('');
    return `<span class="coin pile" aria-label="${n} coins"><span class="heap${k ? '' : ' none'}" style="--st:${stacks}">${coins}</span><b>${n}</b></span>`;
  }
  // The Treasury: a loose heap in the middle that shrinks as players take coins (50 coins in the box).
  function treasuryHTML(s) {
    const left = Math.max(0, 50 - s.players.reduce((a, p) => a + p.coins, 0) - (s.reserve || 0));
    const n = Math.min(16, Math.ceil(left / 3));
    const coins = Array.from({ length: n }, (_, i) => {
      const j = TK ? TK.jitter('treasury', i, { off: 13, rot: 40 }) : { x: 0, y: 0, r: 0 };
      return `<i class="tbl-coin" style="left:calc(50% + ${j.x * 1.4}px);top:calc(50% + ${j.y}px);rotate:${j.r}deg;z-index:${i}"></i>`;
    }).join('');
    const alms = s.rules && s.rules.factions ? `<span class="alms" aria-label="Almshouse, ${s.reserve || 0} coins">Almshouse <b>${s.reserve || 0}</b></span>` : '';
    return `<div class="treasury" aria-label="Treasury, ${left} coins">${coins}${alms}</div>`;
  }
  // The Court deck: a real stack (thicker with more cards) showing the Coup card back.
  function drawCourt(root) {
    const el = root && root.querySelector('.court-deck');
    if (!el || !G || !TK) return;
    const n = (G.s.deck && G.s.deck.length) || 0;
    TK.deck(el, n, { perCard: 0.6, max: 9 });
    const top = el.querySelector('.tbl-back');
    if (top) { top.classList.add('coup-back'); top.innerHTML = cardSVG(null); }
  }
  const backGhost = () => `<div class="tbl-card coup-back coup-ghost">${cardSVG(null)}</div>`;
  // small stable tilt so cards lying on the table are never perfectly square
  const tilt = (key, deg) => (TK ? TK.jitter(key, 0, { rot: deg, off: 0 }).r : 0);
  // Opponents' seats fill the far side of the table: the biggest cards (true 63x88 shape) that fit the
  // space left after the middle of the table, your cards and your reference card. With 3+ opponents they
  // may sit in two rows like round a real table: the middle seats across the far side, the two outer seats
  // nearer you at the edges. Worked out once per screen size and player count, so nothing resizes mid-game.
  const seatFit = {};
  function fitSeats(root) {
    const game = root && root.querySelector('.game'), opps = root && root.querySelector('.opps');
    if (!game || !opps || !game.offsetHeight) return;
    const seats = [...opps.children], n = seats.length;
    if (!n) return;
    const desk = innerWidth >= 900, land = !desk && innerHeight <= 500 && innerWidth > innerHeight;
    const key = innerWidth + 'x' + innerHeight + ':' + n;
    let fit = seatFit[key];
    if (fit === undefined) {
      opps.classList.remove('fit', 'rows2'); opps.removeAttribute('style'); seats.forEach((s) => { s.style.gridArea = ''; });
      const stage = game.querySelector('.stage'), card = seats[0].querySelector('.cardf'), top = seats[0].querySelector('.top'), mid = seats[0].querySelector('.mid');
      if (!stage || !card || !top || !mid) return;
      const cs = getComputedStyle(opps), sc = getComputedStyle(seats[0]);
      const baseW = card.offsetWidth, baseH = card.offsetHeight;
      const padB = parseFloat(cs.paddingBottom) || 0;          // laptop: room for the seats' arc
      const vExtra = seats[0].offsetHeight - top.offsetHeight - baseH;   // gaps + padding round the cards
      // crowded phone: the seat is a grid (name on top, coins over the odds bars beside the cards) and
      // .mid is display:contents, so measure the cards + that side column instead
      const side = (q) => { const e = seats[0].querySelector(q); return e ? e.offsetWidth : 0; };
      const rowW = mid.getClientRects().length ? mid.scrollWidth : side('.cards') + (parseFloat(sc.columnGap) || 0) + Math.max(side('.coin.pile'), side('.bars'));
      const hExtra = rowW - 2 * baseW + (parseFloat(sc.paddingLeft) || 0) + (parseFloat(sc.paddingRight) || 0);
      const reserve = desk ? 160 : land ? 110 : 140;           // the middle of the table keeps room for any question
      const slack = desk ? 0 : land ? 26 : 8;                  // the reference card grows when "bluff" labels wrap
      const avail = opps.offsetHeight + stage.offsetHeight - reserve - slack;
      const colGap = 8, rowGap = 4, cap = desk ? 84 : land ? 44 : 70;
      const W = opps.clientWidth;
      const best = { w: 0, rows: 1, cols: n };
      for (const rows of n >= 3 ? [1, 2] : [1]) {
        const cols = rows === 1 ? n : Math.max(n - 2, 2);
        const seatW = (W - (cols - 1) * colGap) / cols;
        const byW = (seatW - hExtra) / 2;
        const rowH = (avail - (rows === 1 ? padB : 0) - (rows - 1) * rowGap) / rows;
        const byH = (rowH - top.offsetHeight - vExtra) * 63 / 88;
        const w = Math.floor(Math.min(byW, byH, cap));
        if (w > best.w + 2) Object.assign(best, { w, rows, cols });
      }
      fit = best.w > baseW + 2 ? best : null;     // never smaller than before
      seatFit[key] = fit;
    }
    if (!fit) return;
    opps.classList.add('fit');
    opps.style.setProperty('--ocw', fit.w + 'px');
    if (fit.rows === 2) {
      opps.classList.add('rows2');
      opps.style.setProperty('--cols', fit.cols);
      seats.forEach((s, k) => {
        s.style.gridArea = k === 0 ? '2 / 1' : k === n - 1 ? `2 / ${fit.cols}` : n === 3 ? '1 / 1 / 2 / 3' : `1 / ${k}`;
      });
    }
  }
  // Small phones: when a question needs more room than the middle of the table has (e.g. three Block
  // buttons with 6 players on an iPhone SE), the reference card (not usable during the question) gets
  // compact instead of being pushed off the bottom of the screen.
  function fitTight(root) {
    const game = root && root.querySelector('.game');
    if (!game || !game.offsetHeight) return;
    game.classList.remove('tight');
    if (innerWidth >= 900) return;
    const st = game.querySelector('.stage');
    if (game.scrollHeight > game.clientHeight + 1 || (st && st.scrollHeight > st.clientHeight + 1)) game.classList.add('tight');
  }
  let fitT = 0;
  window.addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(() => { if (store.tab === 'play' && G) { const r = $('#tab-play'); fitSeats(r); fitTight(r); } }, 120); });
  // red (unlikely) -> green (likely)
  function scale(p) {
    const h = Math.round(Math.max(0, Math.min(1, p)) * 125);
    return `hsl(${h} 70% 62%)`;
  }
  const pctTxt = (p) => (p == null || isNaN(p) ? '—' : Math.round(p * 100) + '%');

  // ------------------------------------------------------------------ tabs
  // front: what covers the table on the Play tab: 'cards' (the first screen), 'new' (the setup a card opens) or ''.
  // The address says where you are, so a reload comes back to it: nothing = the cards, #new, #play (the table) or #<tab>.
  let front = '';
  let rejoin = false;   // back into an online room after a reload, not there yet
  const inRoom = () => rejoin || !!(G && G.online) || !!(NET && SNAP && SNAP.status !== 'none');
  const here = () => ({ tab: store.tab, front: store.tab === 'play' ? front : '' });
  function hist(replace) {
    const s = here(), h = history.state || {};
    const url = s.tab !== 'play' ? '#' + s.tab : s.front === 'new' ? '#new' : s.front ? location.pathname + location.search : '#play';
    try { history[replace || h.sheet || h.pfBack ? 'replaceState' : 'pushState'](s, '', url); } catch (e) { /* history blocked */ }
  }
  // f (Play only): the front to show; left out = as it was
  function setTab(t, fromPop, f) {
    const was = store.tab, wasFront = front;
    if (t === 'play' && f != null) front = inRoom() ? '' : f;
    if (t === 'play' && !front && !G && !inRoom()) { if (store.game) G = store.game; else front = 'cards'; }
    store.tab = t; save();
    if (!fromPop && (t !== was || front !== wasFront)) hist();
    document.querySelectorAll('nav.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('main .tab').forEach((s) => s.classList.toggle('active', s.id === 'tab-' + t));
    render();
    if (wasFront && !front && G && !G.online && !G.over) run(++GEN);   // the computers waited under the cards
  }
  // A game was dealt: the table takes the place of the setup that led to it.
  function toTable() {
    const rep = store.tab === 'play' && front === 'new', move = store.tab !== 'play' || front;
    front = '';
    if (move) { store.tab = 'play'; hist(rep); setTab('play', true); } else renderPlay();
  }
  function render() {
    const t = store.tab;
    if (t === 'play') renderPlay();
    else if (t === 'table') renderTable();
    else if (t === 'learn') renderLearn();
    else renderSettings();
  }

  // ------------------------------------------------------------------ overlay
  function sheet(html, onClick) {
    try { const h = history.state || {}; if (!h.sheet) history[h.pfBack ? 'replaceState' : 'pushState'](Object.assign(here(), { sheet: 1 }), ''); } catch (e) { /* history blocked */ }
    const ov = $('#overlay');
    ov.innerHTML = `<div class="sheet-back" data-close="1"><div class="sheet" role="dialog">${html}</div></div>`;
    ov.onclick = (e) => {
      if (e.target.dataset && e.target.dataset.close) { closeSheet(); return; }
      const b = e.target.closest('[data-s]');
      if (b && onClick) onClick(b.dataset.s, b, e);
    };
  }
  function closeSheet() { $('#overlay').innerHTML = ''; $('#overlay').onclick = null; }
  // Back: close an open sheet first, skip a stale sheet entry, otherwise go to the previous tab
  window.addEventListener('popstate', (e) => {
    const st = e.state || {};
    if (COACH && COACH.rulesOpen()) { COACH.closeRules(); return; }
    if (Profile && Profile.isOpen()) { Profile.closePanel(); return; }
    if ($('#overlay').innerHTML) { closeSheet(); return; }
    if (st.sheet) { history.back(); return; }
    // from the table, a setup left behind it is skipped: Back leads to the cards
    setTab(st.tab || 'play', true, (st.front === 'new' && store.tab === 'play' && !front) || st.front == null ? 'cards' : st.front);
  });
  function confirmBox(title, body, okLabel, onOk) {
    sheet(`<h3>${esc(title)}</h3><div class="body"><p class="muted">${esc(body)}</p></div>
      <div class="foot"><button class="btn" data-s="no">Cancel</button><button class="btn danger" data-s="yes">${esc(okLabel)}</button></div>`,
    (k) => { closeSheet(); if (k === 'yes') onOk(); });
  }
  let toastTimer = 0;
  function toast(msg) {
    let el = $('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 2200);
  }
  function help(text) {
    sheet(`<h3>Why? <button class="btn small ghost" data-s="x">Close</button></h3><div class="body"><p class="muted" style="margin:0">${esc(text)}</p></div>`, () => closeSheet());
  }

  // ======================================================================
  //   PLAY (vs computer)
  // ======================================================================
  let G = null;        // live game wrapper (also saved in store.game; online games are not saved)
  let ME = 0;          // my seat: always 0 against computers, the room's seat online
  let GEN = 0;         // bumps on every new game / quit, so old timers stop
  const says = {};     // speech bubbles: p -> {text, until}
  let hint = null;     // {key, d, why}
  let selAction = null;
  let shownDead = new Set();
  let strength = null; // data/stats.json once loaded
  let undoStack = [];  // your earlier positions this game (JSON), newest last; kept in memory only

  // ------------------------------------------------------------------ My stats (shared _profile kit)
  // Everything stays on this device. Games vs the computer are rated unless you used Hint or Undo;
  // the guided first game never counts; quitting after your first move counts as a loss.
  const Profile = window.Profile && window.Profile.init ? window.Profile : null;
  const COACH = window.COACH && window.COACH.tour ? window.COACH : null;
  const DAILY = { players: 4, level: 'hard' };                       // today's deal vs 3 Hard computers
  const TUTORIAL = { players: 3, level: 'easy', seed: 6 };            // seed 6: you hold Duke + Captain and start
  // Elo of each level from measured one-on-one games (tools/ladder.js, data/stats.json):
  // Medium beats Easy 74% (+185), Hard beats Medium 75% (+192), 1000 games each. Easy sits at 1200, where everyone starts.
  const PF_LEVELS = [{ id: 'easy', name: 'Easy', rating: 1200 }, { id: 'medium', name: 'Medium', rating: 1385 }, { id: 'hard', name: 'Hard', rating: 1577 }];
  const won = (c) => !!(c.last && c.last.won);
  const ex = (c) => (c.last && c.last.extra) || {};
  const ACHIEVEMENTS = [
    { id: 'first', title: 'First win', desc: 'Win a game', test: (c) => c.stats.wins >= 1 },
    { id: 'medium', title: 'Steady hand', desc: 'Beat Medium computers', test: (c) => won(c) && (c.last.level === 'medium' || c.last.level === 'hard') },
    { id: 'hard', title: 'Power broker', desc: 'Beat Hard computers', test: (c) => won(c) && c.last.level === 'hard' },
    { id: 'full', title: 'Full court', desc: 'Beat 5 Hard computers', test: (c) => won(c) && c.last.level === 'hard' && ex(c).players >= 6 },
    { id: 'honest', title: 'Honest to the end', desc: 'Win without a single bluff', test: (c) => won(c) && ex(c).claims > 0 && ex(c).bluffs === 0 },
    { id: 'liar', title: 'Poker face', desc: 'Win after 3 bluffs nobody caught', test: (c) => won(c) && ex(c).bluffsOk >= 3 },
    { id: 'catcher', title: 'Bluff catcher', desc: 'Catch 3 bluffs in one game', test: (c) => ex(c).caught >= 3 },
    { id: 'onecard', title: 'Hanging by a thread', desc: 'Win with one card left', test: (c) => won(c) && ex(c).cardsLeft === 1 },
    { id: 'streak', title: 'Hat trick', desc: 'Win 3 in a row', test: (c) => c.stats.bestStreak >= 3 },
    { id: 'daily', title: 'Regular', desc: '3-day Daily streak', test: (c) => c.daily.streak >= 3 },
  ];
  // what you did this game, for the achievements
  function gameExtra(s) {
    let claims = 0, bluffs = 0, bluffsOk = 0, caught = 0;
    s.events.forEach((e, ei) => {
      if (((e.t === 'action' && e.claim) || e.t === 'block') && e.p === ME) {
        claims++;
        if (e._true === false) {
          bluffs++;
          const nextTurn = s.events.findIndex((x, k) => k > ei && x.t === 'turn');
          const ch = s.events.slice(ei + 1, nextTurn < 0 ? undefined : nextTurn).find((x) => x.t === 'challenge' && x.of === ME);
          if (!ch) bluffsOk++;
        }
      }
      if (e.t === 'challenge' && e.by === ME && !e.truth) caught++;
    });
    const cardsLeft = s.players[ME].cards.filter((c) => !c.dead).length;
    return { players: s.players.length, claims, bluffs, bluffsOk, caught, cardsLeft, oddsOff: !oddsOn() };
  }
  // Names for the Stats tab (the game log, kit 2.0)
  const LOG = { roundsName: 'Your turns', note: 'No undo, hints, odds or study mode. Quitting is a loss.',
    x: { place: { name: 'Place', dp: 1 }, claims: { name: 'Claims you made', dp: 1 }, bluff: { name: 'Claims that were bluffs', pct: true }, safe: { name: 'Bluffs not caught', pct: true }, calls: { name: 'Challenges you made', dp: 1 }, right: { name: 'Your challenges right', pct: true }, cards: { name: 'Cards left', dp: 1 } } };
  const variantOf = (s) => [s.rules.chars.includes('Inquisitor') ? 'Inquisitor' : '', s.rules.twoPlayerDeal ? '2-player deal' : '', s.rules.factions ? 'Factions' : ''].filter(Boolean).join(', ') || 'Base game';
  const seatOf = (s) => { const t = s.events.find((e) => e.t === 'turn'), n = s.players.length; return t && t.p >= 0 ? (ME - t.p + n) % n + 1 : null; };
  function logDetails(s) {
    const x = gameExtra(s), n = s.players.length, ev = s.events, out = ev.filter((e) => e.t === 'out').map((e) => e.p), at = out.indexOf(ME);
    const known = ev.some((e) => e.p === ME && (e.claim || e.t === 'block') && e._true !== undefined), ch = ev.filter((e) => e.t === 'challenge' && e.by === ME);
    return { rounds: ev.filter((e) => e.t === 'turn' && e.p === ME).length, players: n, seat: seatOf(s), variant: variantOf(s),
      x: { place: at >= 0 ? n - at : s.winner === ME ? 1 : null, claims: x.claims, bluff: known && x.claims ? x.bluffs / x.claims : null, safe: known && x.bluffs ? x.bluffsOk / x.bluffs : null,
        calls: ch.length, right: ch.length ? x.caught / ch.length : null, cards: x.cardsLeft } };
  }
  // ---- the game log (shared kit js/profile.js) follows the table: opens the record, or carries it on after a reload (repeats are ignored)
  const slotNow = () => (G && G.online ? 'online' : 'g');
  const isChal = () => !!Profile && !!G && Profile.isChallenge(slotNow());
  const oddsOn = () => S().showOdds && !isChal();
  const peekOn = () => S().peek && !isChal();
  /** Leaving a challenge game says what it costs first; otherwise the game's own question (ask = null: none). */
  function askLeave(slot, ask, then) {
    const o = Profile && Profile.openGame(slot);
    if (o && o.c) Profile.confirmQuit(slot).then((y) => { if (y) then(); }); else if (ask) confirmBox(ask[0], ask[1], ask[2], then); else then();
  }
  function logSync() {
    if (!Profile) return;
    let code = null; try { code = localStorage.getItem('online.coup'); } catch (e) { /* blocked */ }
    if (!(G && G.online) && !store.netOn && !code) Profile.settle(false, 'online');
    if (G && G.online) {
      const s = G.s;
      if (!G.over && SNAP && SNAP.code && SNAP.mySeat >= 0) Profile.begin({ slot: 'online', key: SNAP.code, mode: 'online', players: s.players.length, seat: seatOf(s), variant: variantOf(s), opp: (SNAP.seats || []).filter((x) => x.kind !== 'human').map(() => G.level || 'medium') });
      return;
    }
    const g = G || store.game;
    if (!g || !g.s || g.tutorial) { Profile.settle(false); return; }   // no game saved: one still open in the log was lost
    if (!G || g.recorded || g.over) return;
    const n = g.s.players.length;
    Profile.begin({ key: g.id, mode: 'computer', level: g.level, players: n, seat: seatOf(g.s), variant: variantOf(g.s), opp: new Array(n - 1).fill(g.level), daily: !!g.daily, seed: g.seed, challenge: g.fresh ? undefined : false });
  }
  function recordOnline() {
    if (!Profile || !G || !G.over || !Profile.openGame('online') || !(G.s.winner >= 0)) return;
    try { Profile.recordResult({ mode: 'online', level: null, won: G.s.winner === ME, log: Object.assign(logDetails(G.s), { slot: 'online' }) }); } catch (e) { /* stats never break the game */ }
  }
  function recordProfile(iWon, g) {
    g = g || G;
    if (!Profile || !g || g.online || g.tutorial || g.recorded) return;
    g.recorded = true; save();
    const r = g.helped ? { mode: 'help', level: null, won: !!iWon } : { mode: 'computer', level: g.level, won: !!iWon };
    r.extra = gameExtra(g.s);
    if (g.daily) { r.daily = true; r.date = g.daily; }
    r.log = Object.assign(logDetails(g.s), g.over || g.s.winner >= 0 ? {} : { abort: true });
    try { Profile.recordResult(r); } catch (e) { /* stats never break the game */ }
  }
  // Quitting (or dealing again) after your first move counts as a loss. The game may be off the table
  // (G is null after an online room) but still saved, waiting behind "Continue".
  const localGame = () => (G ? (G.online ? null : G) : store.game || null);
  const movedIn = (g) => !!(g && !g.online && !g.over && !g.counted && g.moved);
  function recordQuit() {
    const g = localGame();
    if (movedIn(g)) recordProfile(false, g);
    else if (Profile && g && !g.over) Profile.abandon();
  }
  const quitAsk = (g) => ['Quit this game?', g && g.moved && !g.tutorial ? 'It counts as a loss in My stats.' : 'It will count as unfinished.', 'Quit'];
  // a new game over one you had played in: asks, as Quit does
  function askNew(then) { const g = localGame(); askLeave('g', movedIn(g) ? quitAsk(g) : null, then); }
  function undo() {
    if (!G || G.online || G.daily || G.over || isChal() || !undoStack.length) return;
    const o = JSON.parse(undoStack.pop());
    GEN++;
    G.s = o.s; G.calls = G.calls.slice(0, o.calls); G.helped = true;
    hint = null; selAction = null;
    for (const k in says) delete says[k];
    shownDead = new Set();
    G.s.players.forEach((pl, i) => pl.cards.forEach((cd, k) => { if (cd.dead) shownDead.add(i + ':' + k + ':' + cd.c); }));
    closeSheet();
    save(); renderPlay();
    sfx('slide');
    toast('Took back your last move. This game is unrated now.');
    run(GEN);
  }

  // how: { daily: 'YYYY-MM-DD' } today's Daily game (same deal for everyone, 3 Hard computers, base rules)
  //      { tutorial: true }     the guided first game (2 Easy computers, a fixed deal, you start)
  function newGame(how, sure) {
    how = how || {};
    if (!sure) { askLeave('g', null, () => newGame(how, true)); return; }   // a challenge game still open: say what leaving costs
    if (COACH) COACH.closeOffer();      // a deal answers "New to Coup?" with no
    recordQuit();                       // leaving a game you had played in counts as a loss
    GEN++;
    const st = S();
    let n = 1 + Math.max(1, Math.min(5, st.opps));
    let rules = { inquisitor: st.inquisitor, twoPlayerDeal: st.twoDeal && n === 2, factions: !!st.factions };
    let first = store.lastWinner != null && store.lastWinner < n ? store.lastWinner : -1;   // last game's winner starts
    let seed = (Math.random() * 2 ** 31) >>> 0, level = st.level;
    if (how.daily) { n = DAILY.players; rules = {}; first = -1; level = DAILY.level; seed = Profile ? Profile.daily.seed(how.daily, 'coup') : seed; }
    if (how.tutorial) { n = TUTORIAL.players; rules = {}; first = 0; level = TUTORIAL.level; seed = TUTORIAL.seed; }
    const names = ['You'].concat(BOT_NAMES.slice(0, n - 1));
    const s = E.newGame({ names, seed, rules, first });
    G = { s, level, calls: [], over: false, counted: false, fresh: true, seed, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
    if (how.daily) G.daily = how.daily;
    if (how.tutorial) G.tutorial = true;
    undoStack = [];
    store.game = G;
    shownDead = new Set();
    hint = null; selAction = null;
    for (const k in says) delete says[k];
    save();
    toTable();
    fxDeal(s);
    run(GEN);
  }
  function quitGame() {
    recordQuit();
    GEN++;
    undoStack = [];
    G = null; store.game = null; save();
    closeSheet();
    renderPlay();
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isHuman = (p) => p === ME && !(G && G.online && G.sent);

  let loops = 0, revived = 0, tick = 0;
  async function run(gen) {
    loops++;
    try { await runLoop(gen); } catch (e) { console.error('game loop', e); }
    finally { loops--; }
  }
  // Two tabs with the same game: only the tab you last touched moves the computers;
  // the other one follows along through the saved game (see the 'storage' listener).
  const TAB_ID = Math.random().toString(36).slice(2);
  const DRIVER = 'coup:driver';
  function claimDriver() { try { localStorage.setItem(DRIVER, TAB_ID); } catch (e) { /* storage blocked: this tab drives */ } }
  function isDriver() { try { const d = localStorage.getItem(DRIVER); return !d || d === TAB_ID; } catch (e) { return true; } }
  // Safety net: if a computer is due to move and no game loop is running, start one.
  setInterval(() => {
    if (!G || front || G.online || G.over || !G.s.pending || isHuman(G.s.pending.p) || !isDriver()) return;
    if (loops && Date.now() - tick < 10000) return;
    revived++; console.warn('game loop restarted', loops, G.s.turnNo);
    run(++GEN);
  }, 3000);
  async function runLoop(gen) {
    while (G && gen === GEN && !front) {   // the computers wait while the cards or a setup are up
      tick = Date.now();
      const s = G.s;
      const pd = s.pending;
      if (!pd) { finish(); return; }
      if (isHuman(pd.p)) {
        renderPlay();
        if (pd.kind === 'exchange' || pd.kind === 'pick') openExchange();
        return;
      }
      await sleep(pd.kind === 'action' ? SPEED[S().speed] * 0.5 : 60);
      if (!G || gen !== GEN || front || !isDriver()) return;
      const view = E.view(s, pd.p);
      const legal = pd.kind === 'action' ? E.legalActions(s, pd.p) : null;
      const r = AI.decide(view, pd, G.level, Math.random, legal, s.rules);
      step(r.d);
      const shown = lastVisible;
      renderPlay();
      if (shown) await sleep(SPEED[S().speed]);
    }
  }
  let lastVisible = false;
  let promptKey = '', promptAt = 0;
  const FRESH_MS = 350;   // taps made this soon after a new question (or before it) are the tail of a double tap
  // when the tap really happened (event.timeStamp is set at the touch, even if the page was busy), on performance.now()'s clock
  const tapTime = (e) => (e && e.timeStamp > 0 && e.timeStamp < performance.now() + 1000 ? e.timeStamp : performance.now());
  function step(d) {
    const s = G.s;
    const before = s.events.length;
    E.act(s, d);
    noteEvents(s.events.slice(before));
    save();
  }
  // ------------------------------------------------------------------ sound & effects
  // Every sound and animation comes from the shared fx.js and obeys its switches in Settings.
  // Events are turned into a short timeline (sound + animation per step), played after the
  // screen has redrawn, so local games and online snapshots sound the same.
  const FX = window.FX && window.FX.version ? window.FX : null;
  if (FX) {
    FX.init({ game: 'coup', accent: '#6ea8fe' });
    // a raised hand: a short knock with a faint metallic ring
    FX.define('block', (k) => { k.tone({ f: 300, f2: 220, dur: 0.09, vol: 0.32 }); k.noise({ f: 1800, q: 1.5, dur: 0.03, vol: 0.2 }); k.tone({ f: 1250, dur: 0.28, vol: 0.06, type: 'triangle', at: 0.03 }); }, 'moves');
  }
  const fxSp = () => (FX && FX.settings.animSpeed === 'fast' ? 0.55 : 1);
  const seatEl = (p) => (p === ME ? $('#tab-play .me-row') : $(`#tab-play .opp[data-opp="${p}"]`));
  const coinEl = (p) => (p === ME ? $('#tab-play .me-row .coin') : $(`#tab-play .opp[data-opp="${p}"] .coin`));
  function sfx(name, who) { if (FX) FX.play(name, who != null && who !== ME ? { vol: 0.85 } : undefined); }
  const anim = (fn) => { if (FX) try { fn(); } catch (e) { /* effects never break the game */ } };
  // physical moves on the table: coins go to and from the Treasury, cards to and from the Court deck
  const deckEl = () => $('#tab-play .court-deck');
  const bankEl = () => $('#tab-play .treasury');
  const handEls = (p) => $$(p === ME ? '#tab-play .me-row .cardf:not(.dead)' : `#tab-play .opp[data-opp="${p}"] .cardf:not(.dead)`);
  function dealTo(p, n) {
    if (!TK || !deckEl()) return;
    handEls(p).slice(0, n).forEach((h, k) => setTimeout(() => TK.deal(deckEl(), h, { face: backGhost(), duration: 360 }), k * 120 * fxSp()));
  }
  function toDeck(p, n) {
    const d = deckEl(), hs = handEls(p).slice(0, n);
    if (!d || !hs.length) return;
    Promise.all(hs.map((h) => FX.flyTo(h, d))).then(() => anim(() => dealTo(p, n)));
  }
  function coinsMove(from, to) {
    const a = from && (from.querySelector('.tbl-coin:last-child') || from);
    if (a && to) FX.flyTo(a, to, { scale: 1 });
  }
  function fxPlan(e, s) {
    const P = [];
    const add = (snd, who, fn) => P.push({ snd, who, fn });
    const coinFx = (p, n, good) => {
      if (good) coinsMove(bankEl(), coinEl(p)); else coinsMove(coinEl(p), bankEl());
      FX.floatText(coinEl(p), (good ? '+' : '−') + n, good ? 'var(--good)' : 'var(--bad)'); if (good) FX.pop(coinEl(p));
    };
    switch (e.t) {
      case 'turn': if (e.p === ME) add('turn', ME, () => FX.pulse($('#tab-play .stage .t1'))); break;
      case 'action':
        if (e.action === 'coup') add('coins', e.p, () => { coinFx(e.p, 7, false); FX.pop(seatEl(e.target)); });
        else if (e.action === 'assassinate') add('whoosh', e.p, () => { coinFx(e.p, 3, false); FX.pop(seatEl(e.target)); });
        else if (e.action === 'convert') add('coin', e.p, () => { coinFx(e.p, e.n || 1, false); FX.pop(seatEl(e.target)); });
        else if (e.claim || e.denies) add('cardSlide', e.p, () => FX.pop(seatEl(e.p)));
        break;
      case 'reveal': add('cardFlip', e.p, () => FX.pop(seatEl(e.p))); add('shuffle', e.p, () => toDeck(e.p, e.chars.length)); break;
      case 'convert': add('cardSlide', e.target, () => FX.pop(seatEl(e.target))); break;
      case 'block': add('block', e.p, () => FX.pop(seatEl(e.p))); break;
      case 'challenge': {
        const big = (e.by === ME && !e.truth) || (e.of === ME && e.truth);
        add('stamp', e.by, () => { FX.flash(seatEl(e.of), 'var(--warm)'); if (big) FX.celebrate({ kind: 'big', at: $('#tab-play .stage') }); });
        break;
      }
      case 'prove': add('cardFlip', e.p, () => FX.pop(seatEl(e.p))); add('shuffle', e.p, () => toDeck(e.p, 1)); break;
      case 'lose': add('cardFlip', e.p); add(e.reason === 'coup' ? 'explosion' : 'hit', e.p, () => { FX.shake(seatEl(e.p)); FX.flash(seatEl(e.p), 'var(--bad)'); }); break;
      case 'out': add('sink', e.p); break;
      case 'gain': add(e.n === 1 ? 'coin' : 'coins', e.p, () => coinFx(e.p, e.n, true)); break;
      case 'refund': add('coin', e.p, () => coinFx(e.p, e.n, true)); break;
      case 'steal':
        if (e.n > 0) add('coins', e.p, () => { const a = coinEl(e.target), b = coinEl(e.p); coinFx(e.target, e.n, false); FX.flyTo(a, b).then(() => coinFx(e.p, e.n, true)); });
        else add('miss', e.p);
        break;
      case 'fail': if (e.blocked) add('miss', e.p); break;
      case 'exchange': add('shuffle', e.p, () => { toDeck(e.p, 2); if (e.p !== ME) FX.pop(seatEl(e.p)); }); break;
      case 'shown': add('cardFlip', e.p); break;
      case 'forced': add('shuffle', e.p, () => toDeck(e.p, 1)); break;
      case 'kept': add('cardSlide', e.p); break;
      case 'win': add(null, e.p, () => fxGameOver(s, e.p)); break;
    }
    return P;
  }
  const $$ = (q) => Array.from(document.querySelectorAll(q));
  let fxBusyUntil = 0;
  function fxEvents(evs, s) {
    if (!FX) return;
    const steps = [];
    for (const e of evs) steps.push(...fxPlan(e, s));
    const keep = steps.slice(-10);   // a big online catch-up plays only its last moments
    const gap = 150 * fxSp();
    let t = Math.max(0, fxBusyUntil - Date.now());
    keep.forEach((st) => {
      setTimeout(() => { if (st.snd) sfx(st.snd, st.who); if (st.fn) anim(st.fn); }, t);
      if (st.snd) t += gap;
    });
    fxBusyUntil = Date.now() + t;
  }
  // Game over: confetti and fanfare for you, a gentle fall when someone else wins.
  function fxGameOver(s, w) {
    if (!FX || w < 0) return;
    if (w !== ME) { FX.celebrate({ kind: 'lose' }); return; }
    const cols = s.players[w].cards.map((c) => c.c && COLORS[c.c]).filter(Boolean);
    FX.celebrate({ kind: 'win', colors: cols.concat(['#f0b354', '#6ea8fe', '#e8eaf0']) });
  }
  // The deal: a shuffle, then each card lands; your chime if you start.
  function fxDeal(s) {
    if (!FX) return;
    sfx('shuffle');
    // dealt like at a real table: one card to each player in turn, then the second, each flying off the Court deck
    // (cards are found again at each step: the screen may redraw while dealing; undealt ones stay hidden)
    const order = [];
    for (let k = 0; k < 2; k++) s.players.forEach((_, p) => order.push(p + ':' + k));
    const step = 70 * fxSp();
    const fly = !!(TK && deckEl() && TK.animOn());
    const cards = order.map(dealCard).filter(Boolean);
    if (fly) { order.forEach((key) => undealt.add(key)); hideUndealt(); }
    order.forEach((key, i) => setTimeout(() => {
      sfx('cardDeal');
      const c = dealCard(key);
      if (fly && c) TK.deal(deckEl(), c, { face: backGhost(), duration: 300 }).then(() => { undealt.delete(key); const now = dealCard(key); if (now) { now.style.opacity = ''; anim(() => FX.pop(now)); } });
      else { undealt.delete(key); if (c) { c.style.opacity = ''; anim(() => FX.pop(c)); } }
    }, 480 * fxSp() + i * step));
    if (fly) setTimeout(() => { undealt.clear(); $$('#tab-play .cardf').forEach((c) => { c.style.opacity = ''; }); }, 480 * fxSp() + order.length * step + 1500);
    if (!cards.length) undealt.clear();
    fxBusyUntil = Date.now() + 480 * fxSp() + cards.length * step + 100;
    const first = s.events.filter((e) => e.t === 'turn');
    if (first.length === 1 && first[0].p === ME) fxEvents([first[0]], s);
  }
  const undealt = new Set();   // "p:k" cards still on their way from the deck
  function dealCard(key) {
    const [p, k] = key.split(':').map(Number);
    return (p === ME ? $$('#tab-play .me-row .cardf') : $$(`#tab-play .opp[data-opp="${p}"] .cardf`))[k] || null;
  }
  function hideUndealt() { undealt.forEach((key) => { const c = dealCard(key); if (c) c.style.opacity = '0'; }); }
  function fxError(el) { sfx('error'); if (el) anim(() => FX.shake(el)); }

  // speech bubbles for what just happened
  function noteEvents(evs) {
    if (G && G.s) { const s = G.s; setTimeout(() => fxEvents(evs, s), 0); }
    lastVisible = false;
    const now = Date.now();
    for (const e of evs) {
      let txt = null, p = e.p;
      if (e.t === 'action') txt = E.ACTIONS[e.action].label + (e.claim ? ` (${e.claim})` : e.denies ? ' (no Duke)' : '');
      else if (e.t === 'block') txt = 'Block: ' + e.char;
      else if (e.t === 'challenge') { txt = 'Challenge!'; p = e.by; }
      else if (e.t === 'prove') txt = 'Shows ' + e.char;
      else if (e.t === 'lose') txt = 'Loses ' + e.char;
      if (txt && p !== ME) { says[p] = { text: txt, until: now + SPEED[S().speed] * 1.8 }; }
      if (txt) lastVisible = true;
    }
    hint = null;
    save();
  }
  function human(d) {
    if (!G || !G.s.pending || !isHuman(G.s.pending.p)) return;
    const s = G.s;
    const pd = s.pending;
    if (pd.kind === 'challenge') {
      // remember the call for the Review, with the odds we showed
      let ei = s.events.length - 1;
      while (ei >= 0 && !(s.events[ei].t === 'action' || s.events[ei].t === 'block')) ei--;
      G.calls.push({ ei, p: pd.claimant, char: pd.char, about: pd.about, action: pd.action, pTrue: claimOddsNow(), challenged: !!d.challenge, turnNo: s.turnNo });
    }
    selAction = null;
    if (G.online) { netAct(d); return; }
    const before = !G.daily ? JSON.stringify({ s: G.s, calls: G.calls.length - (pd.kind === 'challenge' ? 1 : 0), helped: !!G.helped }) : null;
    try { step(d); } catch (e) { fxError(); toast('That move is not allowed.'); return; }
    if (before) { undoStack.push(before); if (undoStack.length > 30) undoStack.shift(); }
    G.moved = true;
    if (window.COACH) COACH.emit('moved');
    renderPlay();
    run(GEN);
  }
  // The winning play stays on the table a few seconds (winner's seat glows) before the end panel
  // (manager brief 2026-11-25, from Catan: "the ending is a moment, not a cut").
  const FINALE_MS = 5000, FINALE_FAST = 2500;
  let finaleUntil = 0;
  function startFinale() {
    const ms = S().speed === 'fast' ? FINALE_FAST : FINALE_MS;
    finaleUntil = Date.now() + ms;
    clearTimeout(startFinale._t); startFinale._t = setTimeout(() => { if (store.tab === 'play') renderPlay(); }, ms + 20);
  }
  const inFinale = () => !!(G && G.over && Date.now() < finaleUntil);
  function finish() {
    if (!G.over) {
      startFinale();
      G.over = true;
      if (!G.counted) {
        G.counted = true;
        if (!G.tutorial) {
          const st = store.stats[G.level] || (store.stats[G.level] = { g: 0, w: 0 });
          st.g++; if (G.s.winner === ME) st.w++;
        }
        store.lastWinner = G.s.winner;
        recordProfile(G.s.winner === ME);
      }
      save();
    }
    renderPlay();
  }

  function myView() { return G.online ? window.CoupGame.mergeView(G.pub, G.mine, ME) : E.view(G.s, ME); }
  function posteriorNow() {
    if (!G) return null;
    try { return O.posterior(myView(), { bluff: S().bluff }); } catch (e) { return null; }
  }
  function claimOddsNow() {
    const pd = G && G.s.pending;
    if (!pd || !(pd.kind === 'challenge' || pd.kind === 'block')) return null;
    const p = pd.kind === 'challenge' ? pd.claimant : pd.actor;
    if (p === ME) return null;
    const char = pd.kind === 'challenge' ? pd.char : E.actionDef(G.s, pd.action).claim;
    if (!char) return null;
    const post = posteriorNow();
    if (!post || !post[p]) return null;
    return pd.denies ? 1 - post[p].has[char] : post[p].has[char];   // Embezzle claims NO Duke
  }

  // "You takes" -> "You take", "Ava blocks You" -> "Ava blocks you", "You's" -> "Your"
  const FIRST = { takes: 'take', steals: 'steal', assassinates: 'assassinate', exchanges: 'exchange', examines: 'examine', launches: 'launch', converts: 'convert', embezzles: 'embezzle', blocks: 'block', challenges: 'challenge', shows: 'show', loses: 'lose', is: 'are', gets: 'get', swaps: 'swap', makes: 'make', lets: 'let' };
  function logLine(e, s) {
    const l = logLine3(e, s);
    if (l) l.txt = l.txt.replace(/^You's /, 'Your ').replace(/^You (\w+)/, (m, w) => 'You ' + (FIRST[w] || w)).replace(/(\S) You(?=\W|$)/g, '$1 you');
    return l;
  }
  function logLine3(e, s) {
    const nm = (i) => (i === ME ? 'You' : s.players[i].name);
    switch (e.t) {
      case 'action': {
        if (e.action === 'convert') return { txt: e.target === e.p ? `${nm(e.p)} pays 1 to change sides` : `${nm(e.p)} pays 2 to convert ${nm(e.target)}`, me: e.p === ME || e.target === ME };
        const tg = e.target >= 0 ? ' ' + nm(e.target) : '';
        return { txt: `${nm(e.p)} ${VERB[e.action]}${tg}${e.claim ? ` (${e.claim})` : e.denies ? ' (no Duke)' : ''}`, me: e.p === ME || e.target === ME };
      }
      case 'block': return { txt: `${nm(e.p)} blocks with ${e.char}`, me: e.p === ME || e.actor === ME };
      case 'noblock': return null;
      case 'challenge': return { txt: `${nm(e.by)} challenges ${nm(e.of)}: ${e.truth ? 'it was true' : e.denies ? 'caught holding a Duke!' : 'caught a bluff!'}`, me: e.by === ME || e.of === ME, big: true };
      case 'reveal': return { txt: `${nm(e.p)} shows no Duke (${e.chars.join(' + ')}), shuffles them in, draws anew`, me: e.p === ME };
      case 'convert': return { txt: `${nm(e.target)} ${e.target === ME ? 'are' : 'is'} now ${SIDE[e.side]}`, me: e.target === ME };
      case 'prove': return { txt: `${nm(e.p)} shows ${e.char}, shuffles it in, draws anew`, me: e.p === ME };
      case 'lose': return { txt: `${nm(e.p)} loses ${e.char}`, me: e.p === ME, big: true };
      case 'out': return { txt: `${nm(e.p)} is out`, me: e.p === ME, big: true };
      case 'gain': return e.action === 'embezzle' ? { txt: `${nm(e.p)} takes ${e.n} from the Almshouse`, me: e.p === ME } : null;
      case 'steal': return { txt: `${nm(e.p)} takes ${e.n} from ${nm(e.target)}`, me: e.p === ME || e.target === ME };
      case 'refund': return { txt: `${nm(e.p)} gets ${e.n} coins back`, me: e.p === ME };
      case 'fail': return e.blocked ? { txt: `${nm(e.p)}'s ${E.ACTIONS[e.action].label} is blocked`, me: e.p === ME } : null;
      case 'exchange': return { txt: `${nm(e.p)} swaps cards with the deck`, me: e.p === ME };
      case 'shown': return { txt: `${nm(e.p)} shows a card to ${nm(e.to)}`, me: e.p === ME || e.to === ME };
      case 'forced': return { txt: `${nm(e.by)} makes ${nm(e.p)} swap it`, me: e.p === ME || e.by === ME };
      case 'kept': return { txt: `${nm(e.by)} lets ${nm(e.p)} keep it`, me: e.p === ME || e.by === ME };
      case 'win': return { txt: `${nm(e.p)} win${e.p === ME ? '' : 's'}!`, me: true, big: true };
      default: return null;
    }
  }
  function logHTML(s) {
    const lines = [];
    for (let i = s.events.length - 1; i >= 0 && lines.length < 80; i--) {
      const l = logLine(s.events[i], s);
      if (l) lines.push(`<div class="${l.big ? 'big' : l.me ? 'me' : ''}">${esc(l.txt)}</div>`);
    }
    return lines.join('') || '<div>Cards dealt. Good luck.</div>';
  }

  function renderPlay() {
    const root = $('#tab-play');
    if (store.tab !== 'play') return;
    logSync();
    if (inRoom()) front = ''; else if (!G && !front) { front = 'cards'; hist(true); }   // no game on the table (quit, or the room is gone): the cards
    if (front === 'cards') { renderCards(root); return; }
    if (front || !G) { root.innerHTML = `<div class="felt tbl-surface tbl-wood-dark">${front ? setupHTML() : lobbyHTML()}</div>`; return; }
    if (!G.online && !G.over && !G.s.pending) { finish(); return; }   // the game just ended
    const s = G.s;
    const pd = s.pending;
    const post = oddsOn() ? posteriorNow() : null;
    const myTurn = pd && isHuman(pd.p);
    const now = Date.now();
    const chars = s.rules.chars;
    // a new question for you: note when it appeared, so a double tap meant for the last one can't answer it
    const pKey = myTurn ? s.events.length + ':' + pd.kind + ':' + s.turnNo : '';
    if (pKey !== promptKey) { promptKey = pKey; promptAt = performance.now(); }

    // --- opponents, seated round the far side (laptop: an arc, outer seats nearer to you)
    const finaleWin = inFinale() ? s.winner : -1;   // the winner's seat glows during the finale
    const nOpp = s.players.length - 1;
    const arc = TK ? (() => { const P = TK.seatPositions(nOpp), lo = Math.min(...P.map((q) => q.y)); return P.map((q) => +((q.y - lo) / 38).toFixed(3)); })() : [];
    const opps = s.players.map((pl, i) => {
      if (i === ME) return '';
      const isAlive = E.alive(pl);
      const reveal = G.over || peekOn();
      const cards = pl.cards.map((cd, k) => {
        const key = i + ':' + k + ':' + cd.c;
        if (cd.dead) {
          const fresh = !shownDead.has(key);
          shownDead.add(key);
          return cardEl(cd.c, { size: 'sm', dead: true, flip: fresh, rot: tilt(key, 9) });
        }
        return cardEl(reveal ? cd.c : null, { size: 'sm', rot: tilt(i + ':' + k, 4) });
      }).join('');
      const bars = post && post[i] ? `<div class="bars" aria-label="odds">${chars.map((c) => `<div class="b" title="${c} ${pctTxt(post[i].has[c])}"><i style="height:${Math.round(post[i].has[c] * 100)}%;background:${COLORS[c]}"></i></div>`).join('')}</div>` : '';
      const sy = says[i] && says[i].until > now ? `<div class="say">${esc(says[i].text)}</div>` : '';
      const isTurn = !G.over && s.ctx && s.ctx.actor === i;
      const targetable = myTurn && pd.kind === 'action' && selAction && isAlive && E.legalActions(s, ME).some((l) => l.action === selAction && l.target === i);
      const targeted = s.ctx && s.ctx.target === i && s.ctx.action;
      const seatInfo = G.online && SNAP && SNAP.seats ? SNAP.seats[i] : null;
      const away = seatInfo && seatInfo.kind === 'human' && !seatInfo.online ? ' <small class="away">away</small>' : '';
      const oi = i < ME ? i : i - 1;   // seat order round the far side of the table
      return `<div class="opp ${isTurn ? 'turn' : ''} ${finaleWin === i ? 'won' : ''} ${isAlive ? '' : 'out'} ${targetable ? 'targetable' : ''} ${targeted ? 'targeted' : ''}" data-opp="${i}" style="--arc:${arc[oi] || 0}">
        ${sy}<div class="top">${s.rules.factions ? facChip(pl.side) : ''}<span class="nm">${esc(pl.name)}${away}</span>${coinPile(pl.coins)}</div>
        <div class="mid"><div class="cards">${cards}</div>${bars}</div></div>`;
    }).join('');

    // --- stage
    const stage = stageHTML();
    // --- me
    const me = s.players[ME];
    const pickMine = myTurn && (pd.kind === 'lose' || pd.kind === 'show');
    const myCards = me.cards.map((cd, k) => {
      if (cd.dead) {
        const key = '0:' + k + ':' + cd.c;
        const fresh = !shownDead.has(key); shownDead.add(key);
        return cardEl(cd.c, { dead: true, flip: false && fresh, rot: k ? 7 : -8 });
      }
      return cardEl(cd.c, { pick: pickMine, data: pickMine ? { card: k } : null, rot: k ? 4 : -5 });
    }).join('');
    const canHint = myTurn && !G.over && !isChal();
    // --- actions
    const legal = myTurn && pd.kind === 'action' ? E.legalActions(s, ME) : [];
    const acts = E.actionsInPlay(s).map((a) => {
      const def = E.actionDef(s, a);
      const ok = legal.some((l) => l.action === a);
      const mine = E.hiddenChars(me);
      let sub = def.claim ? def.claim : a === 'coup' ? '7 coins' : a === 'foreign_aid' ? '+2' : '+1 safe';
      if (a === 'assassinate') sub = '3 · Assassin';
      if (a === 'convert') sub = '1 you · 2 other';
      if (a === 'embezzle') sub = 'No Duke';
      const bluff = (def.claim && !mine.includes(def.claim)) || (def.denies && mine.includes(def.denies));
      const hinted = hint && hint.d && hint.d.action === a;
      return `<button class="act ${selAction === a ? 'sel' : ''} ${hinted ? 'hinted' : ''}" data-act="${a}" ${ok ? '' : 'disabled'}>
        <b>${esc(def.label)}</b><small class="${bluff && ok ? 'bluff' : ''}">${esc(bluff && ok ? sub + ' · bluff' : sub)}</small></button>`;
    }).join('');

    const side = `<div class="side-col">
      <div class="panel" style="margin:0"><h2>Odds <button class="q" data-help="odds" aria-label="Why these odds">?</button></h2>${oddsTable(post)}</div>
      <div class="log">${logHTML(s)}</div></div>`;

    root.innerHTML = `<div class="felt tbl-surface tbl-wood-dark"><div class="playwrap"><div class="game">
      <a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><div class="opps">${opps}</div>
      <button class="log tlog" data-log="1" aria-label="Game log">${myTurn && !G.over && hint && hint.why && pd.kind !== 'exchange' && pd.kind !== 'pick' ? `<div class="why">Hint: ${esc(hint.why)}</div>` : ''}${logHTML(s)}</button>
      <div class="stage"><div class="court"><div class="court-deck" aria-label="Court deck"></div></div><div class="prompt">${stage}</div>${treasuryHTML(s)}</div>
      <div class="me-row${finaleWin === ME ? ' won' : ''}"><div class="cards">${myCards}</div>${coinPile(me.coins)}
        <div class="side">${s.rules.factions ? `<div class="fac-me f${me.side}">${facChip(me.side)}${SIDE[me.side]}</div>` : ''}
          <div class="row">${isChal() ? Profile.markHTML(slotNow()) : ''}${canHint ? '<button class="btn small" data-hint="1">Hint</button>' : ''}${!G.online && !G.daily && !G.over && !isChal() && undoStack.length ? '<button class="btn small" data-undo="1" aria-label="Undo your last move">Undo</button>' : ''}<button class="btn small ghost" data-quit="1">${G.online ? 'Leave' : G.over ? 'Close' : 'Quit'}</button></div></div></div>
      <div class="actions refcard${s.rules.factions ? ' many' : ''}">${acts}</div>
    </div>${side}</div></div>`;
    fitSeats(root);
    drawCourt(root);
    fitTight(root);
    if (COACH) COACH.update();
    requestAnimationFrame(() => fitTight(root));
    if (undealt.size) hideUndealt();

    // flip in newly revealed cards
    requestAnimationFrame(() => requestAnimationFrame(() => root.querySelectorAll('[data-flip]').forEach((el) => el.classList.add('up'))));
    // clear bubbles when they expire
    const nextSay = Object.values(says).filter((x) => x.until > now).map((x) => x.until - now);
    if (nextSay.length) { clearTimeout(renderPlay._t); renderPlay._t = setTimeout(renderPlay, Math.min(...nextSay) + 30); }
  }

  // One opponent's seat up close: their two cards big (lost ones face up), coins, and the odds for them.
  function openSeat(i) {
    const s = G.s, pl = s.players[i];
    if (!pl) return;
    const reveal = G.over || peekOn();
    const cards = pl.cards.map((cd) => cardEl(cd.dead || reveal ? cd.c : null, { size: 'lg', dead: cd.dead })).join('');
    const post = oddsOn() && E.alive(pl) && !G.over ? posteriorNow() : null;
    const chars = s.rules.chars;
    const odds = post && post[i] ? `<table class="oddsT"><tr>${chars.map((c) => `<th><span class="chip" style="background:${COLORS[c]}"></span>${c.slice(0, 4)}</th>`).join('')}</tr>
      <tr>${chars.map((c) => `<td style="color:${scale(post[i].has[c])}">${pctTxt(post[i].has[c])}</td>`).join('')}</tr></table>` : '';
    sheet(`<h3><span class="seat-h">${s.rules.factions ? facChip(pl.side) : ''}${esc(pl.name)} ${coinPile(pl.coins)}</span><button class="btn small ghost" data-s="x">Close</button></h3>
      <div class="body"><div class="choose seat-cards">${cards}</div>${odds}</div>`, () => closeSheet());
  }

  function oddsTable(post) {
    if (!G) return '';
    const s = G.s, chars = s.rules.chars;
    if (!post) return `<p class="muted" style="margin:0">Odds are off ${isChal() ? 'in a challenge game' : 'in Settings'}.</p>`;
    const head = `<tr><th></th>${chars.map((c) => `<th><span class="chip" style="background:${COLORS[c]}"></span>${c.slice(0, 4)}</th>`).join('')}</tr>`;
    const rows = s.players.map((pl, i) => {
      if (i === ME || !post[i]) return '';
      return `<tr><td>${esc(pl.name)}</td>${chars.map((c) => `<td style="color:${scale(post[i].has[c])}">${pctTxt(post[i].has[c])}</td>`).join('')}</tr>`;
    }).join('');
    const v = myView();
    const left = `<tr><td class="muted">Unseen</td>${chars.map((c) => `<td class="muted">${O.unseenCopies(v, c)}</td>`).join('')}</tr>`;
    return `<table class="oddsT">${head}${rows}${left}</table>`;
  }

  function stageHTML() {
    const s = G.s;
    const pd = s.pending;
    const nm = (i) => (i === ME ? 'You' : s.players[i].name);
    if (G.over && inFinale()) {
      const w = s.winner;
      const last = [...s.events].reverse().filter((e) => e.t !== 'win' && e.t !== 'out').map((e) => logLine(e, s)).find(Boolean);
      return `<div class="what finale"><div class="txt"><div class="t1">${w === ME ? 'You win!' : w >= 0 ? esc(nm(w)) + ' wins!' : 'Game over'}</div>
        <div class="t2">${esc(last ? last.txt : '')}</div></div></div>`;
    }
    if (G.over || !pd) {
      const w = s.winner;
      return `<div class="what"><div class="txt"><div class="t1">${w === ME ? 'You win!' : w >= 0 ? esc(nm(w)) + ' wins' : 'Game over'}</div>
        <div class="t2">${w === ME ? 'Last one standing.' : 'See every hidden card and your calls.'}</div></div></div>
        <div class="acts"><button class="btn warm" data-review="1">Review</button>${G.online ? '<button class="btn primary" data-netleave="1">Leave room</button>' : '<button class="btn primary" data-new="1">New game</button>'}</div>`;
    }
    const why = hint && hint.why ? `<div class="why">Hint: ${esc(hint.why)}</div>` : '';
    if (!isHuman(pd.p)) {
      const last = [...s.events].reverse().map((e) => logLine(e, s)).find(Boolean);
      return `<div class="what"><div class="txt"><div class="t1">${esc(last ? last.txt : '')}</div><div class="t2">${esc(nm(pd.p))} is thinking…</div></div></div>`;
    }
    const pctBox = (p) => (p == null || isChal() ? '' : `<div class="pct"><b style="color:${scale(p)}">${pctTxt(p)}</b><small>true <button class="q" data-help="claim" aria-label="How is this worked out">?</button></small></div>`);
    const H = (k) => (hint && hint.d && hint.d[k]);
    switch (pd.kind) {
      case 'action':
        if (selAction === 'convert') {
          const self = E.legalActions(s, ME).some((l) => l.action === 'convert' && l.target === ME);
          return `<div class="what"><div class="txt"><div class="t1">Convert: whose side?</div><div class="t2">Yourself for 1 coin, or tap someone above for 2.</div></div></div>
          <div class="acts">${self ? `<button class="btn warm" data-convself="1">Me · become ${SIDE[1 - s.players[ME].side]}</button>` : ''}<button class="btn" data-cancel="1">Cancel</button></div>${why}`;
        }
        if (selAction) return `<div class="what"><div class="txt"><div class="t1">${esc(E.ACTIONS[selAction].label)}: pick a player</div><div class="t2">${s.rules.factions && E.ACTIONS[selAction].target ? 'Tap someone above (not your own side).' : 'Tap someone above.'}</div></div></div>
          <div class="acts"><button class="btn" data-cancel="1">Cancel</button></div>${why}`;
        return `<div class="what"><div class="txt"><div class="t1">Your turn</div><div class="t2">${pd.mustCoup ? '10+ coins: you must Coup.' : 'Pick an action below.'}</div></div></div>${why}`;
      case 'challenge': {
        const p = claimOddsNow();
        if (pd.denies) {
          return `<div class="what"><div class="txt"><div class="t1">${esc(nm(pd.claimant))} claims no Duke</div><div class="t2">${esc(`to take the Almshouse's ${s.reserve || 0}`)}</div></div>${pctBox(p)}</div>
          <div class="acts"><button class="btn danger ${H('challenge') === true ? 'hinted' : ''}" data-ch="1">Challenge</button><button class="btn ${hint && hint.d && hint.d.challenge === false ? 'hinted' : ''}" data-ch="0">Allow</button></div>${why}`;
        }
        const blockTxt = pd.about === 'block' ? `blocks ${pd.actor === ME ? 'your' : nm(pd.actor) + "'s"} ${E.ACTIONS[pd.action].label}` : (WHAT[pd.action] || '') + (pd.target === ME ? ' from you' : pd.target >= 0 && pd.action !== 'tax' ? ' · ' + nm(pd.target) : '');
        return `<div class="what"><div class="txt"><div class="t1">${esc(nm(pd.claimant))} claims ${esc(pd.char)}</div><div class="t2">${esc(blockTxt)}</div></div>${pctBox(p)}</div>
          <div class="acts"><button class="btn danger ${H('challenge') === true ? 'hinted' : ''}" data-ch="1">Challenge</button><button class="btn ${hint && hint.d && hint.d.challenge === false ? 'hinted' : ''}" data-ch="0">Allow</button></div>${why}`;
      }
      case 'block': {
        const p = claimOddsNow();
        const btns = pd.chars.map((c) => `<button class="btn warm ${H('block') === c ? 'hinted' : ''}" data-blk="${c}">Block · ${c}</button>`).join('');
        const t1 = pd.action === 'foreign_aid' ? `${nm(pd.actor)} takes Foreign aid` : `${nm(pd.actor)} ${VERB[pd.action]} you`;
        return `<div class="what"><div class="txt"><div class="t1">${esc(t1)}</div><div class="t2">Block it?</div></div>${pctBox(p)}</div>
          <div class="acts">${btns}<button class="btn ${hint && hint.d && hint.d.block === null ? 'hinted' : ''}" data-blk="">Allow</button></div>${why}`;
      }
      case 'lose':
        return `<div class="what"><div class="txt"><div class="t1">Lose a card</div><div class="t2">${pd.reason === 'challenge' ? 'You lost the challenge.' : pd.reason === 'bluff' ? 'Your bluff was caught.' : 'You were hit by a ' + (pd.reason === 'coup' ? 'Coup' : 'killing') + '.'} Tap the card to give up.</div></div></div>${why}`;
      case 'show':
        return `<div class="what"><div class="txt"><div class="t1">Show ${esc(nm(pd.by))} a card</div><div class="t2">Tap the card they get to see.</div></div></div>${why}`;
      case 'examine':
        return `<div class="what"><div class="txt"><div class="t1">${esc(nm(pd.target))} shows: ${esc(pd.char)}</div><div class="t2">Make them swap it for a random card?</div></div>${cardEl(pd.char, { size: 'sm' })}</div>
          <div class="acts"><button class="btn warm" data-exam="1">Swap it</button><button class="btn" data-exam="0">Let them keep it</button></div>${why}`;
      case 'exchange': case 'pick':
        return `<div class="what"><div class="txt"><div class="t1">${pd.kind === 'pick' ? 'Pick your card' : 'Exchange'}</div><div class="t2">Choose what to keep.</div></div></div>
          <div class="acts"><button class="btn primary" data-openx="1">Choose cards</button></div>`;
    }
    return '';
  }

  function openExchange() {
    const pd = G.s.pending;
    let chosen = [];
    const draw = () => {
      const opts = pd.options.map((c, i) => cardEl(c, { size: 'lg', pick: true, chosen: chosen.includes(i), data: { s: 'c' + i } })).join('');
      const why = hint && hint.why ? `<div class="why" style="color:var(--warm);font-size:13px">Hint: ${esc(hint.why)}</div>` : '';
      sheet(`<h3>${pd.kind === 'pick' ? 'Keep 1 card' : 'Keep ' + pd.keep + ' of ' + pd.options.length}${isChal() ? '' : '<button class="btn small" data-s="hint">Hint</button>'}</h3>
        <div class="body"><p class="muted" style="margin:0 0 4px">${pd.kind === 'pick' ? 'The other 4 leave the game face down.' : 'The rest go back into the deck.'}</p>
        <div class="choose">${opts}</div>${why}</div>
        <div class="foot"><button class="btn primary" data-s="ok" ${chosen.length === pd.keep ? '' : 'disabled'}>Keep ${chosen.length}/${pd.keep}</button></div>`,
      (k) => {
        if (k === 'hint') { askHint(); draw(); return; }
        if (k === 'ok') { if (chosen.length !== pd.keep) return; closeSheet(); human({ keep: chosen.slice() }); return; }
        if (k[0] === 'c') {
          const i = +k.slice(1);
          if (chosen.includes(i)) chosen = chosen.filter((x) => x !== i);
          else { chosen.push(i); if (chosen.length > pd.keep) chosen.shift(); }
          draw();
        }
      });
      // no closing by tapping outside: the choice is required
      const back = $('.sheet-back'); if (back) back.removeAttribute('data-close');
    };
    draw();
  }

  function askHint() {
    const s = G.s, pd = s.pending;
    if (!pd || !isHuman(pd.p)) return;
    const r = AI.decide(myView(), pd, 'hard', Math.random, pd.kind === 'action' ? E.legalActions(s, ME) : null, s.rules);
    hint = { d: r.d, why: r.why || 'No strong preference here.' };
    if (!G.online && !G.tutorial && !G.helped) { G.helped = true; save(); }
    if (pd.kind === 'action' && r.d.target >= 0) hint.why += ` Target: ${s.players[r.d.target].name}.`;
    if ((pd.kind === 'lose' || pd.kind === 'show') && r.d.card != null) hint.why = r.why;
  }

  // ---- after the game: what was true, which calls were right
  function openReview() {
    const s = G.s;
    const nm = (i) => (i === ME ? 'You' : s.players[i].name);
    const items = [];
    let right = 0, wrong = 0, missed = 0, myBluffs = 0, caught = 0;
    const callsByEi = {};
    for (const c of G.calls) callsByEi[c.ei] = c;
    s.events.forEach((e, ei) => {
      if (!((e.t === 'action' && e.claim) || e.t === 'block')) return;
      const char = e.t === 'block' ? e.char : e.claim;
      const truth = e._true;
      const ch = s.events.slice(ei + 1).find((x) => x.t === 'challenge' && x.of === e.p && x.char === char);
      const challenged = ch && s.events.indexOf(ch) < (s.events.slice(ei + 1).findIndex((x) => x.t === 'turn') + ei + 1 || Infinity);
      const call = callsByEi[ei];
      let tag = '', cls = '', note = '';
      if (e.p === ME) {
        if (!truth) { myBluffs++; if (challenged) caught++; }
        tag = truth ? 'TRUE' : challenged ? 'CAUGHT' : 'BLUFF OK'; cls = truth ? 'ok' : challenged ? 'no' : 'ok';
        note = `You claimed ${char}${truth ? '' : ' (bluff)'}`;
      } else if (call) {
        const good = call.challenged ? !truth : truth;
        if (good) right++; else if (call.challenged) wrong++; else missed++;
        tag = good ? 'RIGHT' : call.challenged ? 'WRONG' : 'MISSED';
        cls = good ? 'ok' : call.challenged ? 'no' : 'meh';
        note = `${nm(e.p)} claimed ${char}: ${truth ? 'true' : 'a bluff'}. You ${call.challenged ? 'challenged' : 'allowed it'}${call.pTrue != null ? ` (odds said ${pctTxt(call.pTrue)} true)` : ''}.`;
      } else {
        tag = truth ? 'TRUE' : 'BLUFF'; cls = truth ? 'ok' : 'meh';
        note = `${nm(e.p)} claimed ${char}${challenged ? ' (challenged)' : ''}`;
      }
      items.push(`<div class="rv"><span class="tag ${cls}">${tag}</span><span>${esc(note)}</span></div>`);
    });
    // calibration: average odds shown vs how often it was true
    const shown = G.calls.filter((c) => c.pTrue != null);
    const avgShown = shown.length ? shown.reduce((a, c) => a + c.pTrue, 0) / shown.length : null;
    const realTrue = shown.length ? shown.filter((c) => s.events[c.ei] && s.events[c.ei]._true).length / shown.length : null;
    const hands = s.players.map((pl, i) => `<div><b>${esc(nm(i))}</b>${pl.cards.map((c) => cardEl(c.c, { size: 'sm', dead: c.dead })).join('')}</div>`).join('');
    sheet(`<h3>Review<button class="btn small ghost" data-s="x">Close</button></h3>
      <div class="body">
        <div class="sumrow"><div><b style="color:var(--good)">${right}</b><small>right calls</small></div><div><b style="color:var(--bad)">${wrong}</b><small>wrong challenges</small></div>
          <div><b style="color:var(--warm)">${missed}</b><small>bluffs let by</small></div><div><b>${caught}/${myBluffs}</b><small>your bluffs caught</small></div></div>
        ${avgShown != null ? `<p class="muted" style="margin:4px 0">Odds shown averaged <b>${pctTxt(avgShown)}</b> true; <b>${pctTxt(realTrue)}</b> really were.</p>` : ''}
        <div class="label" style="margin-top:8px">Final hands</div><div class="hands-reveal">${hands}</div>
        <div class="label" style="margin-top:8px">Every claim</div>${items.join('') || '<p class="muted">No claims were made.</p>'}
      </div>`, () => closeSheet());
  }

  // ======================================================================
  //   ONLINE (shared online.js: room code, any seat a person or a computer)
  // ======================================================================
  let NET = null;       // the online room object
  let SNAP = null;      // its latest snapshot
  let netBusy = false;
  async function netRoom() {
    if (NET) return NET;
    const mod = await import(new URL('js/online.js?v=b68202f2', document.baseURI).href);
    NET = mod.createOnline({ game: window.CoupGame.game, gameId: 'coup', botDelayMs: SPEED[S().speed] });
    NET.on('change', onSnap);
    NET.on('error', (msg) => toast(netMsg(msg && msg.message || msg)));
    return NET;
  }
  // "Find players": lists waiting rooms; one tap types the code and presses Join.
  import(new URL('js/online.js?v=b68202f2', document.baseURI).href).then((mod) => {
    mod.findPlayers({ online: () => netRoom(), code: '#netCode', join: '.sheet [data-s="join"]', create: '.sheet [data-s="create"]' });
  }).catch(() => {});
  // a browser's technical error ("Importing a module script failed.") in words a player understands
  function netMsg(m) {
    m = String(m || '');
    return !m || /import|module|fetch|network|load|offline|unavailable|timeout|failed/i.test(m) ? 'Can\'t reach the online server. Check your connection and try again.' : m;
  }
  function netName() { return (store.netName || '').trim().slice(0, 14) || 'Player'; }
  async function netCreate() {
    if (netBusy) return; netBusy = true;
    try {
      const room = await netRoom();
      const n = 1 + Math.max(1, Math.min(5, S().opps));
      const seats = [{ kind: 'human', name: netName() }].concat(Array.from({ length: n - 1 }, () => 'empty'));
      const r = await room.createRoom({ name: netName(), seats, options: { level: S().level, inquisitor: S().inquisitor, twoDeal: S().twoDeal, factions: !!S().factions } });
      if (!r.ok) toast(r.message ? netMsg(r.message) : 'Could not make a room.');
      else { store.netOn = true; save(); closeSheet(); }
    } catch (e) { toast('Online play could not load. Check the connection.'); }
    netBusy = false; renderPlay();
  }
  async function netJoin(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^([0-9]{2}|[A-Z0-9]{4,8})$/.test(code)) { toast('Type the room code.'); return; }
    if (netBusy) return; netBusy = true;
    toast('Looking for room ' + code + '…');
    try {
      const room = await netRoom();
      const r = await room.joinRoom(code, netName());
      if (!r.ok) toast(r.message ? netMsg(r.message) : 'Could not join.');
      else { store.netOn = true; save(); closeSheet(); }
    } catch (e) { toast('Online play could not load. Check the connection.'); }
    netBusy = false; renderPlay();
  }
  async function netLeave() {
    const room = NET;
    rejoin = false;
    if (Profile) Profile.abandon('online');
    NET = null; SNAP = null; G = null; ME = 0;
    store.netOn = false; save();
    closeSheet(); renderPlay();
    if (room) { try { await room.leave(); } catch (e) { /* already gone */ } }
  }
  async function netAct(d) {
    if (!NET) return;
    G.sent = true; renderPlay();
    const r = await NET.act(d);
    netLog({ t: 'act', d, ok: !!(r && r.ok) });
    if (!r || !r.ok) { G.sent = false; fxError(); toast(r && r.message ? netMsg(r.message) : 'That move did not go through.'); renderPlay(); }
  }
  // last few online events, for tests and bug reports (window.__coup.netLog)
  const NETLOG = [];
  function netLog(x) { NETLOG.push(x); if (NETLOG.length > 30) NETLOG.shift(); }
  function onSnap(snap) {
    SNAP = snap;
    if (snap) netLog({ t: 'snap', st: snap.status, toAct: snap.toAct, turn: snap.pub && snap.pub.turnNo, pd: snap.mine && snap.mine.pending ? snap.mine.pending.kind : '', err: snap.error || '' });
    if (snap && snap.status !== 'none') rejoin = false;
    if (!snap || ['none', 'closed', 'left'].includes(snap.status)) {
      if (snap && snap.status === 'closed') toast('The host closed the room.');
      if (Profile && snap && snap.status !== 'none') Profile[snap.status === 'closed' ? 'cancel' : 'abandon']('online');
      if (snap && snap.status !== 'none') { NET = null; store.netOn = false; save(); }
      SNAP = null; G = null; ME = 0;
      renderPlay(); return;
    }
    if (front) { front = ''; if (store.tab === 'play') hist(); }   // into the room, over the cards
    if ((snap.status === 'playing' || snap.status === 'finished') && snap.pub) {
      const fresh = !G || !G.online;
      if (fresh) {
        GEN++;                       // stop any local game loop
        G = { online: true, calls: [], over: false, level: snap.pub.level, seen: 0 };
        shownDead = new Set(); hint = null; selAction = null;
        for (const k in says) delete says[k];
      }
      ME = snap.mySeat;
      G.pub = snap.pub; G.mine = snap.mine;
      G.s = window.CoupGame.stateFromView(snap.pub, snap.mine, ME);
      (snap.seats || []).forEach((st, i) => { if (G.s.players[i] && st.name) G.s.players[i].name = st.name; });
      G.sent = false;
      const evs = G.s.events;
      if (!fresh && evs.length > G.seen) noteEvents(evs.slice(G.seen));
      if (fresh && evs.filter((e) => e.t === 'turn').length === 1 && evs.length <= 2) { const s0 = G.s; setTimeout(() => fxDeal(s0), 0); }   // a brand-new game: deal sounds
      G.seen = evs.length;
      const wasOver = G.over;
      G.over = snap.status === 'finished' || G.s.winner >= 0;
      if (!fresh && !wasOver && G.over) startFinale();
      logSync(); recordOnline();
      const pd = G.s.pending;
      if (!G.over && pd && pd.p === ME && (pd.kind === 'exchange' || pd.kind === 'pick')) {
        if (!$('.sheet .choose')) openExchange();
      }
    } else {
      G = null;                      // lobby
    }
    if (store.tab === 'play') renderPlay();
  }
  function lobbyHTML() {
    const sn = SNAP || {};
    if (!sn.seats) return `<div class="setup-wrap"><div class="panel"><h2>Online</h2><p class="muted">${sn.status === 'joining' ? 'Asking the host to let you in…' : 'Connecting…'}</p>
      <button class="btn" data-netleave="1" style="width:100%">Cancel</button></div></div>`;
    const o = sn.options || {};
    const seats = sn.seats.map((st, i) => {
      const who = st.kind === 'empty' ? '<span class="muted">Open seat</span>' : esc(st.name) + (st.kind === 'computer' ? ' <span class="muted">· computer</span>' : '') + (i === sn.mySeat ? ' <span class="muted">· you</span>' : '') + (st.isHost ? ' <span class="muted">· host</span>' : '');
      const btn = sn.isHost && i !== sn.mySeat && st.kind !== 'human' ? `<button class="btn small" data-seat="${i}">${st.kind === 'empty' ? 'Computer' : 'Open'}</button>` : '';
      return `<div class="seatrow"><span class="dot ${st.kind === 'human' && !st.online ? 'off' : st.kind}"></span><span class="nm">${who}</span>${btn}</div>`;
    }).join('');
    const lv = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }[o.level] || 'Medium';
    const vars = [o.inquisitor ? 'Inquisitor' : '', o.twoDeal && sn.seats.length === 2 ? '2-player deal' : '', o.factions ? 'Factions' : ''].filter(Boolean).join(' · ');
    return `<div class="setup-wrap">
      <div class="panel lobby"><h2>Room code <button class="q" data-help="online" aria-label="How online works">?</button></h2>
        <div class="code">${esc(sn.code || '')}</div>
        <p class="muted" style="margin:0">Friends open this site, tap Online, and type the code.</p></div>
      <div class="panel"><h2>Seats</h2>${seats}
        <p class="muted" style="margin:8px 0 0;font-size:13px">Computers play ${lv}${vars ? ' · ' + vars : ''}. Open seats left at the start become computers.</p></div>
      ${sn.isHost ? '<button class="btn primary" data-netstart="1" style="width:100%;min-height:50px;font-size:17px">Start game</button>' : '<p class="muted" style="text-align:center">Waiting for the host to start…</p>'}
      <button class="btn ghost" data-netleave="1" style="width:100%;margin-top:8px">Leave room</button>
    </div>`;
  }
  function openOnline() {
    sheet(`<h3>Play online <button class="btn small ghost" data-s="x">Close</button></h3>
      <div class="body">
        <label class="field"><span>Your name</span><input type="text" maxlength="14" id="netName" value="${esc(store.netName || '')}" placeholder="Name" autocomplete="nickname"></label>
        <button class="btn primary" data-s="create" style="width:100%;min-height:46px">Make a room</button>
        <p class="muted" style="margin:2px 0 10px;font-size:13px">${1 + S().opps} seats (your Opponents setting). You pick which are friends and which are computers.</p>
        <div class="label">Or join one</div>
        <div class="row" style="gap:8px"><input type="text" id="netCode" maxlength="12" placeholder="CODE" autocapitalize="characters" autocomplete="off" spellcheck="false" style="flex:1;text-transform:uppercase;letter-spacing:4px;font-weight:700"><button class="btn warm" data-s="join">Join</button></div>
      </div>`,
    (k) => {
      const nameEl = $('#netName');
      if (nameEl) { store.netName = nameEl.value.trim().slice(0, 14); save(); }
      if (k === 'x') { closeSheet(); return; }
      if (!store.netName) { toast('Type your name first.'); if (nameEl) nameEl.focus(); return; }
      if (k === 'create') netCreate();
      if (k === 'join') netJoin(($('#netCode') || {}).value);
    });
  }

  function meLabel() {
    let st = null; try { st = Profile.stats(); } catch (e) { /* storage blocked */ }
    return Profile.avatarSVG(Profile.avatar, 24) + '<span>My stats</span>' + (st ? `<small class="wl">Won ${st.wins} · Lost ${st.losses}</small>` : '');
  }
  function dailyLabel() {
    let done = false; try { done = Profile.daily.played(Profile.daily.date()); } catch (e) { /* storage blocked */ }
    return '<span>Daily game</span>' + `<small class="wl">${done ? 'Played today' : 'vs 3 Hard computers'}</small>`;
  }
  function startDaily() {
    if (!Profile) return;
    const day = Profile.daily.date();
    if (G && G.online) { Profile.closePanel(); toast('Leave the online room first.'); return; }
    const g = localGame();
    if (g && g.daily === day && !g.over) { Profile.closePanel(); setTab('play', false, ''); return; }   // today's goes on
    if (Profile.daily.played(day)) { Profile.openPanel({ tab: 'daily' }); return; }
    Profile.closePanel();
    askNew(() => newGame({ daily: day }, true));
  }
  // ---- the first screen (js/start.js, the look shared with other games; pictures js/start-art.js)
  const CARDS = [
    { id: 'base', name: 'Base game', sub: '5 characters, 2–6 players' },
    { id: 'inquisitor', name: 'Inquisitor', sub: 'Replaces all 3 Ambassadors' },
    { id: 'factions', name: 'Factions', sub: 'Two sides; Convert and Embezzle' },
    { id: 'two', name: '2-player deal', sub: 'Official setup for 1 opponent' },
  ];
  // A card sets its own variant and leaves the other two off; the setup it opens has all three switches.
  function pickCard(id) {
    const st = S();
    st.inquisitor = id === 'inquisitor'; st.factions = id === 'factions'; st.twoDeal = id === 'two';
    if (id === 'two') { if (st.opps !== 1) store.oppsWas = st.opps; st.opps = 1; }
    else if (store.oppsWas) { if (st.opps === 1) st.opps = store.oppsWas; store.oppsWas = 0; }   // the number you had before that card
    setTab('play', false, 'new');
  }
  function dailyDone() { try { return Profile.daily.played(Profile.daily.date()); } catch (e) { return false; } }
  function renderCards(root) {
    const g = store.game && store.game.s ? store.game : null, r = g && g.s.rules;
    const now = !g ? '' : r.factions ? 'factions' : r.chars.includes('Inquisitor') ? 'inquisitor' : r.twoPlayerDeal ? 'two' : 'base';
    if (!$('.felt > .st', root)) root.innerHTML = '<div class="felt tbl-surface tbl-wood-dark"><div class="front-top"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><h1>Coup</h1></div><div class="st"></div></div>';
    START.show($('.felt > .st', root), {
      cards: CARDS.map((c) => Object.assign({ art: window.CoupStartArt(c.id), now: c.id !== now ? '' : g.over ? 'Game over' : 'Playing' }, c)),
      cont: !g ? '' : (g.tutorial ? 'Guided game' : g.daily ? 'Daily' : variantOf(g.s)) + ' · ' + g.s.players.length + ' players · ' + (g.over ? 'Game over' : 'Turn ' + g.s.turnNo),
      links: [['online', 'Play online']].concat(Profile ? [['daily', dailyDone() ? 'Daily ✓' : 'Daily game'], ['stats', 'My stats']] : []),
      pick: pickCard,
      rules: COACH ? (id) => { if (id === 'two') help(HELP.twodeal); else openRules({ inquisitor: 'chars', factions: 'factions' }[id]); } : null,
      go: () => setTab('play', false, ''),
      link: (k) => { if (k === 'daily') startDaily(); else if (k === 'stats') Profile.openPanel(); else { if (COACH) COACH.closeOffer(); openOnline(); } },
    });
  }
  const sw = (key) => `<label class="switch"><input type="checkbox" data-sw="${key}" ${S()[key] ? 'checked' : ''}><span></span></label>`;
  // the three variants: the same switches in the setup and in Settings
  const variantRows = () => `<div class="setrow"><div class="k">Inquisitor<small>Replaces all 3 Ambassadors</small></div>${sw('inquisitor')}</div>
      <div class="setrow"><div class="k">2-player deal <button class="q" data-help="twodeal">?</button><small>Official setup for 1 opponent</small></div>${sw('twoDeal')}</div>
      <div class="setrow"><div class="k">Factions <button class="q" data-help="factions">?</button><small>Two sides; Convert and Embezzle</small></div>${sw('factions')}</div>`;
  function setupHTML() {
    const st = S();
    const lv = (k, label, note) => `<button class="${st.level === k ? 'on' : ''}" data-level="${k}">${label}<small>${note}</small></button>`;
    const str = strength && strength.strength;
    const pc = (o, k) => (o ? Math.round(o[k]) + '%' : '');
    const notes = str ? {
      easy: 'plays honest',
      medium: `beats Easy ${pc(str.mediumVsEasy, 'medium')}`,
      hard: `wins ${pc(str.threeWay, 'hard')} 3-way`,
    } : { easy: 'plays honest', medium: 'counts cards', hard: 'reads the table' };
    const rec = ['easy', 'medium', 'hard'].map((k) => `<span>${k[0].toUpperCase() + k.slice(1)} ${store.stats[k].w}/${store.stats[k].g}</span>`).join('');
    const chars = (st.inquisitor ? E.INQ_CHARS : E.BASE_CHARS);
    return `<div class="setup-wrap new">
      <div class="hero">${START.back('Back')}<div class="fan">${chars.map((c) => cardEl(c)).join('')}</div><h1>New game</h1></div>
      <div class="panel"><h2>Opponents</h2><div class="seg">${[1, 2, 3, 4, 5].map((n) => `<button class="${st.opps === n ? 'on' : ''}" data-opps="${n}">${n}</button>`).join('')}</div></div>
      <div class="panel"><h2>Computer level <button class="q" data-help="strength" aria-label="How strong">?</button></h2>
        <div class="seg">${lv('easy', 'Easy', notes.easy)}${lv('medium', 'Medium', notes.medium)}${lv('hard', 'Hard', notes.hard)}</div></div>
      <div class="panel vars">${variantRows()}</div>
      ${Profile ? `<div class="chal-row">${Profile.challengeHTML()}</div>` : ''}
      <div class="row" style="gap:8px"><button class="btn primary" data-new="1" style="flex:2;min-height:50px;font-size:17px">Deal</button><button class="btn" data-online="1" style="flex:1;min-height:50px">Online</button></div>
      ${Profile ? `<div class="row pf-row"><button class="btn pf-open me-btn" data-me="1" aria-label="My stats">${meLabel()}</button><button class="btn daily-btn" data-daily="1">${dailyLabel()}</button></div>` : `<div class="record">Your wins: ${rec}</div>`}
    </div>`;
  }

  // ======================================================================
  //   TABLE (real-table companion)
  // ======================================================================
  let tAnswer = null;   // multi-select scratch for "Your cards now?"
  function tableState() { return store.table; }
  function renderTable() {
    const root = $('#tab-table');
    const tb = tableState();
    if (!tb) { root.innerHTML = tableSetupHTML(); return; }
    const d = T.derive(tb.setup, tb.turns);
    const v = T.oddsView(d);
    const post = S().showOdds ? safePost(v, tb) : null;
    const chars = d.rules.chars;
    const nm = (i) => (i === d.me ? 'You' : d.players[i].name);
    if (!tb.partial || tb.partial.actor == null) tb.partial = { actor: d.next };
    const t = tb.partial;
    const players = d.players.map((p, i) => {
      const deadCards = p.dead.map((c) => cardEl(c, { size: 'sm', dead: true })).join('');
      const live = i === d.me ? d.myCards.filter((m) => !m.dead).map((m) => cardEl(m.c, { size: 'sm' })).join('') : Array.from({ length: Math.max(0, p.hidden) }, () => cardEl(null, { size: 'sm' })).join('');
      const bars = post && post[i] ? `<div class="bars">${chars.map((c) => `<div class="b" title="${c} ${pctTxt(post[i].has[c])}"><i style="height:${Math.round(post[i].has[c] * 100)}%;background:${COLORS[c]}"></i></div>`).join('')}</div>` : '';
      return `<div class="tp ${t.actor === i && d.winner < 0 ? 'turn' : ''} ${p.alive ? '' : 'out'}"><div class="cards" style="display:flex;gap:3px">${live}${deadCards}</div>
        <div class="info"><div class="nm">${esc(nm(i))}</div><div class="sub">${coin(p.coins)}</div></div>${bars}</div>`;
    }).join('');

    let ask;
    if (d.winner >= 0) {
      ask = `<div class="ask"><div class="t1" style="font-weight:750">${esc(nm(d.winner))} win${d.winner === d.me ? '' : 's'}!</div>
        <div class="opts"><button class="btn" data-tundo="1">Undo</button><button class="btn primary" data-tnew="1">New table</button></div></div>`;
    } else {
      const q = T.nextQuestion(tb.setup, tb.turns, t);
      const p = q && q.claim ? T.claimOdds(tb.setup, tb.turns, t, q, O, S().bluff) : null;
      const head = `<div class="row between"><div><div style="font-weight:750">${t.actor === d.me ? 'Your' : esc(nm(t.actor)) + "'s"} turn${t.action ? ' · ' + esc(E.ACTIONS[t.action].label) : ''}${t.target != null ? ' → ' + esc(nm(t.target)) : ''}</div>
        <div class="muted" style="font-size:13px">${esc(q ? youAsk(q.ask, d) : '')}</div></div>
        ${p != null ? `<div class="pct"><b style="color:${scale(p)}">${pctTxt(p)}</b><small>true <button class="q" data-help="claim">?</button></small></div>` : ''}</div>`;
      let opts = '';
      if (q && q.multi) {
        tAnswer = tAnswer || [];
        opts = q.options.map((o) => { const n = tAnswer.filter((x) => x === o.value).length; return `<button class="btn small ${n ? 'warm' : ''}" data-tmulti="${esc(o.value)}">${esc(o.label)}${n > 1 ? ' ×' + n : ''}</button>`; }).join('') +
          `<button class="btn small primary" data-tmok="1" ${tAnswer.length === q.multi ? '' : 'disabled'}>Done ${tAnswer.length}/${q.multi}</button>`;
      } else if (q) {
        opts = q.options.map((o, k) => `<button class="btn small ${o.char ? '' : ''}" data-tq="${k}">${o.char ? `<span class="chip" style="background:${COLORS[o.char]}"></span>` : ''}${esc(o.label)}</button>`).join('');
      }
      const back = (t.action || q && q.id !== 'action') ? '<button class="btn small ghost" data-tback="1">Start turn over</button>' : '';
      const change = q && q.id === 'action' ? '<button class="btn small ghost" data-tactor="1">Someone else</button>' : '';
      ask = `<div class="ask">${head}<div class="opts">${opts}</div><div class="row" style="margin-top:6px">${back}${change}</div></div>`;
    }
    const lines = tb.turns.map((tn) => T.describe(tb.setup, d, tn)).reverse().map((l) => `<div>${esc(l)}</div>`).join('') || '<div>Record each turn as it happens.</div>';
    const log = `<div class="log">${lines}</div>`;
    const tools = `<div class="row"><button class="btn small" data-tundo="1" ${tb.turns.length ? '' : 'disabled'}>Undo turn</button><span style="flex:1"></span><button class="btn small ghost" data-tnew="1">New table</button></div>`;
    const side = `<div class="side-col"><div class="panel" style="margin:0"><h2>Odds <button class="q" data-help="odds">?</button></h2>${tableOdds(d, post)}</div>${log}</div>`;
    root.innerHTML = `<div class="tblwrap"><div class="tbl"><div class="tplayers ${d.players.length >= 5 ? 'many' : ''}">${players}</div>${ask}${log}${tools}</div>${side}</div>`;
  }
  // the companion's questions use names; say "you" for your own seat
  function youAsk(txt, d) {
    if (d.me < 0) return txt;
    const n = d.players[d.me].name;
    if (txt.startsWith(n + ': ')) { const r = txt.slice(n.length + 2); return r[0].toUpperCase() + r.slice(1); }
    if (txt.startsWith(n + ' lost ')) return 'Which card did you lose?';
    if (txt.startsWith(n + ' turned over ')) return 'Which card did you turn over?';
    return txt.split('Did ' + n + ' ').join('Did you ');
  }
  function safePost(v, tb) {
    try {
      const learned = friendBluff(tb.setup.names);
      return O.posterior(v, { bluff: S().bluff, bluffBy: learned });
    } catch (e) { return null; }
  }
  function tableOdds(d, post) {
    if (!post) return '<p class="muted" style="margin:0">Odds are off in Settings.</p>';
    const chars = d.rules.chars;
    const head = `<tr><th></th>${chars.map((c) => `<th><span class="chip" style="background:${COLORS[c]}"></span>${c.slice(0, 4)}</th>`).join('')}</tr>`;
    const rows = d.players.map((pl, i) => (i === d.me || !post[i] ? '' : `<tr><td>${esc(pl.name)}</td>${chars.map((c) => `<td style="color:${scale(post[i].has[c])}">${pctTxt(post[i].has[c])}</td>`).join('')}</tr>`)).join('');
    return `<table class="oddsT">${head}${rows}</table>`;
  }
  // Friends' bluffing habits across past table games (by name): caught / challenged.
  function friendStats() {
    const out = {};
    const games = (store.tableArchive || []).concat(store.table ? [store.table] : []);
    for (const g of games) {
      const d = T.derive(g.setup, g.turns);
      for (const e of d.events) {
        if (e.t !== 'challenge') continue;
        const name = g.setup.names[e.of];
        if (e.of === g.setup.me) continue;
        const o = out[name] || (out[name] = { tested: 0, caught: 0 });
        o.tested++; if (!e.truth) o.caught++;
      }
    }
    return out;
  }
  function friendBluff(names) {
    const fs = friendStats();
    const prior = S().bluff, w = 4;
    return names.map((n) => { const f = fs[n]; return f ? (prior * w + f.caught) / (w + f.tested) : prior; });
  }
  function tableSetupHTML() {
    const ts = store.tableDraft || (store.tableDraft = { n: 4, names: ['You', 'Ann', 'Ben', 'Cal', 'Dee', 'Eve'], me: 0, myCards: [], first: 0 });
    const chars = S().inquisitor ? E.INQ_CHARS : E.BASE_CHARS;
    const nameInputs = Array.from({ length: ts.n }, (_, i) => `<input type="text" maxlength="14" value="${esc(ts.names[i] || '')}" data-tname="${i}" aria-label="Player ${i + 1} name">`).join('');
    const meSeg = `<div class="seg" style="flex-wrap:wrap">${Array.from({ length: ts.n }, (_, i) => `<button class="${ts.me === i ? 'on' : ''}" data-tme="${i}">${esc(ts.names[i] || 'P' + (i + 1))}</button>`).join('')}<button class="${ts.me === -1 ? 'on' : ''}" data-tme="-1">Watching</button></div>`;
    const firstSeg = `<div class="seg" style="flex-wrap:wrap">${Array.from({ length: ts.n }, (_, i) => `<button class="${ts.first === i ? 'on' : ''}" data-tfirst="${i}">${esc(ts.names[i] || 'P' + (i + 1))}</button>`).join('')}</div>`;
    const mine = ts.me >= 0 ? `<div class="panel"><h2>Your 2 cards <span class="muted" style="font-size:12px;font-weight:500">${ts.myCards.length}/2</span></h2>
      <div class="row" style="flex-wrap:wrap;gap:6px">${chars.map((c) => { const n = ts.myCards.filter((x) => x === c).length; return `<button class="btn small ${n ? 'warm' : ''}" data-tcard="${c}"><span class="chip" style="background:${COLORS[c]}"></span>${c}${n > 1 ? ' ×2' : ''}</button>`; }).join('')}</div></div>` : '';
    const ok = ts.me < 0 || ts.myCards.length === 2;
    return `<div class="setup-wrap" style="overflow-y:auto">
      <div class="panel"><h2>Players at the table <button class="q" data-help="table">?</button></h2>
        <div class="seg" style="margin-bottom:8px">${[2, 3, 4, 5, 6].map((n) => `<button class="${ts.n === n ? 'on' : ''}" data-tn="${n}">${n}</button>`).join('')}</div>
        <div class="namegrid">${nameInputs}</div></div>
      <div class="panel"><h2>Which one is you?</h2>${meSeg}</div>
      ${mine}
      <div class="panel"><h2>Who goes first?</h2>${firstSeg}</div>
      <button class="btn primary" data-tstart="1" ${ok ? '' : 'disabled'} style="width:100%;min-height:50px">Start tracking</button>
    </div>`;
  }

  // ======================================================================
  //   LEARN
  // ======================================================================
  const ABOUT = {
    Duke: ['Tax: take 3 coins', 'Blocks Foreign aid'],
    Assassin: ['Pay 3: target loses a card', '—'],
    Captain: ['Steal 2 coins from a player', 'Blocks stealing'],
    Ambassador: ['Exchange: draw 2, return 2', 'Blocks stealing'],
    Contessa: ['—', 'Blocks assassination'],
    Inquisitor: ['Exchange 1, or look at a card', 'Blocks stealing'],
  };
  let calc = { unseen: 13, copies: 3, hand: 2 };
  function hyper(U, x, k) { return 1 - O.binom(U - x, k) / O.binom(U, k); }
  function renderLearn() {
    const root = $('#tab-learn');
    const chars = S().inquisitor ? E.INQ_CHARS : E.BASE_CHARS;
    const rows = chars.map((c) => `<tr><td><span class="chip" style="background:${COLORS[c]}"></span><b>${c}</b></td><td>${ABOUT[c][0]}</td><td>${ABOUT[c][1]}</td></tr>`).join('');
    const st = strength;
    const strengthBlock = st ? `
      <table><tr><th>Match</th><th>Win rate</th></tr>
      <tr><td>Hard vs Easy (1 on 1)</td><td>Hard ${st.strength.hardVsEasy.hard}%</td></tr>
      <tr><td>Hard vs Medium (1 on 1)</td><td>Hard ${st.strength.hardVsMedium.hard}%</td></tr>
      <tr><td>Medium vs Easy (1 on 1)</td><td>Medium ${st.strength.mediumVsEasy.medium}%</td></tr>
      <tr><td>Easy, Medium, Hard together</td><td>Hard ${st.strength.threeWay.hard}% · Medium ${st.strength.threeWay.medium}% · Easy ${st.strength.threeWay.easy}%</td></tr>${st.strength.hardVs3Medium ? `
      <tr><td>Hard vs 3 Medium</td><td>Hard ${st.strength.hardVs3Medium.hard}% (fair share 25%)</td></tr>` : ''}</table>
      <p>Measured ${esc(st.strengthMade || st.made)} by playing ${st.strength.games.duel} games per pairing with seats rotated (a fair coin would be 50%, or 33% three ways).</p>` : '<p>Loading…</p>';
    const handRows = st ? st.hands.rows.map((r) => {
      const w = r.win;
      return `<div class="barrow"><span>${esc(r.hand.replace('+', ' + '))}</span><div class="track"><i style="width:${Math.min(100, w * 2)}%;background:${scale((w - 20) / 26)}"></i></div><b>${w}%</b></div>`;
    }).join('') : '';
    const seatRows = st ? Object.entries(st.seats).map(([n, o]) => `<tr><td>${n} players</td><td>${o.firstWins}%</td><td>${(100 / n).toFixed(0)}%</td><td>${o.avgTurns}</td></tr>`).join('') : '';
    const p = hyper(calc.unseen, calc.copies, calc.hand);
    root.innerHTML = `<div class="learn">
      <h2>The cards</h2>
      <div class="cardrow">${chars.map((c) => cardEl(c)).join('')}</div>
      <table><tr><th>Character</th><th>Action</th><th>Blocks</th></tr>${rows}</table>
      <h2>A turn</h2>
      <table>
        <tr><td><b>Income</b></td><td>+1 coin. Nobody can stop it.</td></tr>
        <tr><td><b>Foreign aid</b></td><td>+2 coins. Anyone claiming a Duke can block it.</td></tr>
        <tr><td><b>Coup</b></td><td>Pay 7: a player loses a card. Can't be stopped. With 10+ coins you must Coup.</td></tr>
        <tr><td><b>Character</b></td><td>Claim any character's action, whether you hold it or not.</td></tr>
        <tr><td><b>Challenge</b></td><td>Anyone may call a claim. If the card is there, the challenger loses a card and the card is shuffled back for a new one. If not, the bluffer loses a card and the action fails (coins paid come back).</td></tr>
        <tr><td><b>Block</b></td><td>Blocks are claims too, so they can be challenged.</td></tr>
        <tr><td><b>Lose a card</b></td><td>You pick which one to turn face up. No cards left: you're out, and your coins go back.</td></tr>
      </table>
      <p>Each player starts with 2 cards and 2 coins (in a 2-player game, whoever starts gets 1). 15 cards: 3 of each character.</p>
      <h2>How the odds work <button class="q" data-help="odds">?</button></h2>
      <p>Start from the cards you can't see. Try it: how likely is a player to hold at least one copy?</p>
      <div class="calc">
        <span>Cards you can't see</span><input type="range" min="2" max="13" value="${calc.unseen}" data-calc="unseen"><b>${calc.unseen}</b>
        <span>Copies unaccounted for</span><input type="range" min="0" max="3" value="${calc.copies}" data-calc="copies"><b>${calc.copies}</b>
        <span>Cards in their hand</span><input type="range" min="1" max="2" value="${calc.hand}" data-calc="hand"><b>${calc.hand}</b>
      </div>
      <div class="bigpct" style="color:${scale(p)}">${pctTxt(p)}</div>
      <p>The game then tilts this for what each player has claimed (people bluff, so a claim counts for a lot but not everything), for blocks they skipped, and for any bluff that was caught.</p>
      <h2>How strong are the computers? <button class="q" data-help="strength">?</button></h2>${strengthBlock}
      <h2>Best starting hands</h2>
      <p>Win rate of each starting pair, Hard vs Hard vs Hard${st ? `, ${st.hands.games.toLocaleString()} games` : ''}. A fair share is 33%.</p>${handRows}
      <h2>Does going first help?</h2>
      ${st ? `<table><tr><th>Table</th><th>First player wins</th><th>Fair share</th><th>Avg turns</th></tr>${seatRows}</table>` : ''}
      <div style="height:20px"></div></div>`;
  }

  // ======================================================================
  //   SETTINGS
  // ======================================================================
  function renderSettings() {
    const st = S();
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${st[key] === v ? 'on' : ''}" data-set="${key}" data-val="${v}">${l}</button>`).join('')}</div>`;
    const tot = ['easy', 'medium', 'hard'].map((k) => `${k[0].toUpperCase() + k.slice(1)}: ${store.stats[k].w} of ${store.stats[k].g}`).join(' · ');
    $('#tab-settings').innerHTML = `<div class="set">
      <div class="label" style="margin:4px 0">Play</div>
      <div class="setrow"><div class="k">Computer speed</div>${seg('speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])}</div>
      <div class="setrow"><div class="k">Show odds<small>Card odds on every player</small></div>${sw('showOdds')}</div>
      <div class="setrow"><div class="k">Study mode<small>See the computers' cards while playing</small></div>${sw('peek')}</div>
      <div class="setrow"><div class="k">Confirm challenges<small>Ask "Sure?" before you challenge</small></div>${sw('confirmChallenge')}</div>
      <div class="setrow"><div class="k">How much people bluff <button class="q" data-help="bluff">?</button><small>Used for every odds number</small></div>${seg('bluff', [[0.15, 'Rarely'], [0.3, 'Some'], [0.5, 'Often']])}</div>
      <div class="label" style="margin:16px 0 4px">Variants</div>
      ${variantRows()}
      <div class="label" style="margin:16px 0 4px">Help</div>
      <div class="setrow"><div class="k">Rules<small>The whole game on one page</small></div><button class="btn small" data-rules="1">Rules</button></div>
      <div class="setrow"><div class="k">Guided first game<small>2 Easy computers, step by step</small></div><button class="btn small" data-tutorial="1">Start</button></div>
      <div class="label" style="margin:16px 0 4px">Sound &amp; effects</div>
      <div id="fxset"></div>
      <div class="label" style="margin:16px 0 4px">Your record</div>
      <div class="setrow"><div class="k" style="font-weight:400">${tot}</div><button class="btn small ghost" data-resetstats="1">Reset</button></div>
      <p class="build">Build ${esc(window.COUP_BUILD || '')} · <a href="../">More games</a></p>
    </div>`;
    if (FX) FX.renderSettings($('#fxset'));
    else $('#fxset').previousElementSibling.remove();
  }

  // Videos in the Rules sheet: each id checked with YouTube's oembed (title + channel match), 2026-10-28.
  const VIDEOS = [
    { id: 'lPlBDZnxHQA', title: 'Coup - How To Play', by: 'Watch It Played', what: 'the rules' },
    { id: 'NHLV9BEfAog', title: 'Coup - Shut Up & Sit Down Review', by: 'Shut Up & Sit Down', what: 'what makes it fun' },
    { id: 'SBf-kE5rAVo', title: 'How to Win at Coup Every Time! | Simple Strategy #13', by: 'StrataGames', what: 'strategy' },
    { id: '1yX9bwlQk8I', title: 'Coup Reformation Review - with Tom Vasel', by: 'The Dice Tower', what: 'the Factions variant' },
    { id: 'qy-W3W5togk', title: 'Coup Reformation | Game the Game', by: 'Geek & Sundry', what: 'Factions, played' },
  ];
  // ------------------------------------------------------------------ rules sheet + guided first game (shared _coach kit)
  function rulesSheet() {
    const row = (c) => `<tr><td><b>${c}</b></td><td>${ABOUT[c][0]}</td><td>${ABOUT[c][1]}</td></tr>`;
    return {
      title: 'Coup rules',
      intro: 'Bluff, call bluffs, be the last one standing.',
      sections: [
        { id: 'goal', title: 'Goal and setup', short: 'Setup', html: `<p>Be the last player with a card still face down.</p>
          <ul><li>15 cards: 3 each of the Duke, Assassin, Captain, Ambassador and Contessa.</li>
          <li>Everyone gets 2 cards face down (look at your own, hide them) and 2 coins. In a 2-player game the starting player gets 1 coin.</li>
          <li>The other cards are the Court deck; the coins are the Treasury.</li></ul>` },
        { id: 'turn', title: 'Your turn', short: 'Turn', html: `<p>Take exactly one action.</p>
          <table><tr><td><b>Income</b></td><td>Take 1 coin. Nobody can stop it.</td></tr>
          <tr><td><b>Foreign aid</b></td><td>Take 2 coins. A Duke can block it.</td></tr>
          <tr><td><b>Coup</b></td><td>Pay 7: a player loses a card. Can't be blocked or challenged.</td></tr>
          <tr><td><b>Character</b></td><td>Use any character's action below, whether you hold that card or not.</td></tr></table>
          <p class="tip">With 10 or more coins at the start of your turn you must Coup.</p>` },
        { id: 'chars', title: 'The characters', short: 'Cards', html: `<table><tr><th>Card</th><th>Action</th><th>Blocks</th></tr>${E.BASE_CHARS.map(row).join('')}</table>
          <p>Inquisitor variant: it replaces all 3 Ambassadors. ${ABOUT.Inquisitor[0]}; it blocks stealing.</p>` },
        { id: 'challenge', title: 'Challenges', short: 'Challenge', html: `<p>Any claim (an action or a block) can be challenged by any player.</p>
          <ul><li><b>The card is there:</b> the claimer shows it, shuffles it into the deck and draws a new one. The challenger loses a card.</li>
          <li><b>It was a bluff:</b> the bluffer loses a card and the action fails. Coins paid for it come back.</li></ul>` },
        { id: 'block', title: 'Blocks', short: 'Block', html: `<ul><li>A Duke blocks Foreign aid (anyone may block it).</li>
          <li>A Captain or an Ambassador blocks a Steal (only the player being robbed).</li>
          <li>A Contessa blocks an Assassination (only the target). The Assassin's 3 coins stay spent.</li></ul>
          <p>Blocks are claims too, so they can be challenged.</p>` },
        { id: 'end', title: 'Losing cards and the end', short: 'End', html: `<p>When you lose a card you choose which one and turn it face up. With no cards left you are out, and your coins go back to the Treasury.</p>
          <p>The last player with a card face down wins.</p>` },
        { id: 'factions', title: 'Factions variant', short: 'Factions', html: `<p>Optional (Settings, Variants). From the Reformation expansion.</p>
          <ul><li>Everyone is a <b>Loyalist</b> or a <b>Reformist</b>, alternating round the table from the starting player.</li>
          <li>While both sides are still in play, you can't Coup, Assassinate, Steal from or Examine your own side, or block their Foreign aid. Once everyone is on one side, anything goes.</li>
          <li><b>Convert:</b> pay 1 coin to switch your own side, or 2 to switch someone else's. The coins go to the Almshouse.</li>
          <li><b>Embezzle:</b> claim you have <i>no</i> Duke and take every coin in the Almshouse. If challenged and you hold a Duke, you lose a card and get nothing. If you don't, you show your cards, shuffle them in and draw new ones, and the challenger loses a card.</li></ul>` },
        { id: 'videos', title: 'Videos', short: 'Videos', html: `<ul class="rules-videos">${VIDEOS.map((v) => `<li><a href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">${esc(v.title)}</a> <small>${esc(v.by)} · ${esc(v.what)}</small></li>`).join('')}</ul>` },
      ],
    };
  }
  function openRules(section) {
    if (!COACH) return;
    closeSheet();
    const r = rulesSheet();
    if (section) r.open = section;
    // a sheet that was open left its own history entry, and Back uses that one
    if (Profile && !(history.state && history.state.sheet)) r.onClose = Profile.backStep(() => COACH.closeRules());
    COACH.rules(r);
  }
  // The guided first game: steps follow the game's own state; they step aside on other tabs and under sheets.
  const myQ = (kinds) => G && !G.over && G.s.pending && G.s.pending.p === ME && kinds.includes(G.s.pending.kind);
  const tutSteps = () => [
    { title: 'Your two cards', text: 'These characters are yours alone. Each card is a life: lose both and you are out.', target: '#tab-play .me-row .cards' },
    { title: 'Ava and Ben', text: 'Each opponent has 2 cards face down and some coins. Tap a seat any time to see it up close.', target: '#tab-play .opps' },
    { title: 'One action a turn', text: 'Any character\'s action can be claimed, whether you hold that card or not. Claiming one you don\'t hold is a bluff.', target: '#tab-play .actions' },
    { title: 'Take Tax', text: 'You hold a Duke, so Tax is safe: 3 coins, and if someone challenges you show the Duke and they lose a card.', target: '#tab-play [data-act="tax"]',
      when: () => myQ(['action']), until: () => !!(G && G.s.events.some((e) => e.t === 'action' && e.p === ME)), skipIf: () => !!(G && G.s.events.some((e) => e.t === 'action' && e.p === ME)) },
    { title: 'Is it true?', text: 'Someone claims a character. The big % is how likely they really hold it. Catch a bluff and they lose a card; challenge the truth and you lose one.', target: '#tab-play .stage',
      when: () => myQ(['challenge', 'block']), until: () => !myQ(['challenge', 'block']), skipIf: () => !G || G.over },
    { title: 'Hint and Undo', text: 'Stuck? Hint shows what the Hard computer would do, and why. Undo takes back your last move. Games where you use them are not rated.', target: '#tab-play .me-row .side' },
    { title: 'Last one standing', text: 'Keep going until one player has a card left. The full rules are in Settings.', target: '#tab-play .stage' },
  ];
  let tour = null;
  function startTutorial() {
    if (!COACH || !tour) return;
    if (G && G.online) { toast('Leave the online room first.'); return; }
    closeSheet();
    askNew(() => { tour.reset(); newGame({ tutorial: true }, true); tour.start(); });
  }
  function offerTutorial() {
    if (!COACH || !tour || tour.seen() || COACH.offered('coup-first') || store.game || inRoom()) return;
    COACH.offer({ id: 'coup-first', title: 'New to Coup?', text: 'Play a guided first game against two Easy computers.', yes: 'Teach me', no: 'No thanks', onYes: () => startTutorial(), place: 'auto', avoid: ['#tab-play [data-new]', '.st-tx'] });
  }

  const HELP = {
    odds: 'Every card you can\'t see could be in any hidden spot, so we start by counting. Then each claim shifts the odds: a player who holds the card always may claim it, a player who doesn\'t only sometimes does (the "how much people bluff" setting). A caught bluff means they certainly don\'t have it; a card shown and shuffled away resets that.',
    claim: 'This is the chance this player really holds the card they just claimed, using the cards you can see, your own hand, and everything they have claimed or skipped so far.',
    strength: 'Each level played thousands of games against the others with seats rotated, so the numbers are measured, not guessed. Hard plays each choice out against likely hands before it moves; Medium weighs the odds of each claim against what a challenge risks; Easy plays honest and calls bluffs at random. "Beats Easy" is one computer against one Easy. "Wins 3-way" is Hard against one Easy and one Medium, where a fair share is 33%. One against one, Hard beats Medium about 3 games in 4.',
    bluff: 'How often a player who does NOT hold a card still claims it, compared with a player who does. Pick what fits your table; it changes every odds number.',
    factions: 'From the Reformation expansion. Everyone is a Loyalist or a Reformist, alternating round the table. While both sides are still in play you can\'t Coup, Assassinate, Steal from (or Examine) your own side, or block their Foreign aid. Convert: pay 1 to switch your own side, or 2 to switch someone else\'s; the coins go to the Almshouse. Embezzle: claim you have NO Duke and take everything in the Almshouse. If challenged and you hold a Duke, you lose a card; if not, you show your cards, shuffle them in and draw new ones, and the challenger loses a card. The computers play it too.',
    twodeal: 'The rulebook\'s 2-player setup: each player picks 1 card from a set of all five characters and sets the other 4 aside face down, then gets 1 random card. The deck is only 3 cards.',
    online: 'Make a room and share the 2-digit code (or friends tap Find players). Each seat is a friend or a computer. The host’s browser runs the computers and checks every move, and each player’s cards are only ever sent to that player. If someone drops out, a computer keeps their seat going; reloading the page puts you back in.',
    table: 'Use this with real cards. Record each turn with a few taps; the odds update for every claim. If you add your own cards, the odds count them too. Bluff habits of each name carry over between games.',
  };

  // ======================================================================
  //   events
  // ======================================================================
  document.addEventListener('click', (e) => {
    if (e.target.closest('#overlay')) return;
    const b = e.target.closest('button, [data-opp], [data-card]');
    if (!b) return;
    const ds = b.dataset;
    if (ds.tab) { setTab(ds.tab, false, ds.tab === 'play' && store.tab === 'play' ? 'cards' : undefined); return; }   // Play tapped again: the cards
    if (b.classList.contains('st-back')) { setTab('play', false, 'cards'); return; }
    if (ds.help) { help(HELP[ds.help] || ''); return; }
    // ---- play setup
    if (ds.opps) { S().opps = +ds.opps; save(); renderPlay(); return; }
    if (ds.level) { S().level = ds.level; save(); renderPlay(); return; }
    if (ds.new) { closeSheet(); askNew(() => newGame(null, true)); return; }
    if (ds.online) { if (COACH) COACH.closeOffer(); openOnline(); return; }
    if (ds.netleave) {
      if (G && !G.over) { askLeave('online', ['Leave this game?', 'A computer takes over your seat.', 'Leave'], netLeave); return; }
      netLeave(); return;
    }
    if (ds.netstart) { if (NET) NET.start().then((r) => { if (r && !r.ok) toast(netMsg(r.message)); }); return; }
    if (ds.seat != null) {
      if (!NET || !SNAP || !SNAP.seats) return;
      const st = SNAP.seats[+ds.seat];
      NET.setSeat(+ds.seat, st.kind === 'empty' ? 'computer' : 'empty').then((r) => { if (r && !r.ok) toast(netMsg(r.message)); });
      return;
    }
    if (ds.quit) {
      if (G && G.online) { if (G.over) netLeave(); else askLeave('online', ['Leave this game?', 'A computer takes over your seat.', 'Leave'], netLeave); return; }
      if (G && G.over) { quitGame(); return; }
      askLeave('g', quitAsk(G), quitGame); return;
    }
    if (ds.review) { openReview(); return; }
    if (ds.undo) { undo(); return; }
    if (ds.me) { if (Profile) Profile.openPanel(); return; }
    if (ds.daily) { startDaily(); return; }
    if (ds.rules) { openRules(); return; }
    if (ds.tutorial) { startTutorial(); return; }
    if (ds.log && G) { sheet(`<h3>Game log<button class="btn small ghost" data-s="x">Close</button></h3><div class="body"><div class="log full">${logHTML(G.s)}</div></div>`, () => closeSheet()); return; }
    // ---- a tap on an opponent's seat (when not picking a target) shows their cards up close
    if (ds.opp != null && G && !(selAction && G.s.pending && isHuman(G.s.pending.p) && G.s.pending.kind === 'action')) { openSeat(+ds.opp); return; }
    // ---- play decisions
    if (G && G.s.pending && isHuman(G.s.pending.p)) {
      const pd = G.s.pending;
      if (ds.hint) { askHint(); renderPlay(); return; }
      if ((ds.act || ds.opp != null || ds.ch != null || ds.blk != null || ds.card != null || ds.exam != null) && tapTime(e) - promptAt < FRESH_MS) return;
      if (ds.act && pd.kind === 'action') {
        const a = ds.act;
        if (E.ACTIONS[a].target) { selAction = selAction === a ? null : a; renderPlay(); return; }
        human({ action: a, target: -1 }); return;
      }
      if (ds.cancel) { selAction = null; renderPlay(); return; }
      if (ds.convself && pd.kind === 'action' && selAction === 'convert') { human({ action: 'convert', target: ME }); return; }
      if (ds.opp != null && pd.kind === 'action' && selAction) {
        const t = +ds.opp;
        if (!E.alive(G.s.players[t])) { fxError(seatEl(t)); return; }
        if (!E.legalActions(G.s, ME).some((l) => l.action === selAction && l.target === t)) {
          fxError(seatEl(t));
          toast(selAction === 'convert' ? 'Converting someone else costs 2 coins.' : 'Same side: you can\'t target them while both sides are in play.');
          return;
        }
        human({ action: selAction, target: t }); return;
      }
      if (ds.ch === '1' && pd.kind === 'challenge' && S().confirmChallenge) {
        const who = G.s.players[pd.claimant].name;
        confirmBox('Challenge ' + who + '?', pd.denies ? 'If they really have no Duke, you lose a card.' : 'If they really have the ' + pd.char + ', you lose a card.', 'Challenge', () => { const q = G && G.s.pending; if (q && q.kind === 'challenge' && isHuman(q.p) && q.claimant === pd.claimant) human({ challenge: true }); });
        return;
      }
      if (ds.ch != null && pd.kind === 'challenge') { human({ challenge: ds.ch === '1' }); return; }
      if (ds.blk != null && pd.kind === 'block') { human({ block: ds.blk || null }); return; }
      if (ds.card != null && (pd.kind === 'lose' || pd.kind === 'show')) { human({ card: +ds.card }); return; }
      if (ds.exam != null && pd.kind === 'examine') { human({ force: ds.exam === '1' }); return; }
      if (ds.openx) { openExchange(); return; }
    }
    // ---- table
    if (ds.tn) { store.tableDraft.n = +ds.tn; if (store.tableDraft.me >= +ds.tn) store.tableDraft.me = 0; if (store.tableDraft.first >= +ds.tn) store.tableDraft.first = 0; save(); renderTable(); return; }
    if (ds.tme) { store.tableDraft.me = +ds.tme; save(); renderTable(); return; }
    if (ds.tfirst) { store.tableDraft.first = +ds.tfirst; save(); renderTable(); return; }
    if (ds.tcard) {
      const mc = store.tableDraft.myCards;
      const i = mc.indexOf(ds.tcard);
      if (mc.length < 2) mc.push(ds.tcard);                 // tapping the same card twice makes a pair
      else if (i >= 0) mc.splice(i, 1);                     // full: tapping a chosen card removes it
      else { mc.shift(); mc.push(ds.tcard); }
      save(); renderTable(); return;
    }
    if (ds.tstart) {
      const ts = store.tableDraft;
      const names = ts.names.slice(0, ts.n).map((x, i) => (x || '').trim() || 'P' + (i + 1));
      if (ts.me < 0) names.forEach((x, i) => { if (/^you$/i.test(x)) names[i] = 'P' + (i + 1); });   // watching: nobody is "You"
      names.forEach((x, i) => { if (names.indexOf(x) !== i) names[i] = x + ' ' + (i + 1); });       // same name twice
      store.table = { setup: { names, me: ts.me, myCards: ts.me >= 0 ? ts.myCards.slice() : [], first: ts.first, rules: { inquisitor: S().inquisitor } }, turns: [], partial: null };
      save(); renderTable(); return;
    }
    if (ds.tq != null) {
      const tb = store.table;
      const q = T.nextQuestion(tb.setup, tb.turns, tb.partial);
      if (!q) return;
      const opt = q.options[+ds.tq];
      tb.partial = T.answer(tb.partial, q, opt.value);
      commitIfDone(); return;
    }
    if (ds.tmulti != null) {
      const tb = store.table; const q = T.nextQuestion(tb.setup, tb.turns, tb.partial);
      tAnswer = tAnswer || [];
      const n = tAnswer.filter((x) => x === ds.tmulti).length;
      if (n && (tAnswer.length >= q.multi || n >= 2)) tAnswer.splice(tAnswer.indexOf(ds.tmulti), 1);
      else if (tAnswer.length < q.multi) tAnswer.push(ds.tmulti);
      else tAnswer.splice(tAnswer.indexOf(ds.tmulti), 1);
      renderTable(); return;
    }
    if (ds.tmok) {
      const tb = store.table; const q = T.nextQuestion(tb.setup, tb.turns, tb.partial);
      if (!q || !tAnswer || tAnswer.length !== q.multi) return;
      tb.partial = T.answer(tb.partial, q, tAnswer.slice()); tAnswer = null;
      commitIfDone(); return;
    }
    if (ds.tback) { const tb = store.table; tb.partial = { actor: tb.partial.actor }; tAnswer = null; save(); renderTable(); return; }
    if (ds.tactor) { const tb = store.table; tb.partial = {}; tAnswer = null; save(); renderTable(); return; }
    if (ds.tundo) { const tb = store.table; const last = tb.turns.pop(); tb.partial = last ? { actor: last.actor } : null; save(); renderTable(); if (last) sfx('slide'); toast('Last turn removed'); return; }
    if (ds.tnew) {
      confirmBox('New table?', 'This game moves to your history (it still counts toward each friend\'s bluff habits).', 'New table', () => {
        if (store.table && store.table.turns.length) { store.tableArchive = (store.tableArchive || []).concat([{ setup: store.table.setup, turns: store.table.turns }]).slice(-60); }
        store.table = null; save(); renderTable();
      });
      return;
    }
    // ---- settings
    if (ds.set) { const v = ds.val; S()[ds.set] = isNaN(+v) ? v : +v; save(); renderSettings(); return; }
    if (ds.resetstats) { confirmBox('Reset your record?', 'Wins and games played go back to zero.', 'Reset', () => { store.stats = JSON.parse(JSON.stringify(DEFAULTS.stats)); save(); renderSettings(); }); return; }
  });
  function commitIfDone() {
    const tb = store.table;
    const q = T.nextQuestion(tb.setup, tb.turns, tb.partial);
    if (!q && tb.partial.action) {
      tb.turns.push(tb.partial);
      const d = T.derive(tb.setup, tb.turns);
      tb.partial = { actor: d.next };
      toast('Turn saved');
      save(); renderTable();
      if (FX && d.winner >= 0) FX.celebrate({ kind: d.me < 0 ? 'big' : d.winner === d.me ? 'win' : 'lose', at: $('#tab-table .ask') });
      else sfx('place');
      return;
    }
    save(); renderTable();
  }
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.sw) { S()[t.dataset.sw] = t.checked; save(); if (store.tab === 'play') renderPlay(); return; }
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.tname != null) {
      const i = +t.dataset.tname;
      store.tableDraft.names[i] = t.value; save();
      document.querySelectorAll(`[data-tme="${i}"], [data-tfirst="${i}"]`).forEach((b) => { b.textContent = t.value || 'P' + (i + 1); });
      return;
    }   // no re-render: keeps the keyboard up
    if (t.dataset.calc) { calc[t.dataset.calc] = +t.value; if (calc.copies > calc.unseen) calc.copies = calc.unseen; renderLearn(); }
  });
  // the same game open in another tab: follow what it saves, so neither tab plays a stale copy
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue || (G && G.online)) return;
    const tab = store.tab;
    store = load(); store.tab = tab;
    const g = store.game && store.game.s ? store.game : null;
    GEN++;
    G = g;
    undoStack = [];
    if (G) { hint = null; selAction = null; }
    if ($('#overlay .choose') && !(G && G.s.pending && (G.s.pending.kind === 'exchange' || G.s.pending.kind === 'pick') && isHuman(G.s.pending.p))) closeSheet();
    render();
    if (G && !G.over && isDriver()) run(++GEN);
  });
  // touching this tab makes it the one that moves the computers.
  // The loop restarts only after the tap has finished: re-drawing on pointerdown would swap the
  // button out from under the finger and the tap would be lost.
  document.addEventListener('pointerdown', () => {
    if (isDriver()) return;
    claimDriver();
    const go = () => { setTimeout(() => { if (G && !G.online && !G.over && isDriver()) run(++GEN); }, 0); };
    document.addEventListener('pointerup', go, { once: true, capture: true });
  }, true);


  // ------------------------------------------------------------------ boot
  fetch('data/stats.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { strength = j; render(); }).catch(() => {});
  // My stats, achievements and the Daily game (shared _profile kit; everything stays on this device)
  if (Profile) {
    try {
      Profile.init({
        game: 'coup', levels: PF_LEVELS, achievements: ACHIEVEMENTS, draws: false,
        modes: { computer: { name: 'Vs the computer' }, help: { name: 'With Hint or Undo' }, online: { name: 'Online' }, friends: { hide: true } }, log: LOG,
        daily: { title: 'Daily game', onPlay: () => startDaily() },
        onChange: (what) => { if (store.tab === 'play' && front && (what === 'me' || what === 'import' || what === 'result' || what === 'reset')) renderPlay(); },
      });
      // bring the old win counts into My stats once (unrated: they were counted before ratings existed)
      if (!store.pfMoved) {
        store.pfMoved = true; save();
        const day = Profile.daily.date();
        for (const k of ['easy', 'medium', 'hard']) {
          let w = Math.min(200, store.stats[k].w), l = Math.min(200, store.stats[k].g - store.stats[k].w);
          while (w > 0 || l > 0) {   // interleaved, so moving them in doesn't invent a winning streak
            if (l > 0) { l--; Profile.recordResult({ mode: 'computer', level: null, won: false, date: day, quiet: true, log: false }); }
            if (w > 0) { w--; Profile.recordResult({ mode: 'computer', level: null, won: true, date: day, quiet: true, log: false }); }
          }
        }
      }
    } catch (e) { console.warn('profile', e); }
  }
  if (COACH) {
    try {
      tour = COACH.tour({
        id: 'coup-first', steps: tutSteps(),
        pauseIf: () => store.tab !== 'play' || !!front ||!(G && G.tutorial) || !!$('#overlay').innerHTML || !!(Profile && Profile.isOpen()),
      });
    } catch (e) { console.warn('coach', e); }
  }
  // home-screen install: reload for a new build only when nothing would be lost
  if (window.PWA) window.PWA.safeToReload = () => {
    const ae = document.activeElement;
    if (NET || $('#overlay').innerHTML || (COACH && COACH.rulesOpen()) || (Profile && Profile.isOpen())) return false;
    if (ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)) return false;
    return !G || G.over || !!front;
  };
  // a finished game stays on the table after a reload (result + Review), until Close or New game
  // (behind an online room it waits in store.game)
  rejoin = !!store.netOn;
  if (!rejoin && store.game && store.game.s && store.game.s.pending !== undefined) G = store.game;
  claimDriver();
  // The address says where to open (see hist); without one the cards. An online room goes first.
  const at0 = location.hash.slice(1);
  store.tab = ['table', 'learn', 'settings'].includes(at0) ? at0 : 'play';
  front = rejoin ? '' : at0 === 'new' ? 'new' : G && (at0 === 'play' || store.tab !== 'play') ? '' : 'cards';
  hist(true);
  setTab(store.tab, true);
  if (G && !G.over) run(++GEN);
  if (G && G.tutorial && !G.over && tour) tour.resume();
  else setTimeout(offerTutorial, 600);
  // back into an online room after a reload
  if (rejoin) {
    const gone = () => { rejoin = false; NET = null; store.netOn = false; save(); renderPlay(); };
    netRoom().then((room) => (rejoin ? room.resume().then((ok) => { if (!ok) gone(); }) : (NET = null))).catch(gone);   // Cancel tapped meanwhile: left alone
  }
  window.__coup = { get G() { return G; }, get SNAP() { return SNAP; }, store: () => store, netLog: NETLOG, get revived() { return revived; }, newGame, step: (d) => human(d), undo, get undoCount() { return undoStack.length; }, startDaily, startTutorial, get tour() { return tour; },
    park: () => { GEN++; G = null; renderPlay(); } };   // tests: what leaving an online room does to a local game
})();
