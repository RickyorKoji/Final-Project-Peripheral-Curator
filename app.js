/* UI: reads the form, asks the planner for a plan, draws it. */
(function () {
  'use strict';

  // Where the "Get started" buttons in "For desk brands" go, e.g. 'mailto:sales@example.com' or an
  // https:// link. Leave empty and the buttons stay hidden.
  const BRAND_CONTACT = '';

  const CAT = window.DESK_CATALOG;
  const P = window.DeskPlanner;
  const { inch, num, money, deskSize } = P;

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const form = $('#form');
  const results = $('#results');

  /* ---------- icons ---------- */
  const ICON = {
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5v7"/><path d="M12 17.6v.1"/></svg>',
    fail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 11v6"/><path d="M12 7.2v.1"/></svg>',
  };
  const TAG = { ok: 'Fits', warn: 'Tight', fail: "Doesn't fit", info: 'Note' };

  /* ---------- populate selects from the catalog ---------- */
  const opt = (v, t, sel) => `<option value="${v}"${sel ? ' selected' : ''}>${t}</option>`;
  const KB_LABEL = { 'kb-60': '60%', 'kb-75': '75%', 'kb-tkl': 'Tenkeyless (TKL)', 'kb-full': 'Full-size' };
  $('#keyboard').innerHTML = CAT.ofType('keyboard')
    .map((k) => opt(k.id, `${KB_LABEL[k.id]} · ${inch(k.w)} × ${inch(k.d)}`, k.id === 'kb-tkl')).join('');
  $('#pad').innerHTML = CAT.ofType('pad')
    .map((p) => opt(p.id, `${p.name} · ${inch(p.w)} × ${inch(p.d)}`, p.id === 'pad-mat')).join('');

  // Tower options show a price, unless you already own a PC (then only the footprint matters).
  function fillPcOptions() {
    const sel = $('#pcsize');
    const owned = $('#pcowned').checked;
    const cur = sel.value || 'pc-mid';
    sel.innerHTML = CAT.ofType('pc')
      .map((p) => opt(p.id, `${p.short} · ${inch(p.w)} × ${inch(p.d)}${owned ? '' : ' · ~' + money(p.price)}`, p.id === cur)).join('');
    $('#pc-hint').textContent = owned ? '(pick the closest size)' : '(whole PC, est. price)';
  }
  fillPcOptions();

  const monitorOptions = (sel) => CAT.ofType('monitor')
    .map((m) => opt(m.id, `${m.name.replace(/ monitor$/, '')} · ${inch(m.w)} wide`, m.id === sel)).join('');

  function syncMonitorSelects() {
    const n = parseInt(checked('mcount') || '1', 10);
    const box = $('#monitor-sizes');
    const prev = $$('select', box).map((s) => s.value);
    const fill = prev.length ? prev[prev.length - 1] : 'mon-27';
    let html = '';
    for (let i = 0; i < n; i++) {
      const v = prev[i] || fill;
      html += `<div class="ms"><span class="ms-n" aria-hidden="true">${i + 1}</span><select class="mon-size" aria-label="Monitor ${i + 1} size">${monitorOptions(v)}</select></div>`;
    }
    box.innerHTML = html;
  }

  /* ---------- read + validate the form ---------- */
  const touched = new Set();

  /* ---------- doors & windows ---------- */
  const OB_DEFAULT_W = { door: 32, window: 36 };
  function addObstacle(kind) {
    const list = $('#obst-list');
    if ($$('.ob', list).length >= 6) return;
    const row = document.createElement('div');
    row.className = 'ob';
    row.innerHTML = `
      <select class="ob-kind" aria-label="Type"><option value="door">Door</option><option value="window">Window</option></select>
      <select class="ob-wall" aria-label="Wall"><option value="back">Back wall</option><option value="left">Left wall</option><option value="right">Right wall</option><option value="front">Front wall</option></select>
      <label class="ob-num"><span>From</span><span class="num-in"><input class="ob-from" type="number" inputmode="decimal" min="0" step="any" placeholder="0" aria-label="Starts this far along the wall, in inches"><i>in</i></span></label>
      <label class="ob-num"><span>Width</span><span class="num-in"><input class="ob-width" type="number" inputmode="decimal" min="12" max="120" step="any" aria-label="Width in inches"><i>in</i></span></label>
      <button type="button" class="ob-rm" aria-label="Remove this door or window">×</button>`;
    $('.ob-kind', row).value = kind || 'door';
    $('.ob-width', row).value = OB_DEFAULT_W[kind || 'door'];
    list.appendChild(row);
    $('#obst-add').disabled = $$('.ob', list).length >= 6;
    return row;
  }

  function readObstacles(w, d) {
    const list = []; let err = '';
    $$('.ob').forEach((row) => {
      const kind = $('.ob-kind', row).value, wall = $('.ob-wall', row).value;
      const fromRaw = $('.ob-from', row).value.trim();
      const from = fromRaw === '' ? 0 : parseFloat(fromRaw), width = parseFloat($('.ob-width', row).value);
      if (!(from >= 0) || !(width >= 12 && width <= 120)) { err = err || `Check the ${kind}: width 12 to 120 in, and a start of 0 or more.`; return; }
      const wallLen = (wall === 'back' || wall === 'front') ? w : d;
      if (wallLen >= 24 && from + width > wallLen + 0.01) { err = err || `The ${kind} on the ${wall} wall runs past the end of that ${num(wallLen)} in wall.`; return; }
      list.push({ kind, wall, from, width });
    });
    return { list, err };
  }

  const checked = (name) => { const el = $(`input[name="${name}"]:checked`); return el ? el.value : null; };

  function readConfig() {
    const errs = {};
    const missing = [];

    const wRaw = $('#width').value.trim(), dRaw = $('#depth').value.trim();
    const w = parseFloat(wRaw), d = parseFloat(dRaw);
    if (wRaw === '') missing.push('width');
    else if (!(w >= 24 && w <= 240)) errs.width = 'Enter a width from 24 to 240 inches.';
    if (dRaw === '') missing.push('depth');
    else if (!(d >= 24 && d <= 240)) errs.depth = 'Enter a depth from 24 to 240 inches.';
    if (checked('standing') === null) missing.push('standing');
    if (checked('drawers') === null) missing.push('drawers');

    const raw = $('#budget').value.trim();
    let budget = null;
    if (raw !== '') {
      const b = parseFloat(raw);
      if (!(b > 0 && b <= 1000000)) errs.budget = 'Enter an amount above $0, or leave it blank.';
      else budget = b;
    }

    const owned = $('#pcowned').checked;
    const paidRaw = $('#pcpaid').value.trim();
    let pcPaid = 0;
    if (owned && paidRaw !== '') {
      const p = parseFloat(paidRaw);
      if (!(p >= 0 && p <= 1000000)) errs.pcpaid = 'Enter an amount of $0 or more, or leave it blank.';
      else pcPaid = p;
    }

    const extras = {};
    $$('input[name="extra"]').forEach((c) => { extras[c.value] = c.checked && !c.disabled; });

    const ob = readObstacles(w, d);
    if (ob.err) errs.obst = ob.err;

    return {
      errs, missing,
      cfg: {
        width: w, depth: d, budget, extras,
        corner: checked('corner') || 'none',
        obstacles: ob.list,
        standing: checked('standing') === 'yes',
        drawers: checked('drawers') === 'yes',
        pc: $('#pcsize').value,
        pcOwned: owned,
        pcPaid,
        tower: checked('tower'),
        monitors: $$('.mon-size').map((s) => s.value),
        keyboard: $('#keyboard').value,
        pad: $('#pad').value,
        speakers: $('#speakers').value,
      },
    };
  }

  function showErrors(errs) {
    ['width', 'depth', 'budget', 'pcpaid'].forEach((id) => {
      const el = $('#' + id), msg = $('#' + id + '-err');
      const show = errs[id] && touched.has(id);
      el.setAttribute('aria-invalid', show ? 'true' : 'false');
      msg.textContent = show ? errs[id] : '';
    });
    $('#obst-err').textContent = errs.obst && touched.has('obst') ? errs.obst : '';
  }

  function syncFatigue() {
    const standing = checked('standing') === 'yes';
    const box = $('#chip-fatigue input');
    box.disabled = !standing;
    if (!standing) box.checked = false;
    $('#fatigue-hint').hidden = standing;
  }

  function syncPaid() { $('#paid-field').hidden = !$('#pcowned').checked; }

  /* ---------- verdict / checks / shopping (HTML) ---------- */
  function renderVerdict(rec) {
    const { cfg, desk, level, shop } = rec;
    const titles = { ok: 'Everything fits', warn: 'It fits, with a few tight spots', fail: "This setup doesn't fit" };
    let sub;
    if (level === 'fail') {
      const fails = rec.plan.checks.filter((c) => c.status === 'fail' && c.id !== 'budget');
      sub = fails.length === 1
        ? fails[0].detail
        : `It doesn't fit for ${fails.length} reasons: ${fails.map((c) => c.title.toLowerCase()).join('; ')}. Details below.`;
    } else if (level === 'warn') {
      const tight = rec.plan.checks.filter((c) => c.status === 'warn').map((c) => c.title.toLowerCase());
      sub = `A ${deskSize(desk)} ${cfg.standing ? 'standing ' : ''}desk works in your ${inch(cfg.width)} × ${inch(cfg.depth)} space. Watch out for: ${tight.join(', ')}.`;
    } else {
      sub = `A ${deskSize(desk)} ${cfg.standing ? 'standing ' : ''}desk works in your ${inch(cfg.width)} × ${inch(cfg.depth)} space.`;
    }

    let need = '';
    if (level === 'fail') {
      if (rec.minSpace) {
        const m = rec.minSpace;
        need = `<p class="v-need"><b>What it would take:</b> about ${inch(m.width)} wide × ${inch(m.depthMin)} deep (${inch(m.depthGood)} deep for comfortable chair room) with the ${deskSize(m.desk)} desk. Your space is ${inch(cfg.width)} × ${inch(cfg.depth)}.</p>`;
      } else {
        need = '<p class="v-need"><b>What it would take:</b> no desk in the catalog is big enough for this gear, even in a bigger room. Try fewer or smaller monitors, or move something off the desktop.</p>';
      }
    }

    const incl = shop.spent > 0 ? `<small>Includes ${money(shop.spent)} for your PC</small>` : '';
    let budgetFact;
    if (shop.budget == null) {
      budgetFact = `<div class="fact"><div class="k">Estimated total</div><div class="v">${money(shop.total)}<small>No budget set</small>${incl}</div></div>`;
    } else if (shop.diff >= 0) {
      budgetFact = `<div class="fact good"><div class="k">Estimated total</div><div class="v">${money(shop.total)}<small>${money(shop.diff)} under your ${money(shop.budget)} budget</small>${incl}</div></div>`;
    } else {
      budgetFact = `<div class="fact over"><div class="k">Estimated total</div><div class="v">${money(shop.total)}<small>${money(-shop.diff)} over your ${money(shop.budget)} budget</small>${incl}</div></div>`;
    }

    const deskLabel = !rec.isBest ? 'Your pick' : level === 'fail' ? 'Closest desk' : 'Recommended desk';
    $('#verdict').className = `verdict card ${level}`;
    $('#verdict').innerHTML = `
      <div class="v-top">
        <div class="v-icon">${ICON[level]}</div>
        <div>
          <h2 class="v-title">${titles[level]}</h2>
          <p class="v-sub">${sub}</p>
        </div>
      </div>
      ${need}
      <div class="v-facts">
        <div class="fact"><div class="k">${deskLabel}</div><div class="v">${desk.name}<small>${deskSize(desk)} · ${money(desk.price)} est.</small></div></div>
        ${budgetFact}
      </div>`;

    // mobile bar
    const bar = $('#mb-status');
    const budgetBit = shop.budget == null ? 'est.' : shop.diff >= 0 ? `${money(shop.diff)} under budget` : `${money(-shop.diff)} over budget`;
    bar.innerHTML = `<span class="mb-dot ${level}">${ICON[level]}</span><span class="mb-text"><b>${titles[level]}</b><span>${money(shop.total)} · ${budgetBit}</span></span>`;
    $('#mobilebar').hidden = false;
  }

  function renderChecks(rec) {
    $('#checks').innerHTML = rec.plan.checks.map((c) => `
      <li class="check ${c.status}">
        <span class="c-ico">${ICON[c.status]}</span>
        <div>
          <div class="c-title">${c.title} <span class="tag">${c.id === 'budget' && c.status === 'fail' ? 'Over' : c.id === 'budget' && c.status === 'ok' ? 'Within' : TAG[c.status]}</span></div>
          <p class="c-detail">${c.detail}</p>
        </div>
      </li>`).join('');
  }

  function renderShopping(rec) {
    const { shop } = rec;
    const groups = [];
    shop.lines.forEach((l) => {
      let g = groups.find((x) => x.name === l.group);
      if (!g) { g = { name: l.group, lines: [] }; groups.push(g); }
      g.lines.push(l);
    });

    const html = groups.map((g) => `
      <div class="s-group">
        <h3>${g.name}</h3>
        ${g.lines.map((l) => l.owned
          ? `<div class="line owned"><div><span class="l-name">${l.name}</span><span class="l-spec">${l.spec}</span></div><div class="l-price"><strong>${l.paid > 0 ? money(l.paid) + ' paid' : 'Already owned'}</strong><small>${l.paid > 0 ? 'counts toward your budget' : 'not in your total'}</small></div></div>`
          : `<div class="line"><div><span class="l-name">${l.qty > 1 ? l.qty + ' × ' : ''}${l.name}</span><span class="l-spec">${l.spec}</span></div><div class="l-price"><strong>~${money(l.total)}</strong>${l.qty > 1 ? `<small>~${money(l.unit)} each</small>` : ''}</div></div>`).join('')}
      </div>`).join('');

    let budgetHtml = '';
    if (shop.budget != null) {
      const pct = Math.min(100, Math.round((shop.total / shop.budget) * 100));
      const over = shop.diff < 0;
      budgetHtml = `
        <div class="t-row"><span class="k">Your budget</span><span><b>${money(shop.budget)}</b></span></div>
        <div class="meter ${over ? 'over' : ''}" role="img" aria-label="${pct}% of budget used"><span style="width:${pct}%"></span></div>
        <p class="b-note ${over ? 'over' : 'ok'}">${over ? `${money(-shop.diff)} over budget` : `${money(shop.diff)} left in your budget`}</p>`;
    }

    $('#shopping').innerHTML = `${html}
      <div class="totals">
        ${shop.spent > 0 ? `<div class="t-row"><span class="k">New purchases</span><span>~${money(shop.newTotal)}</span></div>
        <div class="t-row"><span class="k">Your PC (already paid)</span><span>${money(shop.spent)}</span></div>` : ''}
        <div class="t-row"><span class="k">Estimated total</span><span class="big">${money(shop.total)}</span></div>
        ${budgetHtml}
      </div>
      <p class="fine">All prices are rough US estimates for generic items. Real prices and sizes vary, so check the product page before you buy.</p>`;
  }

  /* ---------- the drawing ---------- */
  const COL = {
    wood1: '#ecd5ad', wood2: '#dbba89', woodLine: '#b48f5b',
    mon: '#1b2535', monFoot: '#43516a', screen: '#7fb0ff',
    kb: '#2e394b', pad: '#76879f', mat: '#4f5f7b', mouse: '#f3f5f9',
    tower: '#3b465b', towerTop: '#4d5a73', drawers: '#cfd5df', chair: '#5b687c', chairDark: '#394356',
    fatigue: '#c3cad6', speaker: '#2f3b4d', lamp: '#f2b640', hp: '#8e6bd8',
    ok: '#2f9e6f', warn: '#d98a00', bad: '#c5352f', dim: '#7b8596', ink: '#16202e',
  };
  const SWATCH = {
    desk: COL.wood2, monitor: COL.mon, keyboard: COL.kb, pad: COL.mat, mouse: COL.mouse, tower: COL.tower,
    drawers: COL.drawers, chair: COL.chair, fatigue: COL.fatigue, speaker: COL.speaker, lamp: COL.lamp,
    headphones: COL.hp, clearance: '#bfe5d2', door: '#f6dca6', window: '#8fb8ff',
  };

  const f = (n) => Math.round(n * 100) / 100;

  function renderSvg(plan, cw, maxH) {
    const W = plan.W, D = plan.D;
    let minX = 0, minY = 0, maxX = W, maxY = D;
    plan.shapes.forEach((s) => {
      minX = Math.min(minX, s.x); minY = Math.min(minY, s.y);
      maxX = Math.max(maxX, s.x + s.w); maxY = Math.max(maxY, s.y + s.h);
    });

    // px padding around the drawing for dimension lines + labels
    const PL = 44, PR = 14, PT = 40, PB = 46;
    const bw = maxX - minX;
    const bh = maxY - minY;
    // inches per CSS pixel: wide enough for the container AND short enough to stay on screen
    const u = Math.max(bw / Math.max(160, cw - PL - PR), bh / Math.max(240, maxH - PT - PB));
    const pxW = bw / u + PL + PR;                         // rendered width in CSS px
    const vx = minX - PL * u, vy = minY - PT * u;
    const vw = bw + (PL + PR) * u, vh = (maxY - minY) + (PT + PB) * u;
    const px = (n) => f(n * u);
    const fs = px(10.5);                                  // label font size in user units

    const out = [];
    const defs = `
      <defs>
        <linearGradient id="dp-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COL.wood1}"/><stop offset="1" stop-color="${COL.wood2}"/></linearGradient>
        <pattern id="dp-grain" width="26" height="3.4" patternUnits="userSpaceOnUse"><path d="M0 1.2 Q6.5 0.2 13 1.2 T26 1.2" fill="none" stroke="${COL.woodLine}" stroke-opacity=".22" stroke-width=".14"/></pattern>
        <pattern id="dp-keys" width=".82" height=".82" patternUnits="userSpaceOnUse"><rect x=".07" y=".07" width=".68" height=".68" rx=".13" fill="#fff" fill-opacity=".17"/></pattern>
        <pattern id="dp-hatch" width="${px(6)}" height="${px(6)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${px(6)}" stroke="${COL.dim}" stroke-width="${px(1.3)}"/></pattern>
        <pattern id="dp-rug" width="${px(7)}" height="${px(7)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="${px(7)}" stroke="#8a94a6" stroke-opacity=".45" stroke-width="${px(1.2)}"/></pattern>
      </defs>`;
    out.push(defs);

    // the space itself + 1 ft grid
    out.push(`<rect x="0" y="0" width="${W}" height="${D}" fill="#fff"/>`);
    let grid = '';
    for (let x = 12; x < W; x += 12) grid += `M${x} 0V${D}`;
    for (let y = 12; y < D; y += 12) grid += `M0 ${y}H${W}`;
    out.push(`<path class="o" d="${grid}" fill="none" stroke="#e7e2d6" stroke-width="1"/>`);
    out.push(`<rect class="o" x="0" y="0" width="${W}" height="${D}" fill="none" stroke="#a9b1bf" stroke-width="1.25" stroke-dasharray="6 4"/>`);
    // back wall
    out.push(`<rect x="0" y="${-px(8)}" width="${W}" height="${px(8)}" fill="url(#dp-hatch)"/>`);
    out.push(`<line class="o" x1="0" y1="0" x2="${W}" y2="0" stroke="${COL.ink}" stroke-width="3"/>`);

    const rect = (s, attrs) => `<rect x="${f(s.x)}" y="${f(s.y)}" width="${f(s.w)}" height="${f(s.h)}" ${attrs}/>`;

    // label that only draws when the text fits inside its box
    const label = (txt, cx, cy, boxW, boxH, tone, size) => {
      if (!txt) return '';
      const sz = size || 10.5;
      if (txt.length * sz * 0.6 + 6 > boxW / u || sz + 3 > boxH / u) return '';
      const light = tone === 'light';
      return `<text x="${f(cx)}" y="${f(cy)}" text-anchor="middle" dominant-baseline="central" font-size="${px(sz)}" fill="${light ? '#fff' : COL.ink}" ` +
        `stroke="${light ? 'rgba(10,16,26,.55)' : 'rgba(255,255,255,.92)'}" stroke-width="${px(2.6)}" paint-order="stroke" stroke-linejoin="round">${txt}</text>`;
    };
    const badOverlay = (s) => s.bad
      ? rect(s, `class="o" rx="1" fill="rgba(197,53,47,.2)" stroke="${COL.bad}" stroke-width="1.6" stroke-dasharray="5 3"`)
      : '';

    (plan.obstacles || []).forEach((o) => {
      const w = o.width, p = o.from;
      if (o.kind === 'door') {
        let reg, leaf, arc, gap;
        if (o.wall === 'back') { reg = [p, 0, w, w]; leaf = [p, 0, p, w]; arc = `M${f(p + w)} 0A${w} ${w} 0 0 1 ${f(p)} ${w}`; gap = [p, 0, p + w, 0]; }
        else if (o.wall === 'front') { reg = [p, D - w, w, w]; leaf = [p, D, p, D - w]; arc = `M${f(p + w)} ${D}A${w} ${w} 0 0 0 ${f(p)} ${f(D - w)}`; gap = [p, D, p + w, D]; }
        else if (o.wall === 'left') { reg = [0, p, w, w]; leaf = [0, p, w, p]; arc = `M0 ${f(p + w)}A${w} ${w} 0 0 0 ${w} ${f(p)}`; gap = [0, p, 0, p + w]; }
        else { reg = [W - w, p, w, w]; leaf = [W, p, W - w, p]; arc = `M${W} ${f(p + w)}A${w} ${w} 0 0 1 ${f(W - w)} ${f(p)}`; gap = [W, p, W, p + w]; }
        out.push(`<line class="o" x1="${f(gap[0])}" y1="${f(gap[1])}" x2="${f(gap[2])}" y2="${f(gap[3])}" stroke="#fff" stroke-width="7"/>`);
        out.push(`<rect class="o" x="${f(reg[0])}" y="${f(reg[1])}" width="${f(reg[2])}" height="${f(reg[3])}" fill="#d98a00" fill-opacity=".09" stroke="#d98a00" stroke-width="1.25" stroke-dasharray="5 4"/>`);
        out.push(`<path class="o" d="${arc}" fill="none" stroke="#b9770a" stroke-width="1" stroke-dasharray="3 3"/>`);
        out.push(`<line class="o" x1="${f(leaf[0])}" y1="${f(leaf[1])}" x2="${f(leaf[2])}" y2="${f(leaf[3])}" stroke="#b9770a" stroke-width="2.5" stroke-linecap="round"/>`);
        out.push(label('Door', reg[0] + reg[2] * .62, reg[1] + reg[3] * .62, reg[2] * .5, reg[3] * .5, 'dark', 10));
      } else {
        const g = o.wall === 'back' ? [p, 0, p + w, 0] : o.wall === 'front' ? [p, D, p + w, D] : o.wall === 'left' ? [0, p, 0, p + w] : [W, p, W, p + w];
        out.push(`<line class="o" x1="${f(g[0])}" y1="${f(g[1])}" x2="${f(g[2])}" y2="${f(g[3])}" stroke="#6ea6f5" stroke-width="7"/>`);
        out.push(`<line class="o" x1="${f(g[0])}" y1="${f(g[1])}" x2="${f(g[2])}" y2="${f(g[3])}" stroke="#fff" stroke-width="3"/>`);
        if (o.wall === 'back') out.push(label('Window', p + w / 2, px(14), w, px(16), 'dark', 10));
        if (o.wall === 'front') out.push(label('Window', p + w / 2, D - px(14), w, px(16), 'dark', 10));
      }
    });

    plan.shapes.forEach((s) => {
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      switch (s.t) {
        case 'clearance': {
          const col = s.status === 'fail' ? COL.bad : COL[s.status];
          out.push(rect(s, `class="o" rx="3" fill="${col}" fill-opacity=".09" stroke="${col}" stroke-opacity=".6" stroke-width="1.25" stroke-dasharray="5 4"`));
          out.push(label(`${inch(Math.max(0, s.avail))} behind the desk`, cx, s.y + s.h - px(11), s.w, px(14), 'dark', 10.5));
          break;
        }
        case 'fatigue':
          out.push(rect(s, `class="o" rx="2.5" fill="${COL.fatigue}" stroke="#8a94a6" stroke-width="1.25"`));
          out.push(rect(s, `rx="2.5" fill="url(#dp-rug)"`));
          out.push(label(s.label, s.x + px(18), s.y + s.h - px(10), s.w, s.h, 'dark', 10));
          break;
        case 'desk':
          if (s.L) {
            const x = s.x, y = s.y, w = s.w, h = s.h, a = s.L.arm, dd = s.L.depth;
            const d = s.L.side === 'left'
              ? `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + dd)}H${f(x + a)}V${f(y + h)}H${f(x)}Z`
              : `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x + w - a)}V${f(y + dd)}H${f(x)}Z`;
            out.push(`<path class="o" d="${d}" fill="url(#dp-wood)" stroke="${COL.woodLine}" stroke-width="1.5" stroke-linejoin="round"/>`);
            out.push(`<path d="${d}" fill="url(#dp-grain)"/>`);
            if (s.bad) out.push(`<path class="o" d="${d}" fill="rgba(197,53,47,.2)" stroke="${COL.bad}" stroke-width="1.6" stroke-dasharray="5 3" stroke-linejoin="round"/>`);
          } else {
            out.push(rect(s, `class="o" rx="1.4" fill="url(#dp-wood)" stroke="${COL.woodLine}" stroke-width="1.5"`));
            out.push(rect(s, `rx="1.4" fill="url(#dp-grain)"`));
            out.push(badOverlay(s));
          }
          break;
        case 'drawers':
          if (s.under) {
            out.push(rect(s, `class="o" rx="1" fill="${COL.drawers}" fill-opacity=".28" stroke="#5d697c" stroke-width="1.25" stroke-dasharray="4 3"`));
          } else {
            out.push(rect(s, `class="o" rx="1" fill="${COL.drawers}" stroke="#7c889b" stroke-width="1.25"`));
          }
          if (!s.under) out.push(`<line class="o" x1="${f(s.x + s.w * .3)}" y1="${f(s.y + s.h - 1.8)}" x2="${f(s.x + s.w * .7)}" y2="${f(s.y + s.h - 1.8)}" stroke="#6b778a" stroke-width="1.5" stroke-linecap="round"/>`);
          out.push(label(s.label, cx, cy, s.w, s.h, 'dark'));
          out.push(badOverlay(s));
          break;
        case 'tower':
          if (s.under) {
            out.push(rect(s, `class="o" rx="1" fill="${COL.tower}" fill-opacity=".12" stroke="${COL.tower}" stroke-width="1.25" stroke-dasharray="4 3"`));
            out.push(label(s.label, cx, cy, s.w, s.h, 'dark'));
          } else {
            out.push(rect(s, `class="o" rx="1" fill="${COL.tower}" stroke="#222b3b" stroke-width="1"`));
            out.push(`<rect x="${f(s.x + .9)}" y="${f(s.y + .9)}" width="${f(s.w - 1.8)}" height="${f(s.h - 1.8)}" rx=".6" fill="${COL.towerTop}"/>`);
            out.push(label(s.label, cx, cy, s.w, s.h, 'light'));
          }
          out.push(badOverlay(s));
          break;
        case 'pad':
          out.push(rect(s, `class="o" rx="${s.mat ? 1.4 : 1.2}" fill="${s.mat ? COL.mat : COL.pad}" stroke="${s.mat ? '#3b4962' : '#586a85'}" stroke-width="1"`));
          if (s.mat) out.push(`<rect class="o" x="${f(s.x + .7)}" y="${f(s.y + .7)}" width="${f(s.w - 1.4)}" height="${f(s.h - 1.4)}" rx="1" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="1" stroke-dasharray="3 3"/>`);
          out.push(label(s.label, cx, s.y + s.h - Math.min(px(9), s.h * .22), s.w, s.h * .5, 'light', 10));
          out.push(badOverlay(s));
          break;
        case 'keyboard':
          out.push(rect(s, `class="o" rx=".8" fill="${COL.kb}" stroke="#1d2635" stroke-width="1"`));
          out.push(`<rect x="${f(s.x + .25)}" y="${f(s.y + .25)}" width="${f(s.w - .5)}" height="${f(s.h - .5)}" rx=".6" fill="url(#dp-keys)"/>`);
          out.push(label(s.label, cx, cy, s.w * .9, s.h, 'light', 10));
          out.push(badOverlay(s));
          break;
        case 'mouse':
          out.push(rect(s, `class="o" rx="${f(s.w / 2)}" fill="${COL.mouse}" stroke="#8c97aa" stroke-width="1"`));
          out.push(`<line class="o" x1="${f(cx)}" y1="${f(s.y + .3)}" x2="${f(cx)}" y2="${f(s.y + s.h * .38)}" stroke="#8c97aa" stroke-width="1"/>`);
          out.push(badOverlay(s));
          break;
        case 'monitor': {
          const t = 1.8;
          if (s.arm) {
            out.push(`<rect x="${f(cx - 1.3)}" y="${f(s.y)}" width="2.6" height="2.6" rx=".5" fill="${COL.monFoot}"/>`);
            out.push(`<line class="o" x1="${f(cx)}" y1="${f(s.y + 1)}" x2="${f(cx)}" y2="${f(s.y + 1.6)}" stroke="${COL.monFoot}" stroke-width="3"/>`);
          } else {
            const bw = Math.min(11, s.w * .42);
            out.push(`<rect x="${f(cx - bw / 2)}" y="${f(s.y + t)}" width="${f(bw)}" height="${f(s.h - t)}" rx=".9" fill="${COL.monFoot}"/>`);
          }
          const py = s.arm ? s.y + .8 : s.y;
          out.push(`<rect x="${f(s.x)}" y="${f(py)}" width="${f(s.w)}" height="${t}" rx=".7" fill="${COL.mon}"/>`);
          out.push(`<rect x="${f(s.x + .6)}" y="${f(py + t - .45)}" width="${f(s.w - 1.2)}" height=".4" rx=".2" fill="${COL.screen}" fill-opacity=".85"/>`);
          if (!s.arm) out.push(label(s.label, cx, s.y + t + (s.h - t) / 2, Math.min(11, s.w * .42) + px(6), s.h - t, 'light', 9.5));
          else out.push(label(s.label, cx, py + t + px(8), s.w, px(14), 'dark', 10));
          out.push(badOverlay(s));
          break;
        }
        case 'speaker':
          out.push(rect(s, `class="o" rx="${f(Math.min(1, s.w * .15))}" fill="${COL.speaker}" stroke="#1b2432" stroke-width="1"`));
          out.push(`<circle cx="${f(cx)}" cy="${f(s.y + s.h * .64)}" r="${f(s.w * .27)}" fill="#202a38" stroke="#7d8aa0" stroke-width=".25"/>`);
          out.push(`<circle cx="${f(cx)}" cy="${f(s.y + s.h * .24)}" r="${f(s.w * .1)}" fill="#7d8aa0"/>`);
          out.push(badOverlay(s));
          break;
        case 'lamp':
          out.push(`<line class="o" x1="${f(s.x + 2.1)}" y1="${f(s.y + s.h - 2.1)}" x2="${f(s.x + s.w - 1.8)}" y2="${f(s.y + 1.8)}" stroke="#b9831c" stroke-width="2.2" stroke-linecap="round"/>`);
          out.push(`<circle class="o" cx="${f(s.x + 2.1)}" cy="${f(s.y + s.h - 2.1)}" r="2" fill="${COL.lamp}" stroke="#b9831c" stroke-width="1"/>`);
          out.push(`<circle class="o" cx="${f(s.x + s.w - 1.9)}" cy="${f(s.y + 1.9)}" r="1.9" fill="#fff0c2" stroke="#b9831c" stroke-width="1"/>`);
          out.push(badOverlay(s));
          break;
        case 'headphones':
          out.push(`<circle class="o" cx="${f(cx)}" cy="${f(cy)}" r="${f(s.w / 2)}" fill="${COL.hp}" fill-opacity=".9" stroke="#6a49b8" stroke-width="1"/>`);
          out.push(`<circle class="o" cx="${f(cx)}" cy="${f(cy)}" r="${f(s.w * .27)}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.25"/>`);
          out.push(badOverlay(s));
          break;
        case 'chair': {
          const r = s.w / 2;
          out.push(`<circle class="o" cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="#fff" fill-opacity=".55" stroke="#aab3c2" stroke-width="1" stroke-dasharray="3 3"/>`);
          out.push(`<rect x="${f(cx - 10.5)}" y="${f(cy - 10)}" width="21" height="19" rx="4.5" fill="${COL.chair}" stroke="${COL.chairDark}" stroke-width=".4"/>`);
          out.push(`<rect x="${f(cx - 12.5)}" y="${f(cy - 5)}" width="2.8" height="12" rx="1.2" fill="${COL.chairDark}"/>`);
          out.push(`<rect x="${f(cx + 9.7)}" y="${f(cy - 5)}" width="2.8" height="12" rx="1.2" fill="${COL.chairDark}"/>`);
          out.push(`<rect x="${f(cx - 10)}" y="${f(cy + 9)}" width="20" height="3.6" rx="1.8" fill="${COL.chairDark}"/>`);
          out.push(label(s.label, cx, cy - 1, 20 * 1, 17, 'light', 10));
          if (s.bad) out.push(`<circle class="o" cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="rgba(197,53,47,.2)" stroke="${COL.bad}" stroke-width="1.6" stroke-dasharray="5 3"/>`);
          break;
        }
        default: break;
      }
    });

    /* dimension lines */
    const dimStyle = `stroke="${COL.dim}" stroke-width="1"`;
    const tick = px(3.2);
    const dimH = (x1, x2, y, txt, ty) =>
      `<g><line class="o" x1="${f(x1)}" y1="${f(y)}" x2="${f(x2)}" y2="${f(y)}" ${dimStyle}/>` +
      `<line class="o" x1="${f(x1)}" y1="${f(y - tick)}" x2="${f(x1)}" y2="${f(y + tick)}" ${dimStyle}/>` +
      `<line class="o" x1="${f(x2)}" y1="${f(y - tick)}" x2="${f(x2)}" y2="${f(y + tick)}" ${dimStyle}/>` +
      `<text x="${f((x1 + x2) / 2)}" y="${f(ty)}" text-anchor="middle" dominant-baseline="central" font-size="${fs}" fill="${COL.ink}">${txt}</text></g>`;
    const dimV = (x, y1, y2, txt, tx) =>
      `<g><line class="o" x1="${f(x)}" y1="${f(y1)}" x2="${f(x)}" y2="${f(y2)}" ${dimStyle}/>` +
      `<line class="o" x1="${f(x - tick)}" y1="${f(y1)}" x2="${f(x + tick)}" y2="${f(y1)}" ${dimStyle}/>` +
      `<line class="o" x1="${f(x - tick)}" y1="${f(y2)}" x2="${f(x + tick)}" y2="${f(y2)}" ${dimStyle}/>` +
      `<text transform="translate(${f(tx)} ${f((y1 + y2) / 2)}) rotate(-90)" text-anchor="middle" dominant-baseline="central" font-size="${fs}" fill="${COL.ink}">${txt}</text></g>`;

    out.push(dimH(0, W, maxY + px(14), `${inch(W)} wide`, maxY + px(28)));
    out.push(dimV(minX - px(14), 0, D, `${inch(D)} deep`, minX - px(28)));
    out.push(dimH(plan.deskX, plan.deskX + plan.desk.w, -px(20), `${inch(plan.desk.w)} desk`, -px(31)));

    const aria = plan.summary || 'Top-down plan of the desk setup';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}" style="width:${Math.floor(pxW)}px" role="img" aria-label="${aria}">${out.join('')}</svg>`;
  }

  function renderLegend(plan) {
    const obs = plan.obstacles || [];
    const items = plan.legend.slice();
    if (obs.some((o) => o.kind === 'door')) items.push({ t: 'door', name: 'Door swing', dim: 'kept clear' });
    if (obs.some((o) => o.kind === 'window')) items.push({ t: 'window', name: 'Window', dim: '' });
    $('#legend').innerHTML = items.map((l) => {
      const dashed = l.under ? ' dashed' : '';
      return `<li><span class="sw${dashed}" style="background:${SWATCH[l.t] || '#ccc'}"></span><span><b>${l.name}</b> <span class="dim">${l.dim}</span></span></li>`;
    }).join('');
  }

  /* ---------- put it together ---------- */
  let last = null;
  let lastWidth = 0;

  function drawCanvas() {
    if (!last) return;
    const box = $('#canvas');
    const cw = box.clientWidth || 640;
    lastWidth = cw;
    box.innerHTML = renderSvg(last.plan, cw - 12, Math.min(window.innerHeight * 0.85, 900));
  }

  const OPT_CHIP = { ok: 'Fits', warn: 'Tight', fail: "Doesn't fit" };

  function renderOptions(rec) {
    $('#options').innerHTML = rec.options.map((o) => {
      const sel = o.desk.id === rec.desk.id;
      let bud = '';
      if (o.diff != null) bud = o.diff >= 0
        ? `<span class="o-note"><span class="o-bud ok">${money(o.diff)} under budget</span></span>`
        : `<span class="o-note"><span class="o-bud over">${money(-o.diff)} over budget</span></span>`;
      return `<label class="dopt ${o.level}${sel ? ' selected' : ''}">
        <input type="radio" name="deskopt" value="${o.desk.id}"${sel ? ' checked' : ''}>
        <span class="o-dot" aria-hidden="true"></span>
        <span class="o-body">
          <span class="o-top"><b>${o.desk.name}</b>${o.best ? '<span class="o-best">Best match</span>' : ''}${o.closest ? '<span class="o-best o-closest">Closest</span>' : ''}${o.custom ? '<span class="o-custom">Custom size</span>' : ''}</span>
          <span class="o-size">${deskSize(o.desk)} · ${money(o.desk.price)} est.</span>
          <span class="o-note">${o.note} · Setup ${money(o.total)}</span>${bud}
        </span>
        <span class="o-chip ${o.level}">${OPT_CHIP[o.level]}</span>
      </label>`;
    }).join('');
  }

  const TODO = {
    width: 'Your space’s width',
    depth: 'Your space’s depth',
    standing: 'Standing desk: yes or no',
    drawers: 'Drawers: yes or no',
  };

  function showEmpty(missing) {
    results.classList.add('is-empty');
    results.classList.remove('stale');
    $('#stale').hidden = true;
    $('#todo').innerHTML = Object.keys(TODO).map((k) => {
      const done = missing.indexOf(k) < 0;
      return `<li class="${done ? 'done' : ''}"><span class="t-ico" aria-hidden="true">${done ? ICON.ok : ''}</span>${TODO[k]}</li>`;
    }).join('');
    $('#mb-status').innerHTML = `<span class="mb-dot info">${ICON.info}</span><span class="mb-text"><b>Your desk options</b><span>Answer ${missing.length} more above to see them</span></span>`;
    $('#mb-btn').hidden = true;
    $('#mobilebar').hidden = false;
    last = null;
  }

  let selectedDesk = null;

  function update() {
    const { cfg, errs, missing } = readConfig();
    showErrors(errs);
    const bad = Object.keys(errs).length > 0;

    if (missing.length) { showEmpty(missing); return; }
    results.classList.toggle('stale', bad && !!last);
    $('#stale').hidden = !(bad && last);
    if (bad) return;

    results.classList.remove('is-empty');
    $('#mb-btn').hidden = false;
    last = P.recommend(cfg, selectedDesk);
    if (!last.options.some((o) => o.desk.id === selectedDesk)) selectedDesk = null;
    renderVerdict(last);
    renderOptions(last);
    drawCanvas();
    renderLegend(last.plan);
    renderChecks(last);
    renderShopping(last);
  }

  let raf = 0;
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); };

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    if (e.target.name === 'mcount') syncMonitorSelects();
    if (e.target.name === 'standing') syncFatigue();
    schedule();
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'pcowned') { fillPcOptions(); syncPaid(); }
    if (e.target.name === 'mcount') syncMonitorSelects();
    if (e.target.name === 'standing') syncFatigue();
    schedule();
  });
  ['width', 'depth', 'budget', 'pcpaid'].forEach((id) => {
    $('#' + id).addEventListener('blur', () => { touched.add(id); schedule(); });
  });
  $('#start-over').addEventListener('click', () => {
    form.reset();
    $('#obst-list').innerHTML = '';
    $('#obst-add').disabled = false;
    touched.clear();
    selectedDesk = null;
    fillPcOptions(); syncMonitorSelects(); syncFatigue(); syncPaid();
    update();
    window.scrollTo({ top: $('#planner').offsetTop - 8, behavior: 'auto' });
  });
  $('#obst-add').addEventListener('click', () => {
    const row = addObstacle('door');
    touched.add('obst');
    if (row) $('.ob-kind', row).focus();
    schedule();
  });
  $('#obst-list').addEventListener('click', (e) => {
    const b = e.target.closest('.ob-rm');
    if (!b) return;
    b.closest('.ob').remove();
    $('#obst-add').disabled = false;
    touched.add('obst');
    $('#obst-add').focus();
    schedule();
  });
  $('#obst-list').addEventListener('change', (e) => {
    touched.add('obst');
    if (e.target.classList.contains('ob-kind')) {
      const wEl = $('.ob-width', e.target.closest('.ob'));
      if (['32', '36', ''].indexOf(wEl.value.trim()) >= 0) wEl.value = OB_DEFAULT_W[e.target.value];
    }
  });
  $('#options').addEventListener('change', (e) => {
    if (e.target.name === 'deskopt') { selectedDesk = e.target.value; update(); }
  });

  // Redraw the SVG when its container changes width, so labels stay a readable size.
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      const w = $('#canvas').clientWidth;
      if (last && Math.abs(w - lastWidth) >= 2) drawCanvas();
    }).observe($('#canvas'));
  }
  window.addEventListener('resize', () => { if (last) drawCanvas(); });

  // Mobile bar: hide it while the results are on screen.
  const bar = $('#mobilebar');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      entries.forEach((en) => bar.classList.toggle('away', en.isIntersecting));
    }, { threshold: 0.12 }).observe(results);
  }
  $('#mb-btn').addEventListener('click', (e) => {
    e.preventDefault();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    results.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  });

  /* ---------- brands: CTA buttons + embed snippet ---------- */
  $$('[data-cta]').forEach((a) => { if (BRAND_CONTACT) { a.href = BRAND_CONTACT; a.hidden = false; } });

  const isWeb = /^https?:$/.test(location.protocol);
  const pageUrl = isWeb ? location.origin + location.pathname.replace(/index\.html$/, '') : 'https://your-site.netlify.app/';
  const pageOrigin = new URL(pageUrl).origin;
  const snippet = [
    '<iframe id="desk-fit-planner" src="' + pageUrl + '?embed=1"',
    '        title="Desk setup fit planner" loading="lazy"',
    '        style="width:100%;height:900px;border:0"></iframe>',
    '<script>',
    '  window.addEventListener("message", function (e) {',
    '    if (e.origin !== "' + pageOrigin + '") return;',
    '    if (!e.data || e.data.type !== "desk-fit-planner:height") return;',
    '    document.getElementById("desk-fit-planner").style.height = e.data.height + "px";',
    '  });',
    '<\/script>',
  ].join('\n');
  $('#embed-code').textContent = snippet;
  $('#copy-embed').addEventListener('click', () => {
    const btn = $('#copy-embed');
    const done = () => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy code'; }, 1800); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(snippet).then(done, () => selectCode());
    } else selectCode();
    function selectCode() {
      const r = document.createRange(); r.selectNodeContents($('#embed-code'));
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      btn.textContent = 'Press Ctrl/Cmd+C';
    }
  });

  /* ---------- embedded mode (?embed=1) ---------- */
  const qs = new URLSearchParams(location.search);
  const accent = (qs.get('accent') || '').replace(/^#/, '');
  if (/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accent)) {            // brand color from the embedding site
    const st = document.documentElement.style;
    st.setProperty('--brand', '#' + accent);
    // Plain RGB maths (works everywhere): a darker ink and a very light tint of the accent.
    const full = accent.length === 3 ? accent.replace(/./g, (c) => c + c) : accent;
    const rgb = [0, 2, 4].map((i) => parseInt(full.substr(i, 2), 16));
    const mix = (to, t) => '#' + rgb.map((v) => Math.round(v + (to - v) * t).toString(16).padStart(2, '0')).join('');
    st.setProperty('--brand-ink', mix(0, 0.22));
    st.setProperty('--brand-soft', mix(255, 0.88));
  }
  if (document.documentElement.classList.contains('embed') && window.parent !== window && 'ResizeObserver' in window) {
    let lastH = 0;
    const sendHeight = () => {
      const h = Math.ceil(document.body.offsetHeight);
      if (h && h !== lastH) { lastH = h; window.parent.postMessage({ type: 'desk-fit-planner:height', height: h }, '*'); }
    };
    new ResizeObserver(sendHeight).observe(document.body);
    window.addEventListener('load', sendHeight);
  }

  syncMonitorSelects();
  syncFatigue();
  syncPaid();
  update();
})();
