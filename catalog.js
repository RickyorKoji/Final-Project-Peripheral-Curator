/*
 * Built-in catalog: 41 generic items with typical dimensions (inches) and rough
 * US prices (USD), plus a pricing formula for a made-to-measure desk. Everything here is an ESTIMATE for planning only. Real
 * products vary, so check the actual specs and price before you buy.
 *
 * w = width (left-right), d = depth (front-back), as seen from above.
 */
(function (root) {
  'use strict';

  const items = [
    /* ---------- Desks ---------- */
    { id: 'desk-40', type: 'desk', name: 'Compact desk', w: 40, d: 24, price: 89 },
    { id: 'desk-48', type: 'desk', name: 'Basic desk', w: 48, d: 24, price: 119 },
    { id: 'desk-40d', type: 'desk', name: 'Compact deep desk', w: 40, d: 30, price: 129 },
    { id: 'desk-55', type: 'desk', name: 'Home-office desk', w: 55, d: 28, price: 159 },
    { id: 'desk-60', type: 'desk', name: 'Work desk', w: 60, d: 30, price: 209 },
    { id: 'desk-72', type: 'desk', name: 'Large desk', w: 72, d: 30, price: 269 },
    { id: 'sit-40', type: 'desk', standing: true, name: 'Compact electric standing desk', w: 40, d: 24, price: 249 },
    // L-shaped corner desks: w = run along the back wall, len = how far the return runs out
    // from the back wall, d = depth of both arms.
    { id: 'L-55', type: 'desk', shape: 'L', name: 'L-shaped corner desk', w: 55, d: 24, len: 47, price: 179 },
    { id: 'L-60', type: 'desk', shape: 'L', name: 'L-shaped corner desk', w: 60, d: 24, len: 48, price: 219 },
    { id: 'L-66', type: 'desk', shape: 'L', name: 'L-shaped corner desk', w: 66, d: 24, len: 60, price: 279 },
    { id: 'sitL-60', type: 'desk', shape: 'L', standing: true, name: 'L-shaped electric standing desk', w: 60, d: 24, len: 48, price: 599 },
    { id: 'sit-48', type: 'desk', standing: true, name: 'Electric standing desk', w: 48, d: 24, price: 299 },
    { id: 'sit-55', type: 'desk', standing: true, name: 'Electric standing desk', w: 55, d: 28, price: 349 },
    { id: 'sit-60', type: 'desk', standing: true, name: 'Electric standing desk', w: 60, d: 30, price: 399 },
    { id: 'sit-72', type: 'desk', standing: true, name: 'Electric standing desk', w: 72, d: 30, price: 479 },

    /* ---------- Monitors (w = screen width, d = stand footprint depth; view = comfy desk depth) ---------- */
    { id: 'mon-24', type: 'monitor', name: '24″ monitor', size: '24″', w: 21.5, d: 7.5, price: 129, view: 22 },
    { id: 'mon-27', type: 'monitor', name: '27″ monitor', size: '27″', w: 24, d: 8.5, price: 219, view: 24 },
    { id: 'mon-32', type: 'monitor', name: '32″ monitor', size: '32″', w: 28.5, d: 9.5, price: 329, view: 28 },
    { id: 'mon-34', type: 'monitor', name: '34″ ultrawide monitor', size: '34″ UW', w: 32, d: 9.5, price: 389, view: 28 },
    { id: 'mon-49', type: 'monitor', name: '49″ super-ultrawide monitor', size: '49″ SUW', w: 47.5, d: 11, price: 799, view: 30 },

    /* ---------- Keyboards ---------- */
    { id: 'kb-60', type: 'keyboard', name: '60% keyboard', short: '60%', w: 11.5, d: 4.2, price: 59 },
    { id: 'kb-75', type: 'keyboard', name: '75% keyboard', short: '75%', w: 13, d: 5.2, price: 79 },
    { id: 'kb-tkl', type: 'keyboard', name: 'Tenkeyless (TKL) keyboard', short: 'TKL', w: 14.2, d: 5.4, price: 69 },
    { id: 'kb-full', type: 'keyboard', name: 'Full-size keyboard', short: 'Full', w: 17.3, d: 5.4, price: 69 },

    /* ---------- Mouse pads ---------- */
    { id: 'pad-s', type: 'pad', name: 'Standard mouse pad', short: 'Pad', w: 9.5, d: 8, price: 9 },
    { id: 'pad-l', type: 'pad', name: 'Large mouse pad', short: 'Pad', w: 13, d: 11, price: 15 },
    { id: 'pad-mat', type: 'pad', name: 'Desk mat', short: 'Desk mat', w: 32, d: 14, price: 29, mat: true },
    { id: 'pad-xl', type: 'pad', name: 'XL desk mat', short: 'XL mat', w: 36, d: 16, price: 39, mat: true },

    /* ---------- Everything else ---------- */
    { id: 'mouse', type: 'mouse', name: 'Wireless mouse', w: 2.6, d: 4.6, price: 39 },
    { id: 'pedestal', type: 'storage', name: 'Rolling 3-drawer pedestal', w: 15.5, d: 20, price: 89 },
    { id: 'pc-small', type: 'pc', name: 'Small-form-factor PC (entry-level)', short: 'Small', w: 7.5, d: 14.5, price: 649, spec: '7.5″ × 14.5″, compact mini-ITX tower' },
    { id: 'pc-mid', type: 'pc', name: 'Mid-tower PC (mid-range)', short: 'Mid-tower', w: 8.5, d: 18, price: 899, spec: '8.5″ × 18″, typical ATX mid-tower' },
    { id: 'pc-full', type: 'pc', name: 'Full-tower PC (high-end)', short: 'Full tower', w: 9.5, d: 21, price: 1799, spec: '9.5″ × 21″, large ATX full tower' },
    { id: 'chair', type: 'chair', name: 'Ergonomic office chair', w: 26, d: 26, price: 189, spec: 'about 26″ across the base' },
    { id: 'arm', type: 'accessory', name: 'Monitor arm', w: 3, d: 3, price: 45, spec: 'clamp-on, one per monitor' },
    { id: 'lamp', type: 'accessory', name: 'LED desk lamp', w: 6, d: 6, price: 35 },
    { id: 'speakers', type: 'accessory', name: 'Desktop speakers (pair)', w: 4.5, d: 5.5, price: 59, spec: 'pair, 4.5″ × 5.5″ each' },
    { id: 'studio', type: 'accessory', name: 'Studio monitors (pair)', w: 7.5, d: 10, price: 219, spec: 'pair, 5″ woofer, 7.5″ × 10″ each' },
    { id: 'headphones', type: 'accessory', name: 'Headphone stand', w: 4.5, d: 4.5, price: 19 },
    { id: 'cabletray', type: 'accessory', name: 'Under-desk cable tray', w: 24, d: 4, price: 22, spec: 'mounts under the desk, 24″ long' },
    { id: 'fatigue', type: 'mat', name: 'Anti-fatigue mat', w: 36, d: 24, price: 45 },
  ];

  const byId = {};
  items.forEach(function (i) { byId[i.id] = i; });

  // Made-to-measure desk: cut to the user's space. Price is a rough estimate from the
  // top's area (custom work usually costs more per square inch than a standard size).
  const custom = {
    minW: 24, maxW: 96, minD: 24, maxD: 40,
    fixed: { base: 80, perSqIn: 0.12 },
    standing: { base: 230, perSqIn: 0.14 },
  };

  root.DESK_CATALOG = {
    custom: custom,
    items: items,
    byId: byId,
    ofType: function (t) { return items.filter(function (i) { return i.type === t; }); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
