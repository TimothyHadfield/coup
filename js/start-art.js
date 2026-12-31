// The picture of each card on the first screen (js/start.js). Original art, drawn here.
// CoupStartArt(id) -> an svg that fills its card. The subject sits in the middle 90 of 200 and above y = 72.
(function (root) {
  'use strict';
  const stops = c => c.map((k, i) => `<stop offset="${(i / (c.length - 1)).toFixed(2)}" stop-color="${k}"/>`).join('');
  const down = (id, ...c) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(c)}</linearGradient>`;
  const fill = id => `<path fill="url(#${id})" d="M0 0h200v120H0z"/>`;
  const at = (x, y, s, inner, r) => `<g transform="translate(${x} ${y})${r ? ` rotate(${r})` : ''} scale(${s})">${inner}</g>`;
  const coin = (x, y, s) => at(x, y, s, `<ellipse cy="2" rx="8" ry="5" fill="#8f6a1c"/><ellipse rx="8" ry="5" fill="#f3cf62"/><ellipse rx="5.500" ry="3.200" fill="none" stroke="#b98a28" stroke-width="1.100"/>`);

  // a courtier: shoulders at y = 0, the chin at -6, the top of the head at -38
  const face = o => `<path d="M-6-9h12v12c-3 5-9 5-12 0z" fill="${o.shade}"/><path d="M-11.500-23c0-10 5-15 11.500-15s11.500 5 11.500 15c0 10-5.500 17-11.500 17S-11.500-13-11.500-23z" fill="${o.skin}"/><path d="M4-37.200c5 2 7.500 7 7.500 14.200 0 9-4.500 15.400-9.500 16.700C6.500-13 7.500-27 4-37.200z" fill="${o.shade}" opacity=".55"/>
    <path d="M-7.300-24.600c1.600-1.300 3.700-1.300 5.200-.2M2.100-24.800c1.500-1.100 3.600-1.100 5.200.2" fill="none" stroke="#2c1c18" stroke-width="1.300" stroke-linecap="round"/><ellipse cx="-4.500" cy="-21.500" rx="1.500" ry="1.700" fill="#241613"/><ellipse cx="4.500" cy="-21.500" rx="1.500" ry="1.700" fill="#241613"/><path d="M.3-21l1.800 5.200H-.8" fill="none" stroke="${o.shade}" stroke-width="1.200" stroke-linejoin="round" stroke-linecap="round"/>`;
  const robe = (a, b) => `<path d="M-27 32C-27 11-18 1 0 1s27 10 27 31v40h-54z" fill="${a}"/><path d="M5 1.500C19 3 27 13 27 32v40H9V32C10 19 9 8 5 1.500z" fill="${b}"/>`;
  const person = (x, y, s, o) => at(x, y, s, (o.back || '') + robe(o.robe, o.robeDark) + face(o) + o.front);

  const DUKE = { skin: '#eac09b', shade: '#bf8b65', robe: '#7d4fc0', robeDark: '#573391',
    back: '<path d="M-14-30c-3 14-2 24 1 32h26c3-8 4-18 1-32z" fill="#5a4334"/>',
    front: '<path d="M-7-13.500c2-2.600 5-2.600 7-1 2-1.600 5-1.600 7 1 2 .3 3.500-.4 4.500-1.800-.3 3.600-3 5-6 4.400-2.300-.4-4-1.600-5.500-1.600s-3.200 1.200-5.500 1.600c-3 .6-5.700-.8-6-4.400 1 1.400 2.500 2.100 4.500 1.800z" fill="#5a4334"/><path d="M-2.500-9.500h5L0-4z" fill="#5a4334"/><path d="M-19-31c10-5 28-5 38 0-1-3-4-5-7-5.600C10-47 6-50 0-50s-11 3-12 13.400c-3 .6-6 2.600-7 5.600z" fill="#3b2368"/><path d="M-12-37.500c8-2.400 16-2.400 24 0v3.600c-8-2.400-16-2.400-24 0z" fill="#e8b84a"/><path d="M8-45c9-9 19-7 22 1-7-3-12 0-17 7z" fill="#f4efe6"/><path d="M-10 3l10 8L10 3l2 9-12 8-12-8z" fill="#f7f1e3"/><path d="M0 11v18" stroke="#e8b84a" stroke-width="2.400"/><circle cy="22" r="4.200" fill="#e8b84a"/><circle cy="22" r="2" fill="#c0392b"/>' };
  const LADY = { skin: '#f2cda9', shade: '#cb9871', robe: '#c8393c', robeDark: '#94262d',
    back: '<path d="M-17-24c-2-15 6-23 17-23s19 8 17 23c0 10-2 18-7 23h-20c-5-5-7-13-7-23z" fill="#6b2f22"/><path d="M-22 4c-3-12-1-20 4-24l5 24zM22 4c3-12 1-20-4-24l-5 24z" fill="#f7ead8"/>',
    front: '<path d="M-11.500-25C-13-36-8-41.500 0-41.500S13-36 11.500-25C9-31 5-34 0-35c-5 1-9 4-11.500 10z" fill="#6b2f22"/><path d="M-9-41l3-8 3 6 3-8 3 8 3-6 3 8c-6-2-12-2-18 0z" fill="#f3cf62"/><circle cy="-44" r="1.500" fill="#c8393c"/><path d="M-3-12c2-1 4-1 6 0-1 2.400-5 2.400-6 0z" fill="#a3232b"/><path d="M-11 4c6 7 16 7 22 0" fill="none" stroke="#f3cf62" stroke-width="2.200"/><circle cy="10" r="2.800" fill="#5fd0c8"/>' };
  const HOOD = { skin: '#b98b6c', shade: '#855c43', robe: '#3a4152', robeDark: '#262b38',
    back: '<path d="M0-52C-16-50-21-34-19-14c1 8-2 13-6 18h50c-4-5-7-10-6-18C21-34 16-50 0-52z" fill="#4a5268"/>',
    front: '<path d="M-12-22v9c2 7 7 11 12 11s10-4 12-11v-9c-7 5-17 5-24 0z" fill="#20242f"/><path d="M0-52C-16-50-21-34-19-14c1 6 4 12 9 16-4-12-5-22-2-30 3-6 7-9 12-9s9 3 12 9c3 8 2 18-2 30 5-4 8-10 9-16C21-34 16-50 0-52z" fill="#363c4d"/><path d="M0-52c16 2 21 18 19 38-1 6-4 12-9 16 4-12 5-22 2-30-3-6-7-9-12-9 5-3 5-10 0-15z" fill="#262b38"/><circle cy="6" r="3.400" fill="#c9ced8"/>' };
  const dagger = (x, y, s, r) => at(x, y, s, '<path d="M-2.600-26L0-34l2.600 8V0h-5.200z" fill="#e3e8ef"/><path d="M0-34l2.600 8V0H0z" fill="#9aa4b4"/><path d="M-8 0H8v3.500H-8z" fill="#e8b84a"/><path d="M-2 3.500h4V14h-4z" fill="#6b3f24"/><circle cy="16" r="2.800" fill="#e8b84a"/>', r);
  // the inquisitor: a tall hat, a lens held up to one eye
  const INQ = { skin: '#e2b48e', shade: '#b3805b', robe: '#23777b', robeDark: '#155155',
    back: '<path d="M-24 6c0-14 6-22 12-24h24c6 2 12 10 12 24z" fill="#155155"/>',
    front: '<path d="M-10-12c2 8 6 12 10 12s8-4 10-12c-3 2.600-6 3.400-10 3.400S-7-9.400-10-12z" fill="#d9d3c6"/><path d="M-6-13.200c2-1.800 4-1.600 6-.4 2-1.200 4-1.400 6 .4-2 1-4 1.300-6 1.300s-4-.3-6-1.300z" fill="#e8e3d8"/><path d="M-26-31c14-6 38-6 52 0-3 3-9 4-13 4-8-2-18-2-26 0-4 0-10-1-13-4z" fill="#123c40"/><path d="M-12.500-33l2.500-20c6-3 14-3 20 0l2.500 20c-8-2-17-2-25 0z" fill="#1a5a5e"/><path d="M4-55c2 .4 4 1 6 2l2.500 20c-2-.6-4-1-6-1.200z" fill="#123c40"/><path d="M-12.700-37.500c8-2 17-2 25.400 0l.6 4.600c-8-2-18.600-2-26.600 0z" fill="#e8b84a"/><path d="M-12 3l12 9L12 3l3 8-15 10-15-10z" fill="#f7f1e3"/>' };

  const card = (c1, c2, inner) => `<rect x="-14" y="-21" width="28" height="42" rx="3.500" fill="#f6efdf"/><rect x="-12" y="-19" width="24" height="38" rx="2.200" fill="${c1}"/><path d="M2-19h7.800a2.200 2.200 0 0 1 2.200 2.200v33.600a2.200 2.200 0 0 1-2.200 2.200H-4z" fill="${c2}" opacity=".6"/>${inner}`;
  const back = card('#7a2230', '#561522', '<path d="M0-13L8 0 0 13-8 0z" fill="none" stroke="#e8b84a" stroke-width="1.600"/><circle r="3.200" fill="#e8b84a"/>');
  const MARK = {
    crown: '<path d="M-7 6v-11l4 4 3-7 3 7 4-4V6z" fill="#f3cf62"/>',
    dagger: '<path d="M-1.700-10L0-14l1.700 4V3h-3.400zM-5 3H5v2.200H-5zM-1.200 5.200h2.400V11h-2.400z" fill="#e3e8ef"/>',
    anchor: '<path d="M0-6v15M-5-2H5M-8 3c1 5 4 7 8 7s7-2 8-7" fill="none" stroke="#f4efe6" stroke-width="2.200" stroke-linecap="round"/><circle cy="-8.500" r="2.500" fill="none" stroke="#f4efe6" stroke-width="2"/>',
    scroll: '<path d="M-6-8H5v15H-6z" fill="#f4efe6"/><path d="M-8-8.500a2.400 2.400 0 0 1 0-3H5.500v3zM-4 7H8a2.400 2.400 0 0 1 0 3.400H-4z" fill="#d6cbb2"/><path d="M-3.500-4H3M-3.500-.5H3M-3.500 3H1" stroke="#7b6f58" stroke-width="1.200"/>',
    fan: '<path d="M0 9L-10-3C-7-10 7-10 10-3z" fill="#ffd9d2"/><path d="M0 9L-5-7M0 9V-8.500M0 9L5-7" stroke="#c8393c" stroke-width="1.200"/>',
  };
  // a banner on a pole
  const banner = (c, d, mark) => `<path d="M0-46V76" stroke="#6b4426" stroke-width="4"/><circle cy="-48" r="4.200" fill="#f3cf62"/><path d="M2-42c14-4 24 5 40 0v44l-9-6-9 8-11-8-11 6z" fill="${c}"/><path d="M27-39.500c5 .6 10 .4 15-2.500v44l-9-6-6 5.300z" fill="${d}"/><g transform="translate(21 -21)">${mark}</g>`;
  const curtain = `<path d="M0 0h34c2 40-10 76-34 92z" fill="#8e1f2e"/><path d="M12 0c2 32-3 62-12 84v-84zM26 0h8c2 32-5 60-17 78 6-24 9-48 9-78z" fill="#6b1420"/><path d="M200 0h-34c-2 40 10 76 34 92z" fill="#8e1f2e"/><path d="M188 0c-2 32 3 62 12 84V0zM174 0h-8c-2 32 5 60 17 78-6-24-9-48-9-78z" fill="#6b1420"/><path d="M0 0h200v7H0z" fill="#b98a28"/>`;

  const SCENE = {
    // three of the court between the curtains
    base: i => `<defs>${down(i, '#2c1c3f', '#5a3355', '#a4604f')}</defs>${fill(i)}<circle cx="100" cy="40" r="42" fill="#ffcf8a" opacity=".25"/>${curtain}
      ${person(60, 71, .92, LADY)}${person(141, 71, .92, HOOD)}${dagger(163, 76, .9, 18)}${person(100, 74, 1.12, DUKE)}${coin(76, 92, 1)}${coin(124, 95, 1)}`,
    // the inquisitor looks closely
    inquisitor: i => `<defs>${down(i, '#0f2a33', '#1f5a5c', '#7fa58a')}</defs>${fill(i)}<path d="M62 0h76v40a38 30 0 0 0-76 0z" fill="#0b1f26" opacity=".5"/><g fill="#ffe2a0" opacity=".85"><path d="M22 10h22v36H22zM156 10h22v36h-22z"/></g><path d="M33 10v36M22 28h22M167 10v36M156 28h22" stroke="#173d42" stroke-width="2.400"/>
      ${at(48, 60, .9, back, -14)}${at(154, 58, .9, back, 12)}${person(100, 74, 1.2, INQ)}
      <g transform="translate(106 48)"><path d="M8 9l15 17" stroke="#8a5a2c" stroke-width="5" stroke-linecap="round"/><circle r="12.500" fill="#dff6f4" opacity=".6"/><ellipse cx="0" cy="1" rx="4.600" ry="5" fill="#fff"/><circle cx="0" cy="1.600" r="2.900" fill="#241613"/><circle cx="1" cy=".4" r=".9" fill="#fff"/><circle r="12.500" fill="none" stroke="#e8b84a" stroke-width="3"/><path d="M-7-6c2-2.600 4-3.600 7-3.600" fill="none" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/></g>`,
    // two banners against each other
    factions: i => `<defs>${down(i, '#35507f', '#8f7f8f', '#e0a26a')}</defs>${fill(i)}<path d="M100 0h100v120H100z" fill="#7a2320" opacity=".35"/><path d="M0 72h16v-9h8v9h12v-9h8v9h20V54h8v-7h6v7h8v-7h6v7h16v-7h6v7h8v-7h6v7h8v18h20v-9h8v9h12v-9h8v9h16v48H0z" fill="#2b2436" opacity=".75"/>
      ${at(53, 52, 1, banner('#2f62b8', '#1f4484', '<path d="M-10 7v-15l5.500 5.500L0-11l4.500 8.500L10-8V7z" fill="#f3cf62"/><path d="M-10 9h20v3h-20z" fill="#f3cf62"/>'), -5)}
      <g transform="translate(147 52) rotate(5) scale(-1 1)">${banner('#c23a34', '#8c2422', '<circle r="10" fill="#fbf1da"/><path d="M0-7.500l2 5.200 5.500.2-4.300 3.500 1.500 5.400L0 3.700l-4.700 3.100 1.500-5.400-4.300-3.500 5.500-.2z" fill="#c23a34"/>')}</g>
      ${coin(92, 78, 1.1)}${coin(107, 80, 1.1)}${coin(99.500, 72, 1.1)}`,
    // two hands facing each other across the coins: one card picked from the five, one unknown
    two: i => `<defs>${down(i, '#5a3a22', '#7a4d2a', '#3a2414')}</defs>${fill(i)}<path d="M0 30h200M0 62h200M0 94h200" stroke="#2c1a0e" stroke-width="1.600" opacity=".5"/><ellipse cx="100" cy="42" rx="86" ry="38" fill="#ffd9a0" opacity=".14"/>
      ${at(48, 46, 1, back, -14)}${at(72, 41, 1.12, card('#7d4fc0', '#573391', MARK.crown), 6)}${at(152, 46, 1, back, 14)}${at(128, 41, 1.12, card('#c8393c', '#94262d', MARK.fan), -6)}
      ${coin(100, 62, 1.2)}${coin(93, 72, 1.2)}${coin(107, 72, 1.2)}`,
  };
  root.CoupStartArt = id => root.START.svg((SCENE[id] || SCENE.base)('cp-' + id));
})(window);
