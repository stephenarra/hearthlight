// Injected into the live game by scripts/clarity-playtest.mjs.
// Reports only what a sighted player can see: visible text, rough icon shapes,
// and a plain visual description of the map. Screen-reader text, aria labels,
// closed popovers and collapsed sections are left out.
(() => {
  const engine = () => window.__CLARITY_ENGINE__;
  let targets = [];

  const ICONS = [
    ['M11.7 9c', '(red berry icon)'],
    ['M3.5 9.5 Q2', '(bell icon)'],
    ['M2 7 Q12', '(string of lights icon)'],
    ['m2 2 5 5', '(down arrow)'],
    ['M4.8 12 A7.2', '(circular arrow icon)'],
    ['M4.5 9.2', '(speaker icon)'],
    ['M7.5 5.2', '(play triangle icon)'],
    ['M7 3 2 8', '(back arrow icon)'],
  ];
  const ANIMALS = {
    weasel: 'small brown animal',
    stoat: 'grey masked animal',
    crow: 'black bird',
    stoat_boss: 'large animal',
    briarback_boss: 'large pale deer',
    crow_boss: 'large black bird',
    gale_boss: 'large winged creature',
    brute_boss: 'large hulking creature',
  };
  const LANDMARKS = {
    old_watermill: 'old mill with a wheel',
    hollow_oak: 'big old tree',
    blackberry_bush: 'bush with berries',
    sunken_bell: 'old bell',
    old_bee_house: 'small wooden house',
  };

  const visible = (el) => {
    if (el.classList?.contains('sr-only')) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  const isControl = (el) => el.matches('button, summary');

  function iconText(el, enemyKind) {
    if (el.matches('.hud-enemy-glyph')) return `(picture of a ${ANIMALS[enemyKind] ?? 'creature'})`;
    if (el.matches('.ui-card-art-window, .rule-seal, .hud-rule-icon-badge, .hud-arc-menu-badge')) return '(picture)';
    if (el.parentElement?.title?.startsWith('Fire health') && el.tagName.toLowerCase() === 'svg') return '(flame icon)';
    if (el.tagName.toLowerCase() === 'svg') {
      const d = el.querySelector('path')?.getAttribute('d') ?? '';
      const hit = ICONS.find(([p]) => d.startsWith(p));
      return hit ? hit[1] : '(icon)';
    }
    return null;
  }

  function enemyKindFor(glyph) {
    const sim = engine().sim;
    const kinds = Object.keys(ANIMALS).filter((k) => sim.wavePlan.groups.some((g) => g.enemyCounts[k] > 0));
    const scope = glyph.closest('.hud-enemies, #tonight');
    return scope ? kinds[[...scope.querySelectorAll('.hud-enemy-glyph')].indexOf(glyph)] : undefined;
  }

  function children(el) {
    if (el.tagName === 'DETAILS' && !el.open) return [...el.children].filter((c) => c.tagName === 'SUMMARY');
    return [...el.childNodes];
  }

  function text(node) {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || !visible(node)) return '';
    const icon = iconText(node, node.matches('.hud-enemy-glyph') ? enemyKindFor(node) : undefined);
    if (icon) return ` ${icon} `;
    if (node.tagName === 'INPUT') return node.type === 'range' ? ' (slider) ' : ' (text box) ';
    const inner = children(node).map(text).join('');
    if (node.closest('.hud-stats-strip')) return node.matches('.income, .stat-label') ? ` ${inner} ` : inner;
    return inner + ' ';
  }

  const BLOCKS = 'header, section, nav, footer, p, h1, h2, h3, li, ol, dl, dt, dd, details, summary, button, div, label, table, tr';

  function addTarget(el, kind, label) {
    const r = el.getBoundingClientRect();
    const titled = el.closest('[title]') ?? el.querySelector('[title]');
    const t = {
      id: targets.length + 1, kind, label,
      x: r.left + r.width / 2, y: r.top + r.height / 2,
      title: titled?.getAttribute('title') ?? '',
      disabled: !!el.disabled,
      selected: el.getAttribute('aria-pressed') === 'true',
      dim: el.classList.contains('is-unavailable'),
      primary: el.classList.contains('storybook-btn--bell'),
      offscreen: r.top > innerHeight || r.bottom < 0 || r.left > innerWidth || r.right < 0,
    };
    targets.push({ ...t, el });
    return t;
  }

  function walk(el, lines) {
    let buf = '';
    const flush = () => { const s = clean(buf); if (s) lines.push(s); buf = ''; };
    for (const node of children(el)) {
      if (node.nodeType === 3) { buf += node.textContent; continue; }
      if (node.nodeType !== 1 || !visible(node)) continue;
      if (isControl(node)) {
        flush();
        const t = addTarget(node, 'control', clean(text(node)) || '(unlabeled button)');
        const flags = [t.primary && 'stands out', t.selected && 'looks selected', t.disabled && 'greyed out',
          t.dim && 'looks faded', node.tagName === 'SUMMARY' && 'expandable'].filter(Boolean);
        lines.push(`[${t.id}] ${t.label}${flags.length ? ` {${flags.join(', ')}}` : ''}`);
      } else if (node.hasAttribute('title') && !node.querySelector('button')) {
        flush();
        const t = addTarget(node, 'info', clean(text(node)));
        lines.push(`[${t.id}] ${t.label} {not a button}`);
      } else if (node.matches(BLOCKS) || node.querySelector('button, summary, [title]')) {
        flush();
        walk(node, lines);
      } else buf += text(node);
    }
    flush();
  }

  // ---- map ----
  function project(x, y, z) {
    const e = engine();
    const v = e.camera.position.clone().set(x, y, z).project(e.camera);
    const r = e.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }
  const onCanvas = (p) => document.elementFromPoint(p.x, p.y) === engine().renderer.domElement;

  function tilePoint(gx, gy) {
    const e = engine();
    const half = (e.sim.grid.length - 1) / 2;
    const h = e.getElevationAtContinuous(gx, gy);
    for (const [ox, oz] of [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25], [0.3, 0.3], [-0.3, -0.3]]) {
      const p = project(gx - half + ox, h, gy - half + oz);
      if (!onCanvas(p)) continue;
      const hit = e.raycastGridTile({ clientX: p.x, clientY: p.y });
      if (hit && hit.x === gx && hit.y === gy) return p;
    }
    return null;
  }

  function rng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }
  function sample(list, n, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, n);
  }

  function describeMap(seed) {
    const e = engine();
    const sim = e.sim;
    const n = sim.grid.length;
    const key = (p) => `${p.x},${p.y}`;
    const rand = rng(seed);
    const marking = e.validTilesCacheKey !== '';
    const marked = new Set(marking ? e.cachedValidTiles.map(key) : []);
    const checked = new Set(marking ? e.cachedLinkTiles.map(key) : []);
    const tips = new Map(sim.pathheads.map((h) => [key(h.tiles[0]), h]));
    const fire = sim.firePos;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const near = (p, r, test) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const t = sim.grid[p.y + dy]?.[p.x + dx];
        if ((dx || dy) && t && test(t)) return true;
      }
      return false;
    };
    const isTrail = (t) => t.tileId === 'path' || t.tileId === 'bridge';

    const objects = [], open = [], trails = [];
    for (const t of sim.grid.flat()) {
      const p = t.gridPos;
      const pt = tilePoint(p.x, p.y);
      if (!pt) continue;
      const item = { t, p, pt };
      if (t.landmarkId || tips.has(key(p)) || (t.tileId !== 'meadow' && !isTrail(t))) objects.push(item);
      else if (isTrail(t)) trails.push(item);
      else open.push(item);
    }

    const where = (pt) => {
      const col = pt.x < innerWidth * 0.4 ? 'left' : pt.x > innerWidth * 0.6 ? 'right' : 'middle';
      const row = pt.y < innerHeight * 0.33 ? 'upper' : pt.y > innerHeight * 0.58 ? 'lower' : 'center';
      return row === 'center' && col === 'middle' ? 'center' : `${row} ${col}`;
    };
    const look = ({ t, p }) => {
      const k = key(p);
      let s;
      const tip = tips.get(k);
      if (t.landmarkId) s = LANDMARKS[t.landmarkId] ?? 'old structure';
      else if (tip) s = 'wooden archway at the outer end of a trail' +
        ` with a sign reading "Path ${sim.pathheads.indexOf(tip) + 1}${!tip.active && sim.day < tip.activatesOnDay ? ` · opens Day ${tip.activatesOnDay}` : ''}"`;
      else s = {
        fire: 'campfire in a ring of stones',
        path: 'stretch of dirt trail',
        bridge: 'wooden bridge over water',
        lantern: t.isPutOut ? 'dark, broken lamp post' : 'glowing lamp on a post',
        acorn_tower: 'wooden lookout tower',
        beehive: 'straw beehive',
        berry_patch: 'garden bed with red berries',
      }[t.tileId] ?? (t.isCliff ? 'rocky cliff edge' : t.terrain === 'creek' ? 'water in the creek'
        : t.elevation >= 0.26 ? 'open ground on a raised hill' : 'open ground');
      const bits = [s, t.isConnectedToFire ? 'colored area' : 'sketched area', where(tilePoint(p.x, p.y))];
      if (t.tileId !== 'fire') {
        const d = dist(p, fire);
        bits.push(d < 2.5 ? 'close to the campfire' : d < 5 ? 'a few steps from the campfire' : 'far from the campfire');
        if (!isTrail(t) && near(p, 1, isTrail)) bits.push('beside a dirt trail');
        if (t.terrain !== 'creek' && !isTrail(t) && near(p, 1, (o) => o.terrain === 'creek')) bits.push('beside water');
        if (!tip && [...tips.values()].some((h) => dist(h.tiles[0], p) <= 1.01)) bits.push('next to an archway');
      }
      if (marked.has(k)) {
        bits.push(t.terrain === 'creek' ? 'faint blue mark on it' : checked.has(k) ? 'faint green mark with a check on it' : 'faint mark on it');
      }
      return bits.join(', ');
    };

    const isMarked = (i) => marked.has(key(i.p));
    const pick = (list, m, u) => [...sample(list.filter(isMarked), m, rand), ...sample(list.filter((i) => !isMarked(i)), u, rand)];
    const chosen = [...objects, ...pick(open, 5, 5), ...pick(trails, 3, 2)];
    chosen.sort((a, b) => a.pt.y - b.pt.y || a.pt.x - b.pt.x);
    const lines = [
      `A woodland seen from above at an angle. Ground around a campfire is painted in color and the rest is a pale pencil sketch. Dirt trails run between wooden archways and the campfire. A badger, a hare, an otter and a squirrel wander the clearing.`,
    ];
    if (marked.size) lines.push(`Faint marks appear on ${marked.size} spot${marked.size === 1 ? '' : 's'} on the ground.`);
    if (e.networkVisible) lines.push('Lines connecting the lamp posts and the campfire are shown.');
    lines.push('Some spots you could point at:');
    for (const fig of e.effects.getWavePreviewFigures?.() ?? []) {
      const half = (n - 1) / 2;
      const gx = Math.round(fig.x + half), gy = Math.round(fig.z + half);
      const pt = project(fig.x, e.getElevationAtContinuous(gx, gy) + 0.4, fig.z);
      if (!onCanvas(pt)) continue;
      const id = targets.length + 1;
      const label = `${ANIMALS[fig.kind] ?? 'creature'} figure${fig.count ? ` labeled ×${fig.count}` : ''} near an archway, ${where(pt)}`;
      targets.push({ id, kind: 'figure', label, x: pt.x, y: pt.y, title: '' });
      lines.push(`[${id}] ${label}`);
    }
    for (const i of chosen) {
      const id = targets.length + 1;
      const label = look(i);
      targets.push({ id, kind: 'tile', label, x: i.pt.x, y: i.pt.y, tile: { x: i.p.x, y: i.p.y }, title: '', marked: isMarked(i) });
      lines.push(`[${id}] ${label}`);
    }
    return lines;
  }

  window.__CLARITY__ = {
    observe(seed) {
      targets = [];
      const dialogs = [...document.querySelectorAll('dialog[open]')];
      const pop = document.querySelector(':popover-open');
      const root = dialogs.at(-1) ?? pop ?? document.querySelector('.hud-hud-layer');
      const lines = [];
      walk(root, lines);
      const sim = engine().sim;
      let map = [];
      if (!dialogs.length && !pop && sim.phase === 'DAY_PHASE') map = describeMap(seed);
      return {
        modal: dialogs.length ? 'A window covers the screen.' : pop ? 'A small panel popped open.' : '',
        popover: !!pop,
        lines, map,
        targets: targets.map(({ el, ...t }) => t),
      };
    },
    locate(id) {
      const t = targets.find((t) => t.id === id);
      if (!t?.el) return t ?? null;
      t.el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = t.el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    note() {
      const el = document.querySelector('.map-note');
      return el && visible(el) ? clean(text(el)) : '';
    },
    closePopover() { document.querySelector(':popover-open')?.hidePopover(); },
    state() {
      const s = engine().sim.getRunSnapshot();
      return {
        phase: s.phase, day: s.day, hp: s.fireHp, maxHp: s.fireMaxHp, berries: s.berries,
        plays: s.playsLeft, playsMax: s.playsMax, hand: s.handCards.map((c) => c.name),
        path: s.pathCard?.name ?? null, active: s.activeCard?.name ?? null, activeKind: s.activeCard?.kind ?? null,
        rule: s.runRule, choosingRule: s.runRuleChoices.length > 0, saved: s.pocketCard?.name ?? null,
        armed: s.armedLanterns.length, pathLen: s.totalPathLength,
        loops: s.loopCount, mode: !!s.armingLantern,
        redraw: s.redrawingPath, selPath: s.selectedPathIndex, seed: s.seed,
        buildings: engine().sim.grid.flat().filter((t) => ['lantern', 'acorn_tower', 'beehive', 'berry_patch'].includes(t.tileId)).length,
        result: s.resultSummary, defense: s.defenseSummary,
        log: JSON.parse(localStorage.getItem('game.run') ?? 'null')?.entries.length ?? 0,
      };
    },
    stopped() { const st = engine().sim.stats; return st.raidersStopped + st.crowsStopped; },
    finishNight() {
      const e = engine();
      let guard = 0;
      while (e.sim.phase === 'NIGHT_PHASE' && guard++ < 6000) e.sim.step(0.05);
      e.sim.drainEvents();
      e.forceSnapshot();
      const seen = { towers: 'wooden towers shooting', hives: 'bees stinging', rule: 'effects from the rule you chose',
        traps: 'obstacles on the trail', other: 'other things on the map' };
      return Object.entries(e.sim.damageBySourceTonight ?? {}).filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1]).map(([k]) => seen[k] ?? seen.other);
    },
  };
})();
