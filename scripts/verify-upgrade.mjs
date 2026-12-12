import { assert, models, context, harness, launch, inspectLayout, viewports } from './verify-lib.mjs';

const m = await models();
const browser = await launch();
const filter = process.argv.slice(2);
async function check(game, run) {
  if (filter.length && !filter.includes(game)) return;
  for (const [theme, day] of [['postmodern', 12], ['jelly', 13]]) {
    const ctx = await context(browser, { ...viewports[0], deterministic: true, deviceScaleFactor: 1 });
    const h = await harness(ctx, undefined, 'output/playwright/upgrade/check-' + theme);
    try {
      await h.page.clock.setFixedTime(new Date(2026, 11, day, 12));
      await h.open('hub');
      await h.page.locator('input[value=' + theme + ']').check();
      await run(h);
      await inspectLayout(h, game, viewports[0]);
      await h.shot(game);
      h.clean();
      console.log('PASS', game, theme, await h.page.locator('.hud-goal').textContent());
    } finally {
      await ctx.close();
    }
  }
}
try {
  await check('2048', async h => {
    const grid = [[2, 2, 4, 4], [8, 8, 16, 16], [32, 32, 64, 64], [128, 128, 256, 256]];
    await h.open('2048', { 'aeroplay:game2048:state': { grid, score: 0, moves: 0 } });
    await h.swipe('left');
    await h.advance(500);
    const merged = await h.state(), progress = await h.page.locator('.hud-goal').textContent();
    assert.equal(merged.score, 1020);
    assert.match(progress, /Done|8\/10/);
    await h.button('Undo').click();
    await h.page.reload();
    await h.page.waitForFunction(() => window.render_game_to_text);
    assert.deepEqual((await h.state()).grid, grid);
    await h.button('Redo').click();
    await h.advance(500);
    assert.deepEqual((await h.state()).grid, merged.grid);
    assert.equal(await h.page.locator('.hud-goal').textContent(), progress);
    await h.key('z');
    await h.key('ArrowRight');
    await h.advance(500);
    assert.equal((await h.state()).redoCount, 0);
  });
} finally {
  await browser.close();
}
