/*
 * Layout + fit engine. No DOM here: give it a config, get back a plan.
 *
 * Coordinates are inches in "space" coordinates: x runs left to right, y runs
 * from the back wall (y = 0) toward the front of the room. The desk always sits
 * against the back wall.
 */
(function (root) {
  'use strict';

  const CAT = root.DESK_CATALOG;
  const get = CAT.byId;

  /* Rules of thumb, in inches. These are planning heuristics, not standards. */
  const K = {
    EDGE: 2,            // comfy margin at each end of the desktop
    BACK: 1,            // gap between the back edge of the desk and gear
    GAP: 2,             // gap between neighbouring items on the desk
    MON_GAP: 1,         // gap between neighbouring monitors
    ROW_GAP: 1.5,       // gap between the monitor row and keyboard row
    FRONT_MAX: 3,       // keyboard sits this far from the front edge when room allows
    FRONT_COMFY: 2.5,   // spare depth needed for wrists / palm room
    MAT_OVERLAP: 3,     // a desk mat can slide under the monitor feet by this much
    KB_PAD_GAP: 3,      // between keyboard and a small mouse pad
    MOUSE_GAP: 2.5,     // between keyboard and mouse on a desk mat
    UNDER_MARGIN: 1,    // gap between under-desk gear and the desk legs
    KNEE_MIN: 20,       // least open knee room allowed if gear goes under the desk
    KNEE_GOOD: 24,      // knee room that feels comfortable
    SIDE_GAP: 1,        // gap between the desk and floor gear beside it
    CHAIR_MIN: 30,      // minimum room behind the desk to pull a chair out
    CHAIR_GOOD: 36,     // comfortable room behind the desk
    CHAIR_OUT: 12,      // how far the chair is drawn from the desk edge
    ARM_DEPTH: 3,       // desk depth a monitor arm uses (clamp + panel)
  };

  /* ---------- tiny helpers ---------- */
  const r1 = (v) => Math.round(v * 10) / 10;
  const num = (v) => { const r = r1(v); return Number.isInteger(r) ? String(r) : r.toFixed(1); };
  const inch = (v) => num(v) + '″';
  const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const count = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  const lcFirst = (s) => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
  const ucFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const list = (arr) => arr.length < 2 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];

  function normalize(raw) {
    raw = raw || {};
    const c = Object.assign({
      width: 84, depth: 72, standing: false, drawers: true,
      monitors: ['mon-27', 'mon-27'], pc: 'pc-mid', pcOwned: false, tower: 'floor', keyboard: 'kb-tkl', pad: 'pad-mat',
      budget: null, pcPaid: 0, speakers: 'none', corner: 'none', obstacles: [],
    }, raw);
    c.extras = Object.assign(
      { chair: true, arms: false, lamp: false, headphones: false, cabletray: false, fatigue: false },
      raw.extras
    );
    if (!c.standing) c.extras.fatigue = false;       // anti-fatigue mats are for standing desks
    return c;
  }

  const isCorner = (cfg) => cfg.corner === 'left' || cfg.corner === 'right';
  const desksFor = (cfg) => CAT.items
    .filter((i) => i.type === 'desk' && !!i.standing === !!cfg.standing && (i.shape !== 'L' || isCorner(cfg)))
    .sort((a, b) => a.w * a.d - b.w * b.d);
  const deskSize = (d) => d.shape === 'L' ? `${inch(d.w)} × ${inch(d.len)} L-shape` : `${inch(d.w)} × ${inch(d.d)}`;

  /* Doors and windows, as rectangles in space coordinates. A door keeps a square of floor
   * (its width) clear for the swing; a window is just a mark on the wall. */
  const overlapAmt = (a, b) => {
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return ox > 0.01 && oy > 0.01 ? Math.min(ox, oy) : 0;
  };
  function obstacleRects(cfg) {
    const W = cfg.width, D = cfg.depth;
    return (cfg.obstacles || []).map((o) => {
      const w = o.width, f = o.from, door = o.kind === 'door';
      let r;
      if (o.wall === 'back') r = { x: f, y: 0, w, h: door ? w : 0 };
      else if (o.wall === 'front') r = { x: f, y: D - (door ? w : 0), w, h: door ? w : 0 };
      else if (o.wall === 'left') r = { x: 0, y: f, w: door ? w : 0, h: w };
      else r = { x: W - (door ? w : 0), y: f, w: door ? w : 0, h: w };
      return Object.assign({ kind: o.kind, wall: o.wall, from: f, width: w }, r);
    });
  }

  /* ================================================================
   * Build and judge the layout for ONE candidate desk.
   * ================================================================ */
  function buildPlan(desk, cfg) {
    const W = cfg.width, D = cfg.depth, DW = desk.w, DD = desk.d;
    const isL = desk.shape === 'L';
    const corner = isCorner(cfg) ? cfg.corner : 'none';       // which side wall the desk is pushed against
    const ARM = isL ? desk.d : 0;                               // depth of an L desk's return arm
    const deskLen = isL ? desk.len : DD;                        // how far the desk reaches from the back wall
    const notchLo = isL && corner === 'left' ? ARM : 0;         // the open desk edge where you sit
    const notchHi = isL && corner === 'right' ? DW - ARM : DW;
    const notchW = notchHi - notchLo;
    const checks = [];
    const add = (id, status, title, detail, short) =>
      checks.push({ id, status, title, detail, short: short || 0 });
    const layers = { clear: [], mat: [], floor: [], desk: [], under: [], top: [], chair: [] };
    const mk = (layer, t, x, y, w, h, extra) => {
      const s = Object.assign({ t, x, y, w, h }, extra);
      layers[layer].push(s);
      return s;
    };

    /* ---- 1. Floor gear (tower on the floor, drawers): under the desk, or beside it ---- */
    const tower = get[cfg.pc] || get['pc-mid'], ped = get.pedestal;
    const floorGear = [];
    if (cfg.tower === 'floor') floorGear.push({ key: 'tower', item: tower });
    if (cfg.drawers) floorGear.push({ key: 'drawers', item: ped });

    const under = [], beside = [];
    let underW = 0;
    floorGear.forEach((f) => {
      const knee = notchW - (underW + f.item.w) - 2 * K.UNDER_MARGIN;
      if (knee >= K.KNEE_MIN && f.item.d <= DD - K.UNDER_MARGIN) { under.push(f); underW += f.item.w; }
      else beside.push(f);
    });
    const kneeRoom = under.length ? notchW - underW - 2 * K.UNDER_MARGIN : notchW;

    // Floor gear that doesn't fit under the desk stands beside it. Against a corner wall it all goes
    // on the open side; otherwise drawers go left and the tower goes right. Listed nearest-first.
    const bDrawers = beside.find((f) => f.key === 'drawers'), bTower = beside.find((f) => f.key === 'tower');
    let leftItems = [], rightItems = [];
    if (corner === 'left') rightItems = [bDrawers, bTower].filter(Boolean);
    else if (corner === 'right') leftItems = [bDrawers, bTower].filter(Boolean);
    else { if (bDrawers) leftItems = [bDrawers]; if (bTower) rightItems = [bTower]; }
    const besideAll = leftItems.concat(rightItems);
    const sideSum = (arr) => arr.reduce((s, f) => s + f.item.w + K.SIDE_GAP, 0);
    const leftW = sideSum(leftItems), rightW = sideSum(rightItems);
    const asmW = leftW + DW + rightW;                          // everything along the back wall

    // Where along the back wall does it all go? Corner: pushed into the corner. Otherwise centred,
    // unless a door would be blocked, in which case slide it to somewhere that works.
    const obst = obstacleRects(cfg);
    const doors = obst.filter((o) => o.kind === 'door'), windows = obst.filter((o) => o.kind === 'window');
    const rectsAt = (ox) => {
      const dx = ox + leftW;
      const rs = [{ x: dx, y: 0, w: DW, h: DD, what: 'desk' }];
      if (isL) rs.push({ x: corner === 'left' ? dx : dx + DW - ARM, y: DD, w: ARM, h: deskLen - DD, what: 'desk' });
      let lx = dx - K.SIDE_GAP;
      leftItems.forEach((f) => { lx -= f.item.w; rs.push({ x: lx, y: 0, w: f.item.w, h: f.item.d, what: f.key }); lx -= K.SIDE_GAP; });
      let rx = dx + DW + K.SIDE_GAP;
      rightItems.forEach((f) => { rs.push({ x: rx, y: 0, w: f.item.w, h: f.item.d, what: f.key }); rx += f.item.w + K.SIDE_GAP; });
      return rs;
    };
    const zoneAt = (ox) => ({ x: ox + leftW + notchLo, y: DD, w: notchW, h: K.CHAIR_GOOD });

    // Preferred spot: pushed into the corner, or centred. An L desk has to stay in its corner; any other
    // desk may slide along the wall to clear a door.
    let x0 = corner === 'left' ? 0 : corner === 'right' ? W - asmW : (asmW <= W ? (W - asmW) / 2 : 0);
    if (doors.length && asmW <= W && !isL) {
      const cands = [x0, (W - asmW) / 2, 0, W - asmW];
      for (let x = 2; x < W - asmW; x += 2) cands.push(x);
      let bestScore = null, bestX = x0;
      cands.forEach((cx) => {
        const rs = rectsAt(cx), z = zoneAt(cx);
        const score = doors.reduce((sc, o) => [sc[0] + rs.filter((r) => overlapAmt(r, o)).length, sc[1] + (overlapAmt(z, o) ? 1 : 0)], [0, 0]);
        if (!bestScore || score[0] < bestScore[0] || (score[0] === bestScore[0] && score[1] < bestScore[1])) { bestScore = score; bestX = cx; }
      });
      x0 = bestX;
    }
    const deskX = x0 + leftW;
    const mkd = (layer, t, x, y, w, h, extra) => mk(layer, t, deskX + x, y, w, h, extra);

    const deskShape = mk('desk', 'desk', deskX, 0, DW, deskLen, { standing: !!desk.standing, L: isL ? { side: corner, arm: ARM, depth: DD } : null });
    const besideShapes = [];
    let lxp = deskX - K.SIDE_GAP;
    leftItems.forEach((f) => {
      lxp -= f.item.w;
      besideShapes.push(mk('floor', f.key, lxp, 0, f.item.w, f.item.d, { label: f.key === 'tower' ? 'PC' : 'Drawers' }));
      lxp -= K.SIDE_GAP;
    });
    let rxp = deskX + DW + K.SIDE_GAP;
    rightItems.forEach((f) => {
      besideShapes.push(mk('floor', f.key, rxp, 0, f.item.w, f.item.d, { label: f.key === 'tower' ? 'PC' : 'Drawers' }));
      rxp += f.item.w + K.SIDE_GAP;
    });
    const underDrawers = under.find((f) => f.key === 'drawers');
    const underTower = under.find((f) => f.key === 'tower');
    if (underDrawers) mkd('under', 'drawers', notchLo + K.UNDER_MARGIN, K.BACK, ped.w, ped.d, { under: true, label: 'Drawers' });
    if (underTower) mkd('under', 'tower', notchHi - K.UNDER_MARGIN - tower.w, K.BACK, tower.w, tower.d, { under: true, label: 'PC' });

    /* ---- 2. Back row on the desk: [left items] [speaker, monitors, speaker] [right items] ---- */
    const arms = !!cfg.extras.arms;
    const monitors = cfg.monitors.map((id) => {
      const m = get[id];
      return { kind: 'monitor', item: m, w: m.w, d: arms ? K.ARM_DEPTH : m.d, arm: arms, label: m.size };
    });
    const spk = cfg.speakers === 'studio' ? get.studio : cfg.speakers === 'speakers' ? get.speakers : null;
    const group = [];
    if (spk) group.push({ kind: 'speaker', item: spk, w: spk.w, d: spk.d });
    monitors.forEach((m) => group.push(m));
    if (spk) group.push({ kind: 'speaker', item: spk, w: spk.w, d: spk.d });

    const left = [], right = [];
    if (cfg.extras.lamp) { const i = get.lamp; left.push({ kind: 'lamp', item: i, w: i.w, d: i.d }); }
    if (cfg.extras.headphones) { const i = get.headphones; right.push({ kind: 'headphones', item: i, w: i.w, d: i.d }); }
    if (cfg.tower === 'desk') right.push({ kind: 'tower', item: tower, w: tower.w, d: tower.d, label: 'PC' });

    const gapBetween = (a, b) => (a.kind === 'monitor' && b.kind === 'monitor') ? K.MON_GAP : K.GAP;
    const seqW = (arr) => arr.reduce((s, g, i) => s + g.w + (i ? gapBetween(arr[i - 1], g) : 0), 0);
    const place = (arr, startX) => {
      let x = startX;
      arr.forEach((g, i) => { if (i) x += gapBetween(arr[i - 1], g); g.x = x; x += g.w; });
    };
    const lW = seqW(left), gW = seqW(group), rW = seqW(right);
    const lGap = left.length ? K.GAP : 0, rGap = right.length ? K.GAP : 0;
    const contentW = lW + lGap + gW + rGap + rW;

    let gx;     // x where the monitor group starts (relative to the desk's left edge)
    if (contentW <= DW - 2 * K.EDGE) {
      // Comfortable: side items hug the ends, monitors centred as far as the side items allow.
      place(left, K.EDGE);
      place(right, DW - K.EDGE - rW);
      const lo = K.EDGE + lW + lGap;
      const hi = DW - K.EDGE - rW - rGap - gW;
      gx = clamp((notchLo + notchHi) / 2 - gW / 2, lo, hi);
    } else {
      // Tight (or overflowing): pack everything side by side.
      const start = contentW <= DW - 1 ? (DW - contentW) / 2 : 0.5;
      place(left, start);
      gx = start + lW + lGap;
      place(right, gx + gW + rGap);
    }
    place(group, gx);
    const gc = gx + gW / 2;     // centre of the monitor group
    const backD = group.reduce((m, g) => Math.max(m, g.d), 0);
    const sideItems = left.concat(right);
    const deepestSide = sideItems.reduce((m, g) => (!m || g.d > m.d ? g : m), null);   // e.g. a tower on the desk
    const sideNeed = deepestSide ? K.BACK + deepestSide.d : 0;

    /* ---- 3. Front row: keyboard + mouse pad ---- */
    const kb = get[cfg.keyboard], pad = get[cfg.pad], mouse = get.mouse;
    const isMat = !!pad.mat;
    const frontW = isMat ? pad.w : kb.w + K.KB_PAD_GAP + pad.w;
    const frontD = isMat ? pad.d : Math.max(kb.d, pad.d);
    const frontNeed = isMat ? Math.max(kb.d + 2, pad.d - K.MAT_OVERLAP) : frontD;
    const needDepth = K.BACK + backD + K.ROW_GAP + frontNeed;
    const slack = DD - needDepth;
    const fm = slack >= 0 ? Math.min(K.FRONT_MAX, slack) : 0.5;    // margin to the desk's front edge
    const yFront = DD - fm - frontD;

    // Tall side items (e.g. a PC tower on the desk) can block the front row sideways.
    let loX = 0.5, hiX = DW - 0.5;
    const blockers = [];
    left.concat(right).forEach((g) => {
      if (K.BACK + g.d <= yFront + 1e-6) return;
      blockers.push(g);
      if (left.indexOf(g) >= 0) loX = Math.max(loX, g.x + g.w + 1);
      else hiX = Math.min(hiX, g.x - 1);
    });
    const span = hiX - loX;
    const frontBlocked = frontW > span + 1e-9;
    const want = isMat ? gc - frontW / 2 : gc - kb.w / 2;
    const fx = frontBlocked ? loX + (span - frontW) / 2 : clamp(want, loX, hiX - frontW);

    const frontShapes = [];
    let kbX, kbY;
    if (isMat) {
      frontShapes.push(mkd('top', 'pad', fx, yFront, pad.w, pad.d, { mat: true, label: pad.short }));
      kbX = fx + (pad.w - kb.w) / 2;
      kbY = yFront + (pad.d - kb.d) * 0.4;
      frontShapes.push(mkd('top', 'keyboard', kbX, kbY, kb.w, kb.d, { label: kb.short }));
      frontShapes.push(mkd('top', 'mouse', kbX + kb.w + K.MOUSE_GAP, yFront + (pad.d - mouse.d) * 0.4, mouse.w, mouse.d));
    } else {
      kbX = fx;
      kbY = yFront + (frontD - kb.d) / 2;
      frontShapes.push(mkd('top', 'keyboard', kbX, kbY, kb.w, kb.d, { label: kb.short }));
      const padX = fx + kb.w + K.KB_PAD_GAP;
      const padY = yFront + (frontD - pad.d) / 2;
      frontShapes.push(mkd('top', 'pad', padX, padY, pad.w, pad.d, { mat: false, label: pad.short }));
      frontShapes.push(mkd('top', 'mouse', padX + (pad.w - mouse.w) / 2, padY + (pad.d - mouse.d) / 2, mouse.w, mouse.d));
    }

    /* ---- 4. Back-row shapes ---- */
    const backShapes = [];
    const push = (g, extra) => {
      const s = mkd('top', g.kind, g.x, K.BACK, g.w, g.d, Object.assign({ label: g.label, arm: g.arm }, extra));
      backShapes.push({ s, g });
      return s;
    };
    left.forEach((g) => push(g));
    group.forEach((g) => push(g));
    right.forEach((g) => push(g));

    /* ---- 5. Chair, anti-fatigue mat, clearance zone ---- */
    const chair = get.chair;
    let kbRel = kbX + kb.w / 2;                            // keyboard centre, desk-relative: you sit here
    if (isL) kbRel = notchW >= chair.w + 2 ? clamp(kbRel, notchLo + chair.w / 2 + 1, notchHi - chair.w / 2 - 1) : (notchLo + notchHi) / 2;
    const kbCx = deskX + kbRel;
    const avail = D - DD;                                  // free depth in front of the desk
    const clearStatus = avail >= K.CHAIR_GOOD ? 'ok' : avail >= K.CHAIR_MIN ? 'warn' : 'fail';
    mk('clear', 'clearance', deskX + notchLo, DD, notchW, K.CHAIR_GOOD, { status: clearStatus, avail });
    if (cfg.extras.fatigue) {
      const m = get.fatigue;
      mk('mat', 'fatigue', kbCx - m.w / 2, DD + 1, m.w, m.d, { label: 'Mat' });
    }
    let chairShape = null;
    if (cfg.extras.chair) {
      chairShape = mk('chair', 'chair', kbCx - chair.w / 2, DD + K.CHAIR_OUT - chair.d / 2, chair.w, chair.d, { label: 'Chair' });
    }

    /* ---- 6. Judge it ---- */
    const nmOf = (f) => (f.key === 'tower' ? 'PC tower' : 'drawers');
    const beNames = besideAll.map(nmOf);
    const beWidths = besideAll.map((f) => inch(f.item.w));

    // A. Along the wall
    if (asmW <= W + 1e-9) {
      add('space', 'ok', 'Fits your space',
        beside.length
          ? `The ${inch(DW)} desk plus ${list(beNames)} beside it takes ${inch(asmW)} of your ${inch(W)} width (${inch(W - asmW)} spare).`
          : `The ${inch(DW)}-wide desk fits your ${inch(W)} width (${inch(W - DW)} spare).`);
    } else {
      add('space', 'fail', 'Too wide for your space',
        beside.length
          ? `The ${inch(DW)} desk plus ${list(beNames)} (${list(beWidths)}) beside it needs ${inch(asmW)} along the wall, but your space is ${inch(W)} wide: ${inch(asmW - W)} short.`
          : `The ${inch(DW)}-wide desk is wider than your ${inch(W)} space: ${inch(DW - W)} short.`,
        asmW - W);
    }

    // B. In front of the desk
    if (avail >= K.CHAIR_GOOD) {
      add('clearance', 'ok', 'Room for your chair',
        `${inch(avail)} between the desk and the front of your space (${inch(K.CHAIR_GOOD)} is comfortable).`);
    } else if (avail >= K.CHAIR_MIN) {
      add('clearance', 'warn', 'Chair room is snug',
        `${inch(avail)} in front of the desk. You can pull a chair out, but ${inch(K.CHAIR_GOOD)} is more comfortable.`);
    } else if (avail < 0) {
      add('clearance', 'fail', 'Desk is deeper than your space',
        `The ${inch(DD)}-deep desk is deeper than your ${inch(D)} space, and you need at least ${inch(K.CHAIR_MIN)} in front of it for a chair.`,
        K.CHAIR_MIN - avail);
    } else {
      add('clearance', 'fail', 'No room for your chair',
        `Only ${inch(avail)} in front of the ${inch(DD)}-deep desk. You need at least ${inch(K.CHAIR_MIN)} to pull a chair out: ${inch(K.CHAIR_MIN - avail)} short.`,
        K.CHAIR_MIN - avail);
    }

    // B2. L-shaped desks: the return arm, and room to sit in the corner notch
    if (isL) {
      if (deskLen > D + 1e-9) {
        add('return', 'fail', 'Return arm is too long',
          `The L-shaped desk's return runs ${inch(deskLen)} out from the back wall, but your space is only ${inch(D)} deep: ${inch(deskLen - D)} short.`,
          deskLen - D);
      } else {
        add('return', 'ok', 'Return arm fits',
          `The ${inch(deskLen)} return runs along your ${corner} wall, with ${inch(D - deskLen)} of your ${inch(D)} depth beyond it.`);
      }
      const need = chair.w + 2;
      if (notchW < need) {
        add('notch', 'fail', 'No room for a chair in the corner',
          `Only ${inch(notchW)} of open desk edge is left beside the return, but a chair needs about ${inch(need)}: ${inch(need - notchW)} short.`,
          need - notchW);
      } else if (notchW < need + 6) {
        add('notch', 'warn', 'Tight beside the return',
          `${inch(notchW)} of open desk edge beside the return. A chair fits, but it's snug.`);
      } else {
        add('notch', 'ok', 'Room to sit beside the return',
          `${inch(notchW)} of open desk edge beside the return for your chair and legs.`);
      }
    }

    // B3. Doors and windows
    const finalRects = rectsAt(x0), zone = zoneAt(x0);
    const hardHit = [];
    doors.forEach((o) => {
      const hits = finalRects.filter((r) => overlapAmt(r, o));
      const where = `${o.wall} wall door (${inch(o.width)} wide)`;
      if (hits.length) {
        const amt = Math.max.apply(null, hits.map((r) => overlapAmt(r, o)));
        hits.forEach((r) => hardHit.push(r));
        add('door', 'fail', 'Blocks a door',
          `The ${list(Array.from(new Set(hits.map((r) => r.what === 'desk' ? 'desk' : nmOf({ key: r.what })))))} would sit in the swing space of the ${where}, by about ${inch(amt)}.`, amt);
      } else if (overlapAmt(zone, o)) {
        add('door', 'warn', 'Door swings into chair space', `The ${where} swings into the space where you'd pull your chair back.`);
      } else {
        add('door', 'ok', 'Door stays clear', `The ${where} swings clear of the desk and your chair.`);
      }
    });
    if (windows.some((o) => o.wall === 'back' && o.from < deskX + DW && o.from + o.width > deskX)) {
      add('window', 'info', 'Window behind your monitors',
        'A window directly behind the desk can cause glare and backlighting on your screens. Blinds help, or turn the desk so the window is to the side.');
    }

    // C. Across the desktop
    const bits = [];
    if (monitors.length) bits.push(count(monitors.length, 'monitor'));
    if (spk) bits.push(cfg.speakers === 'studio' ? 'studio monitors' : 'speakers');
    if (cfg.extras.lamp) bits.push('lamp');
    if (cfg.extras.headphones) bits.push('headphone stand');
    if (cfg.tower === 'desk') bits.push('PC tower');
    const rowText = `The desktop items (${bits.length ? list(bits) : 'none'})`;
    const spareW = DW - contentW;
    if (contentW > DW - 1) {
      add('row', 'fail', 'Desktop is too narrow',
        `${rowText} need about ${inch(contentW + 1)} of width, but this desk is ${inch(DW)}: ${inch(contentW + 1 - DW)} short.`,
        contentW + 1 - DW);
    } else if (spareW < 2 * K.EDGE) {
      add('row', 'warn', 'Desktop is tight',
        `${rowText} take ${inch(contentW)} of the ${inch(DW)} desktop, leaving only ${inch(spareW)} spare.`);
    } else {
      add('row', 'ok', 'Gear fits across the desktop',
        `${rowText} take ${inch(contentW)} of the ${inch(DW)} desktop (${inch(spareW)} spare).`);
    }

    // D. Front to back
    const widestView = monitors.reduce((m, g) => (g.item.view > (m ? m.item.view : 0) ? g : m), null);
    const padName = lcFirst(pad.name);
    if (slack < 0) {
      add('depth', 'fail', 'Desktop is too shallow',
        `Monitors (${inch(backD)} deep) plus the keyboard and ${padName} area (${inch(frontNeed)}) need about ${inch(needDepth)} of desk depth, but this desk is ${inch(DD)}: ${inch(-slack)} short.`,
        -slack);
    } else if (sideNeed > DD) {
      const nm = deepestSide.kind === 'tower' ? 'PC tower' : deepestSide.kind === 'lamp' ? 'lamp' : 'headphone stand';
      add('depth', 'fail', 'Desktop is too shallow',
        `The ${nm} is ${inch(deepestSide.d)} deep and needs about ${inch(sideNeed)} of desk depth, but this desk is ${inch(DD)}: ${inch(sideNeed - DD)} short.`,
        sideNeed - DD);
    } else if (slack < K.FRONT_COMFY) {
      add('depth', 'warn', 'Keyboard area is cramped',
        `Only ${inch(slack)} of spare depth, so there's little room for your wrists in front of the keyboard.`);
    } else if (widestView && DD < widestView.item.view) {
      add('depth', 'warn', 'Close to your monitor',
        `A ${widestView.item.size} monitor sits most comfortably on a desk at least ${inch(widestView.item.view)} deep. This one is ${inch(DD)}, so you'll sit closer to the screen.`);
    } else {
      add('depth', 'ok', 'Desk is deep enough',
        `${inch(slack)} of spare depth after the monitors and keyboard area.`);
    }

    // E. Keyboard + mouse pad width
    const blockName = blockers.length ? list(Array.from(new Set(blockers.map((g) => g.kind === 'tower' ? 'PC tower' : g.kind === 'lamp' ? 'lamp' : 'headphone stand')))) : '';
    if (frontBlocked) {
      add('front', 'fail', 'Keyboard area is too wide',
        blockers.length
          ? `The keyboard and ${padName} need ${inch(frontW)} of width, but only ${inch(Math.max(0, span))} of desktop is open next to the ${blockName}: ${inch(frontW - span)} short.`
          : `The keyboard and ${padName} need ${inch(frontW)} of width, but this desk is ${inch(DW)}.`,
        frontW - span);
    } else {
      add('front', 'ok', 'Keyboard and mouse fit',
        `${kb.name} and ${padName} take ${inch(frontW)} across the front of the desk.`);
    }

    // F. Floor gear
    if (floorGear.length) {
      const nm = (f) => (f.key === 'tower' ? 'PC tower' : 'drawers');
      const verb = (arr) => (arr.length === 1 && arr[0].key === 'tower' ? 'goes' : 'go');
      const parts = [];
      const snug = under.length > 0 && kneeRoom < K.KNEE_GOOD;
      if (under.length) parts.push(`${ucFirst(list(under.map(nm)))} ${verb(under)} under the desk, leaving ${inch(kneeRoom)} of open knee room${snug ? ` (${inch(K.KNEE_GOOD)} is more comfortable)` : ''}.`);
      if (beside.length) parts.push(`${ucFirst(list(beside.map(nm)))} ${verb(beside)} beside the desk because the ${inch(DW)} desk is too narrow to hold ${beside.length > 1 ? 'them' : 'it'} underneath and still keep ${inch(K.KNEE_MIN)} of knee room.`);
      add('floor', snug ? 'warn' : 'info', snug ? 'Knee room is snug' : beside.length ? 'Some gear moved beside the desk' : 'Floor gear tucks under the desk', parts.join(' '));
    }

    /* ---- 7. Flag the things that are in the wrong place ---- */
    const outside = (s) => s.x < -0.01 || s.x + s.w > W + 0.01 || s.y + s.h > D + 0.01;
    [deskShape].concat(besideShapes).forEach((s) => { if (outside(s)) s.bad = true; });
    hardHit.forEach((r) => {
      if (r.what === 'desk') deskShape.bad = true;
      besideShapes.forEach((s) => { if (r.what !== 'desk' && Math.abs(s.x - r.x) < 0.01) s.bad = true; });
    });
    backShapes.forEach(({ s }) => { if (s.x < deskX - 0.01 || s.x + s.w > deskX + DW + 0.01 || s.y + s.h > DD + 0.01) s.bad = true; });
    if (slack < 0 || frontBlocked) frontShapes.forEach((s) => { s.bad = true; });
    if (frontBlocked) backShapes.forEach(({ s, g }) => { if (blockers.indexOf(g) >= 0) s.bad = true; });
    if (chairShape && clearStatus === 'fail') chairShape.bad = true;

    const shapes = [].concat(layers.clear, layers.mat, layers.floor, layers.desk, layers.top, layers.under, layers.chair);
    const fails = checks.filter((c) => c.status === 'fail').length;
    const warns = checks.filter((c) => c.status === 'warn').length;
    const short = checks.reduce((s, c) => s + c.short, 0);

    /* ---- 8. Legend (what each drawn thing is, with its size) ---- */
    const where = (key) => key === 'tower'
      ? (cfg.tower === 'desk' ? 'on the desk' : underTower ? 'under the desk' : 'beside the desk')
      : (underDrawers ? 'under the desk' : 'beside the desk');
    const size = (i) => `${inch(i.w)} × ${inch(i.d)}`;
    const legend = [{ t: 'desk', name: desk.name, dim: deskSize(desk) }];
    const monCounts = {};
    monitors.forEach((m) => { monCounts[m.item.id] = (monCounts[m.item.id] || 0) + 1; });
    Object.keys(monCounts).forEach((id) => {
      const m = get[id];
      legend.push({ t: 'monitor', name: `${monCounts[id]} × ${m.name}${arms ? ' on arm' + (monCounts[id] > 1 ? 's' : '') : ''}`, dim: `${inch(m.w)} wide` });
    });
    if (spk) legend.push({ t: 'speaker', name: spk.name, dim: spk.spec.replace(/^pair, /, '') });
    legend.push({ t: 'keyboard', name: kb.name, dim: size(kb) });
    legend.push({ t: 'pad', name: pad.name, dim: size(pad) });
    legend.push({ t: 'mouse', name: mouse.name, dim: size(mouse) });
    if (cfg.extras.lamp) legend.push({ t: 'lamp', name: get.lamp.name, dim: size(get.lamp) });
    if (cfg.extras.headphones) legend.push({ t: 'headphones', name: get.headphones.name, dim: size(get.headphones) });
    legend.push({ t: 'tower', name: cfg.pcOwned ? 'Your PC tower' : tower.name, dim: `${size(tower)}, ${where('tower')}`, under: !!underTower });
    if (cfg.drawers) legend.push({ t: 'drawers', name: ped.name, dim: `${size(ped)}, ${where('drawers')}`, under: !!underDrawers });
    if (cfg.extras.chair) legend.push({ t: 'chair', name: chair.name, dim: `~${inch(chair.w)} base` });
    if (cfg.extras.fatigue) legend.push({ t: 'fatigue', name: get.fatigue.name, dim: size(get.fatigue) });
    legend.push({ t: 'clearance', name: 'Chair & walking room', dim: `${inch(K.CHAIR_GOOD)} target` });

    return {
      desk, W, D, deskX, asmW, contentW, kneeRoom, corner,
      obstacles: obst,
      depthNeed: needDepth, sideNeed, viewDepth: widestView ? widestView.item.view : 0,
      shapes, checks, fails, warns, short, legend,
      hasUnder: under.length > 0,
    };
  }

  /* ================================================================
   * Shopping list
   * ================================================================ */
  function specOf(i) {
    if (i.spec) return i.spec;
    if (i.type === 'monitor') return `${inch(i.w)} wide`;
    return `${inch(i.w)} × ${inch(i.d)}`;
  }

  function shopping(cfg, desk) {
    const lines = [];
    const push = (group, item, qty, extra) => lines.push(Object.assign({
      group, id: item.id, name: item.name, spec: specOf(item), qty,
      unit: item.price, total: item.price == null ? 0 : item.price * qty,
    }, extra));

    push('Desk & storage', desk, 1, { spec: `${deskSize(desk)}${desk.shape === 'L' ? `, ${inch(desk.d)}-deep arms` : ''}${desk.custom ? ', cut to your space (price varies by maker)' : ''}` });
    if (cfg.drawers) push('Desk & storage', get.pedestal, 1);

    const counts = {};
    cfg.monitors.forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
    Object.keys(counts).forEach((id) => push('Screens', get[id], counts[id]));
    if (cfg.extras.arms) push('Screens', get.arm, cfg.monitors.length);

    push('Keyboard & mouse', get[cfg.keyboard], 1);
    push('Keyboard & mouse', get[cfg.pad], 1);
    push('Keyboard & mouse', get.mouse, 1);

    if (cfg.extras.chair) push('Comfort & extras', get.chair, 1);
    if (cfg.extras.fatigue) push('Comfort & extras', get.fatigue, 1);
    if (cfg.extras.lamp) push('Comfort & extras', get.lamp, 1);
    if (cfg.speakers === 'speakers') push('Comfort & extras', get.speakers, 1);
    if (cfg.speakers === 'studio') push('Comfort & extras', get.studio, 1);
    if (cfg.extras.headphones) push('Comfort & extras', get.headphones, 1);
    if (cfg.extras.cabletray) push('Comfort & extras', get.cabletray, 1);

    const pcItem = get[cfg.pc] || get['pc-mid'];
    // An owned PC counts toward the budget at what you paid for it (nothing if you leave that blank).
    const paid = cfg.pcOwned ? Math.max(0, Number(cfg.pcPaid) || 0) : 0;
    push('Computer', pcItem, 1, cfg.pcOwned
      ? { owned: true, paid, total: paid, name: 'Your PC tower', spec: `${inch(pcItem.w)} × ${inch(pcItem.d)} footprint` }
      : {});

    const total = lines.reduce((s, l) => s + l.total, 0);
    const budget = cfg.budget == null ? null : cfg.budget;
    return { lines, total, spent: paid, newTotal: total - paid, budget, diff: budget == null ? null : budget - total };
  }

  /* ================================================================
   * Pick the desk
   * ================================================================ */
  function minimumSpace(cfg) {
    const huge = Object.assign({}, cfg, { width: 10000, depth: 10000, obstacles: [] });
    const desks = desksFor(cfg);
    for (let i = 0; i < desks.length; i++) {
      const p = buildPlan(desks[i], huge);
      if (p.fails === 0) {
        return { desk: desks[i], width: p.asmW, depthMin: desks[i].d + K.CHAIR_MIN, depthGood: desks[i].d + K.CHAIR_GOOD };
      }
    }
    return null;
  }

  /* ================================================================
   * Made-to-measure desk: as wide as your space allows (after any floor gear that
   * has to sit beside it), and as deep as your gear needs while leaving chair room.
   * ================================================================ */
  function customDesk(cfg, w, d) {
    const t = cfg.standing ? CAT.custom.standing : CAT.custom.fixed;
    return {
      id: 'custom', type: 'desk', custom: true, standing: !!cfg.standing,
      name: cfg.standing ? 'Made-to-measure standing desk' : 'Made-to-measure desk',
      w, d, price: Math.round((t.base + t.perSqIn * w * d) / 5) * 5,
    };
  }

  function madeToMeasure(cfg) {
    const C = CAT.custom;

    // How deep does this gear want a desk to be? (probe in an imaginary huge room)
    const huge = Object.assign({}, cfg, { width: 10000, depth: 10000, obstacles: [] });
    const probe = buildPlan(customDesk(cfg, C.maxW, C.maxD), huge);
    const target = clamp(Math.ceil(Math.max(C.minD, probe.depthNeed + K.FRONT_COMFY, probe.viewDepth, probe.sideNeed + 1)), C.minD, C.maxD);

    // Ideal depth first, then shallower ones that keep chair room if the space is short on depth.
    const depths = Array.from(new Set([target, Math.floor(cfg.depth - K.CHAIR_GOOD), Math.floor(cfg.depth - K.CHAIR_MIN)]))
      .filter((d) => d >= 20 && d <= target)
      .sort((a, b) => b - a);

    const wTop = Math.min(C.maxW, Math.floor(cfg.width));
    const fitsBetter = (a, b) => {
      if (!b) return true;
      const fa = a.fails === 0, fb = b.fails === 0;
      if (fa !== fb) return fa;
      return fa ? a.warns < b.warns : a.short < b.short;
    };

    let best = null;
    depths.forEach((d) => {
      let found = null, closest = null;
      for (let w = wTop; w >= C.minW; w--) {            // widest desk that works wins
        const p = buildPlan(customDesk(cfg, w, d), cfg);
        if (p.fails === 0) { found = p; break; }
        if (!closest || p.short < closest.short) closest = p;
      }
      const cand = found || closest;
      if (cand && fitsBetter(cand, best)) best = cand;
    });
    return best;
  }

  function recommend(raw, deskId) {
    const cfg = normalize(raw);
    const plans = desksFor(cfg).map((d) => buildPlan(d, cfg));
    const mtm = madeToMeasure(cfg);
    // Skip it when a standard desk is already exactly that size.
    if (mtm && !plans.some((p) => p.desk.w === mtm.desk.w && p.desk.d === mtm.desk.d)) plans.push(mtm);
    const price = (p) => p.desk.price;
    // When nothing fits, a desk that doesn't fit the ROOM is a worse miss than one that only fails
    // on gear (you can drop a lamp, you can't shrink a wall), so room problems count first.
    const ROOM = ['space', 'clearance', 'return', 'notch', 'door'];
    const roomFails = (p) => p.checks.filter((c) => c.status === 'fail' && ROOM.indexOf(c.id) >= 0).length;
    const levelOf = (p) => (p.fails ? 'fail' : p.warns ? 'warn' : 'ok');

    // Best first: desks that fit (fewest tight spots, then cheapest), then the closest misses.
    const ranked = plans.slice().sort((a, b) => {
      const fa = a.fails === 0, fb = b.fails === 0;
      if (fa !== fb) return fa ? -1 : 1;
      if (fa) return a.warns - b.warns || price(a) - price(b);
      return roomFails(a) - roomFails(b) || a.short - b.short || price(a) - price(b);
    });
    const best = ranked[0];

    const options = ranked.map((p) => {
      const s = shopping(cfg, p.desk);
      const flag = p.checks.find((c) => c.status === 'fail') || p.checks.find((c) => c.status === 'warn');
      return {
        // Only a desk that actually fits gets "best match"; otherwise the top pick is just the closest.
        desk: p.desk, level: levelOf(p), best: p === best && !p.fails, closest: p === best && !!p.fails,
        note: flag ? flag.title : p.desk.custom ? 'Cut to fit your space' : 'Fits comfortably',
        custom: !!p.desk.custom,
        total: s.total, diff: s.diff,
      };
    });

    const plan = ranked.find((p) => p.desk.id === deskId) || best;
    const level = levelOf(plan);

    const shop = shopping(cfg, plan.desk);
    const incl = shop.spent > 0 ? ' (including what you paid for your PC)' : '';
    if (shop.budget == null) {
      plan.checks.push({ id: 'budget', status: 'info', title: 'No budget set',
        detail: `Estimated total is ${money(shop.total)}${incl}. Add a budget to see how this compares.`, short: 0 });
    } else if (shop.diff >= 0) {
      plan.checks.push({ id: 'budget', status: 'ok', title: 'Within budget',
        detail: `Estimated total ${money(shop.total)}${incl} is ${money(shop.diff)} under your ${money(shop.budget)} budget.`, short: 0 });
    } else {
      plan.checks.push({ id: 'budget', status: 'fail', title: 'Over budget',
        detail: `Estimated total ${money(shop.total)}${incl} is ${money(-shop.diff)} over your ${money(shop.budget)} budget.`, short: 0 });
    }

    const firstFail = plan.checks.find((c) => c.status === 'fail' && c.id !== 'budget');
    plan.summary = `Top-down plan to scale: a ${inch(plan.desk.w)} by ${inch(plan.desk.d)} desk against the back wall of a ${inch(cfg.width)} by ${inch(cfg.depth)} space. ` +
      (level === 'fail' ? 'It does not fit.' : level === 'warn' ? 'It fits, with some tight spots.' : 'Everything fits.');

    return {
      cfg, desk: plan.desk, plan, level, shop, options,
      isBest: plan === best,
      problem: firstFail || null,
      minSpace: level === 'fail' ? minimumSpace(cfg) : null,
    };
  }

  root.DeskPlanner = { K, recommend, buildPlan, normalize, shopping, deskSize, inch, num, money };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.DeskPlanner;
})(typeof window !== 'undefined' ? window : globalThis);
