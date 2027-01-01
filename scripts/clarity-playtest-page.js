// Injected into the live game by scripts/clarity-playtest.mjs.
// Reports only what a sighted player can see: visible text, rough icon shapes,
// and a plain visual description of the map. Screen-reader text, aria labels,
// closed popovers and collapsed sections are left out.
(() => {
  const engine = () => window.__CLARITY_ENGINE__;
  let targets = [];

  const ICONS = [
    ['M3.5 9.5 Q2', '(bell icon)'],
    ['m2 2 5 5', '(down arrow)'],
    ['M4.5 9.2', '(speaker icon)'],
    ['M7.5 5.2', '(play triangle icon)'],
    ['M7 3 2 8', '(back arrow icon)'],
  ];
  const ANIMALS = {
    weasel: 'small brown animal',
    raccoon: 'grey masked animal',
    boar: 'wild pig',
    mole: 'mole',
    pale_stag: 'large pale deer',
    root_brute: 'large hulking creature',
  };

  const visible = (el) => {
    if (el.classList?.contains('sr-only')) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  const clean = (s) => s.replace(/\s+/g, ' ').trim();
  const isControl = (el) => el.matches('button, summary');

  // The forecast lists its animal pictures in the same order as the forecast itself.
  function enemyKind(glyph) {
    const scope = glyph.closest('.raider-row, #tonight');
    return scope ? engine().sim.hitPlan.falls[[...scope.querySelectorAll('.hud-enemy-glyph')].indexOf(glyph)]?.kind : undefined;
  }

  function iconText(el) {
    if (el.matches('.hud-enemy-glyph')) return `(picture of a ${ANIMALS[enemyKind(el)] ?? 'creature'})`;
    if (el.matches('.ui-card-art-window')) return '(picture)';
    if (el.matches('.painted-spot')) return '(flame icon)';
    if (el.tagName.toLowerCase() === 'svg') {
      const d = el.querySelector('path')?.getAttribute('d') ?? '';
      const hit = ICONS.find(([p]) => d.startsWith(p));
      return hit ? hit[1] : '(icon)';
    }
    return null;
  }

  function children(el) {
    if (el.tagName === 'DETAILS' && !el.open) return [...el.children].filter((c) => c.tagName === 'SUMMARY');
    return [...el.childNodes];
  }

  function text(node) {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1 || !visible(node)) return '';
    const icon = iconText(node);
    if (icon) return ` ${icon} `;
    if (node.tagName === 'INPUT') return node.type === 'range' ? ' (slider) ' : ' (text box) ';
    const inner = children(node).map(text).join('');
    if (node.closest('.hud-stats-strip')) return node.matches('.stat-label') ? ` ${inner} ` : inner;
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
    const key = (p) => `${p.x},${p.y}`;
    const rand = rng(seed);
    const marked = new Set(e.validTilesCacheKey !== '' ? e.cachedValidTiles.map(key) : []);
    const path = sim.pathheads[0].tiles;
    const end = key(path[0]);
    const fire = sim.firePos;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const isTrail = (t) => t.tileId === 'path' || t.tileId === 'bridge';
    const beside = (p, test) => sim.grid.flat().some((t) => key(t.gridPos) !== key(p) && dist(t.gridPos, p) < 1.5 && test(t));

    const objects = [], open = [], trails = [];
    for (const t of sim.grid.flat()) {
      const p = t.gridPos;
      const pt = tilePoint(p.x, p.y);
      if (!pt) continue;
      const item = { t, p, pt };
      if (key(p) === end || t.relic || (t.tileId !== 'meadow' && !isTrail(t))) objects.push(item);
      else if (isTrail(t)) trails.push(item);
      else open.push(item);
    }

    const where = (pt) => {
      const col = pt.x < innerWidth * 0.4 ? 'left' : pt.x > innerWidth * 0.6 ? 'right' : 'middle';
      const row = pt.y < innerHeight * 0.33 ? 'upper' : pt.y > innerHeight * 0.58 ? 'lower' : 'center';
      return row === 'center' && col === 'middle' ? 'center' : `${row} ${col}`;
    };
    const look = ({ t, p, pt }) => {
      const k = key(p);
      let s = {
        fire: 'campfire of logs in a ring of stones',
        path: 'stretch of dirt path',
        bridge: 'wooden bridge over water',
        lantern: 'glowing lamp on a post',
        acorn_tower: 'wooden lookout tower',
        beehive: 'straw beehive',
      }[t.tileId] ?? (t.terrain === 'creek' ? 'water in the creek' : 'open ground');
      if (t.relic) s = sim.relicAwake ? 'old piece of tree' : `old piece of tree with a sign "${t.relic === 'ember' ? 'Ember Heart' : 'Glowroot'}"`;
      const ground = sim.groundAt(p);
      if (ground === 'high') s += ' on a raised rocky ledge';
      if (ground === 'bramble' || t.isBramble) s += ' covered in thorny bushes';
      if (k === end) s += ', the far end of the path, where it starts';
      if (k === end && sim.canLiftPath(p)) s += ', with a small ink ring on it';
      const bits = [s, sim.isLitForPlanning(p) ? 'colored area' : 'sketched area', where(pt)];
      if (t.tileId !== 'fire') {
        const d = dist(p, fire);
        bits.push(d < 2.5 ? 'close to the campfire' : d < 5 ? 'a few steps from the campfire' : 'far from the campfire');
        if (!isTrail(t) && beside(p, isTrail)) bits.push('beside the path');
      }
      if (marked.has(k)) bits.push('green mark on it');
      return bits.join(', ');
    };

    const isMarked = (i) => marked.has(key(i.p));
    const pick = (list, m, u) => [...sample(list.filter(isMarked), m, rand), ...sample(list.filter((i) => !isMarked(i)), u, rand)];
    const chosen = [...objects, ...pick(open, 8, 5), ...pick(trails, 3, 2)];
    chosen.sort((a, b) => a.pt.y - b.pt.y || a.pt.x - b.pt.x);
    const lines = [
      'A woodland seen from above at an angle. Ground around the campfire is painted in color and the rest is a pale pencil sketch. ' +
      'One dirt path leads in to the campfire. A badger, a hare, an otter and a squirrel wander the clearing.',
    ];
    // Signs drawn on the map itself.
    const relics = sim.grid.flat().filter((t) => t.relic);
    if (!sim.relicAwake) for (const t of relics) lines.push(`An old piece of tree stands in the sketched part, with a sign "${t.relic === 'ember' ? 'Ember Heart: Lit path burns raiders' : 'Glowroot: Short path hits harder'}".`);
    else lines.push('One old piece of tree is in color and glowing.');
    if (sim.day === 1) lines.push('A sign at the far end of the path says "Raiders come in here".');
    else if (sim.wavePlan.bossKind) lines.push('A sign at the far end of the path says "Boss comes in here".');
    const goOut = sim.getSnuffedLanterns();
    if (goOut.length) lines.push(`${goOut.length} of the lamp posts ${goOut.length === 1 ? 'has a red sign' : 'have red signs'} saying "${sim.day === 5 ? 'Goes out tonight' : 'Goes out Night 5'}".`);
    const brute = sim.getBruteOutlook();
    if (brute) {
      lines.push(`A red sign at the far end of the path says "${brute.text}".`);
      if (brute.line.length) lines.push('Big dark red footprints run in a straight line from there to the campfire.');
      if (brute.flat.length) lines.push(`Red signs saying "Flattened" on ${brute.flat.length} of the things standing on that line.`);
    }
    if (sim.getMoleSurfaceTiles().length) lines.push('Small mounds of dirt sit along part of the path, and a sign there says "Moles come up here".');
    if ((sim.hitView ?? 'none') !== 'none') lines.push('Small ink marks now sit along the path, showing where raiders get hit. Some are smaller and paler.');
    if (marked.size) lines.push(`Green marks appear on ${marked.size} spot${marked.size === 1 ? '' : 's'} on the ground.`);
    lines.push('Some spots you could point at:');
    for (const i of chosen) {
      const id = targets.length + 1;
      const label = look(i);
      targets.push({ id, kind: 'tile', label, p: i.p, x: i.pt.x, y: i.pt.y, title: '', marked: isMarked(i) });
      lines.push(`[${id}] ${label}`);
    }
    return lines;
  }

  // The board when looking back at a night, in words
  function describeLastNight() {
    const e = engine(), back = e.lookingBackAt && e.sim.lookBack(e.lookingBackAt);
    if (!back) return [];
    const look = { acorn: 'acorn', hive: 'bee', bramble: 'thorny twig' };
    const len = e.sim.pathheads[0].tiles.length;
    const lines = ['The woodland by daylight, as it was last night. Notes are drawn on it:'];
    for (const { pos, hits } of back.hits) for (const h of hits) {
      if (!look[h.kind]) continue;
      const along = h.step / len;
      lines.push(`- a small ${h.half ? 'pale ' : ''}${look[h.kind]} with the number ${h.damage}, on the path ${along < 0.34 ? 'near where raiders come in' : along < 0.67 ? 'about halfway' : 'close to the campfire'}`);
    }
    lines.push(back.stopped ? '- a paper tag on the path: "Stopped here"' : `- a red tag at the campfire: "${document.querySelector('.inspect-row [aria-pressed=true]')?.title.split(':')[0]}: needed ${back.short} more"`);
    const name = { acorn_tower: 'wooden lookout tower', beehive: 'straw beehive' };
    for (const { pos, why } of back.idle) lines.push(`- a tag on a ${name[e.sim.grid[pos.y][pos.x].tileId]}: "${{ far: 'Too far', dark: 'Needs light', light: 'Needs dark' }[why]}"`);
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
      else if (!dialogs.length && !pop) map = describeLastNight();
      return {
        modal: dialogs.length ? 'A window covers the screen.' : pop ? 'A small panel popped open.' : '',
        popover: !!pop,
        lines, map,
        targets: targets.map(({ el, ...t }) => t),
      };
    },
    locate(id) {
      const t = targets.find((t) => t.id === id);
      // The map may have glided since the player looked; people aim at where a spot is now
      if (t?.p) return { ...t, ...tilePoint(t.p.x, t.p.y) };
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
      const sim = engine().sim;
      const s = sim.getRunSnapshot();
      return {
        phase: s.phase, day: s.day, hp: s.fireHp, maxHp: s.fireMaxHp,
        plays: s.playsLeft, hand: s.handCards.map((c) => c.name),
        pathLeft: s.pathLeft, liftsLeft: s.liftsLeft, pathLen: sim.pathheads[0]?.tiles.length ?? 0,
        active: s.activeCard?.name ?? null, modifier: s.modifier, litPath: (sim.pathheads[0]?.tiles ?? []).filter((p) => sim.isLitForPlanning(p)).length, relicAwake: s.relicAwake, raider: s.runRaider, seed: s.seed, hitView: s.hitView,
        falls: s.hitPlan.falls,
        // What is set to hurt them tonight, for the player watching the night.
        hurts: [...new Set([...s.hitPlan.hits, ...s.hitPlan.special.hits].flatMap((h) => h.hits.map((x) => x.kind)))],
        buildings: sim.grid.flat().filter((t) => ['lantern', 'acorn_tower', 'beehive'].includes(t.tileId)).length,
        result: s.resultSummary, defense: s.defenseSummary,
      };
    },
    stopped() { return engine().sim.stats.raidersStopped; },
    finishNight() {
      const e = engine();
      let guard = 0;
      while (e.sim.phase === 'NIGHT_PHASE' && guard++ < 6000) e.sim.step(0.05);
      e.sim.drainEvents();
      e.forceSnapshot();
    },
  };
})();
