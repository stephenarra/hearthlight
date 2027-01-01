// Plays two careless days, then looks back at the night from dawn, and again after losing.
//   SEED=14 node scripts/shots.mjs ./lookback-tour.mjs
export default async ({ ev, shot, click, sleep }) => {
  const seed = Number(process.env.SEED ?? 14);
  await sleep(2500);
  await ev(`(async () => {
    const { Sim } = await import('/src/game/sim.ts'); const J = await import('/src/game/journal.ts'); const { writeLocal } = await import('/src/storage.ts');
    const sim = new Sim(${seed}); sim.startGame(${seed}); const log = J.newCheckpoint(sim);
    const all = Array.from({ length: 400 }, (_, i) => ({ x: i % 20, y: Math.floor(i / 20) }));
    const fire = sim.firePos, near = (p) => Math.hypot(p.x - fire.x, p.y - fire.y);
    for (let d = 1; d <= 3; d++) {
      for (let m = 0; m < 5 && sim.activeCard; m++) {
        const pos = all.filter((p) => sim.canPlaceCard(p, sim.activeCard).valid).sort((a, b) => near(b) - near(a))[0];
        if (!pos || !J.playAction(sim, { type: 'tile', pos })) break;
        log.entries.push({ type: 'tile', pos });
      }
      if (d === 3) break;
      sim.ringBell(); while (sim.phase === 'NIGHT_PHASE') sim.step(0.05);
      log.entries.push(J.nightEntry(sim)); sim.continueFromDawn(); log.entries.push({ type: 'dawn', reward: null });
    }
    log.day = sim.day; writeLocal('run', log);
  })()`);
  await ev('location.reload()'); await sleep(3000);
  const has = (t) => ev(`[...document.querySelectorAll('button')].some((b) => b.textContent.includes(${JSON.stringify(t)}))`);
  const until = async (t) => { for (let i = 0; i < 120 && !(await has(t)); i++) await sleep(400); };
  await until('Resume'); await click('Resume'); await until('Start night'); await sleep(800);
  await click('Start night'); await until('See last night'); await sleep(7000); await shot('dawn');
  await click('See last night'); await sleep(1500); await shot('look');
  await ev(`document.querySelector('.raider-row button:last-child').click()`); await sleep(500); await shot('look2');

};
