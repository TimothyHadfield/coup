// The first screen: a picture card per version or map, one Continue bar for the game you left, small buttons under it.
// SHARED FILE: js/start.js + css/start.css are the same bytes in every game that has them; the cards, pictures
// (js/start-art.js) and what a tap does come from the game.
//   START.show(el, { cards: [{ id, name, sub, art, now }], cont, links: [[id, label]], pick, rules, go, link })
//     art = an svg string (START.svg); now = the badge on a card whose game is still going; cont = the line under
//     "Continue" ('' = no bar); pick(id) / rules(id) / link(id) / go() = the taps. rules left out = no "?".
//   START.back(label) = the button that leads from a setup back to the cards (wire its click yourself: .st-back)
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // every picture fills its card and is cropped at the sides on a narrow one: keep the subject in the middle 90 of the
  // 200 units, and above y = 70, where the words begin
  const svg = inner => `<svg class="st-art" viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`;
  const card = (c, q) => `<div class="st-card"><button type="button" class="st-go" data-st-card="${esc(c.id)}">${c.art || ''}<span class="st-tx"><b>${esc(c.name)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</span>${c.now ? `<span class="st-on-now">${esc(c.now)}</span>` : ''}</button>${q && c.rules !== false ? `<button type="button" class="st-q" data-st-rules="${esc(c.id)}" aria-label="Rules: ${esc(c.name)}"><span>?</span></button>` : ''}</div>`;
  const html = o => `<div class="st-grid" data-n="${o.cards.length}">${o.cards.map(c => card(c, !!o.rules)).join('')}</div>${o.cont || (o.links || []).length ? `<div class="st-foot">${
    o.cont ? `<button type="button" class="st-cont" data-st-go><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg><span><b>Continue</b><small>${esc(o.cont)}</small></span></button>` : ''}${
    (o.links || []).map(l => `<button type="button" class="st-link" data-st-link="${esc(l[0])}">${esc(l[1])}</button>`).join('')}</div>` : ''}`;
  function show(el, o) {
    const h = html(o);
    if (el.stHTML !== h || !el.firstChild) { el.innerHTML = h; el.stHTML = h; } // the same cards again: left alone, so a tap is never lost
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
      const d = b.dataset;
      if (d.stCard != null) o.pick(d.stCard); else if (d.stRules != null) o.rules(d.stRules); else if (d.stGo != null) o.go(); else if (d.stLink != null) o.link(d.stLink);
    };
  }
  const back = label => `<button type="button" class="st-back" aria-label="${esc(label)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  root.START = { show, svg, back };
})(window);
