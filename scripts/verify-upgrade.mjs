import { assert, until, models, context, harness, launch, inspectLayout, viewports } from './verify-lib.mjs';

const m = await models();
const browser = await launch();
const filter = process.argv.slice(2);
async function check(game, run) {
  if (filter.length && !filter.includes(game)) return;
  for (const [theme, day] of [['postmodern', 12], ['jelly', 13]]) {
    const ctx = await context(browser, { ...viewports[0], deterministic: true, deviceScaleFactor: 1 });
    const h = await harness(ctx, undefined, 'output/playwright/upgrade/check-' + theme);
    try {
      await ctx.addInitScript(day => {
        const NativeDate = Date;
        window.Date = class extends NativeDate {
          constructor(...args) { super(...(args.length ? args : [2026, 11, day, 12])); }
        };
      }, day);
      await h.open('hub');
      await h.page.locator('input[value=' + theme + ']').check();
      await run(h);
      assert.match(await h.page.locator('.hud-goal').textContent(), /Done/, game + ' earns the real daily goal');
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
  await check('lightsout', async h => {
    await h.open('lightsout');
    const original = await h.state();
    await h.page.keyboard.press('ArrowRight');
    await h.page.keyboard.press('ArrowRight');
    assert.equal((await h.state()).visual.cursor, 1);
    assert.deepEqual((await h.state()).board, original.board);
    await h.page.keyboard.press('Enter');
    assert.equal((await h.state()).moves, 1);
    await h.page.keyboard.press('z');
    assert.deepEqual((await h.state()).board, original.board);
    for (const tap of m.glightsout.solveLights(original.board, original.size)) await h.pick(tap);
    assert.equal((await h.state()).mode, 'won');
    await h.button('Retry').click();
    assert.deepEqual((await h.state()).board, original.board);
    let seed = 50;
    const big = m.glightsout.lightsPuzzle(50, () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    await h.open('lightsout', { 'aeroplay:lightsout:state-v2': { ...big, level: 50, initial: big.board, moves: 0, hintsUsed: 0 } });
    assert((await h.state()).size > 8);
    await h.button('Hint').click();
    await h.pick((await h.state()).hinted);
    await h.advance(400);
    assert.equal((await h.state()).moves, 1);
    // A single hint may extinguish fewer lamps than today's remaining target.
    // Count actual on-to-off changes while continuing the large board's solution.
    let previous = await h.state(), extinguished = 0;
    for (const tap of m.glightsout.solveLights(previous.board, previous.size)) {
      await h.pick(tap);
      const next = await h.state();
      assert.equal(next.moves, previous.moves + 1);
      extinguished += previous.board.filter((lit, i) => lit && !next.board[i]).length;
      previous = next;
      if (extinguished >= 12) break;
    }
    assert(extinguished >= 12, 'Projected mesh taps turn off at least twelve lamps');
    await h.advance(400);
  });
  await check('flappy', async h => {
    await h.open('flappy');
    await h.tapScene();
    const course = s => s.pipes.map(p => ({ ...p, x: Math.round((p.x + s.distance) * 1000) / 1000 }));
    const first = course(await h.state());
    await h.advance(3500);
    assert.equal((await h.state()).mode, 'over');
    await h.page.reload();
    await h.page.waitForFunction(() => window.render_game_to_text);
    await h.button('Same route').click();
    assert.deepEqual(course(await h.state()), first, 'Every gate retains its exact position along the route');
    await h.advance(1800);
    assert.equal((await h.state()).mode, 'over');
    await h.button('Try again').click();
    assert.notEqual((await h.state()).pipes[0].gapY, first[0].gapY);
    await h.advance(730);
    await h.tapScene();
    await h.advance(580);
    await h.open('flappy', { 'aeroplay:flappy:run': {
      version: 1, mode: 'paused', distance: 375, time: 3.4, score: 0, passed: 0,
      perfect: false, y: 220, velocity: 0, pipes: [{ x: 13, gapY: 120, gap: 200, scored: false }]
    } });
    await h.button('Resume').click();
    await h.advance(50);
    assert.equal((await h.state()).streak, 1);
    assert.match(await h.page.locator('.hud-goal').textContent(), /Done|1\/3/);
    await until(h.state, async s => {
      assert.equal(s.mode, 'playing');
      const next = s.pipes.find(p => p.x + 58 >= s.bird.x - 12);
      const target = next ? next.gapY + next.gap / 2 : 240;
      if (s.bird.y > target + 6 && s.bird.velocity > 0) await h.tapScene();
      await h.advance(30);
    }, s => s.passed >= 3, 400, 'Three gates on a resumed flight');
  });
  await check('sudoku', async h => {
    await h.open('sudoku');
    const start = await h.state();
    await h.button('Fill candidates').click();
    await h.advance(450);
    const filled = await h.state();
    assert.deepEqual(filled.board, start.board);
    assert.equal(filled.hints, 3);
    filled.notes.forEach((list, i) => {
      assert.deepEqual(list, filled.board[i] ? [] : m.gsudoku.sudokuCandidates(filled.board, i));
    });
    const index = start.board.indexOf(0);
    await h.pick({ type: 'select', index });
    const digit = m.gsudoku.sudokuPuzzle(start.number).solution[index];
    await h.button(digit).click();
    const after = await h.state();
    assert.equal(after.board[index], Number(digit));
    after.notes.forEach((list, i) => {
      if (i % 9 === index % 9 || Math.floor(i / 9) === Math.floor(index / 9)) assert(!list.includes(Number(digit)));
    });
    const progress = await h.page.locator('.hud-goal').textContent();
    await h.button('Undo').click();
    assert.deepEqual((await h.state()).notes, filled.notes);
    await h.button(digit).click();
    assert.equal(await h.page.locator('.hud-goal').textContent(), progress, 'Undo and re-entry only credit one cell');
    await h.button('Undo').click();
    await h.button('Undo').click();
    assert.deepEqual((await h.state()).notes, start.notes);
    await h.page.keyboard.press('c');
    await h.advance(450);
    const restored = await h.state();
    assert.deepEqual(restored.notes, filled.notes);
    assert.equal(restored.visual.digitTextures, 9, 'All 81 squares share the same nine digits');
    assert(restored.renderer.textures < 80, 'Pencil changes release superseded textures, observed ' + restored.renderer.textures);
    assert.equal(restored.renderer.textures, filled.renderer.textures, 'Undo and refill restores the original texture count');
    // Fill the first row and continue until six distinct correct entries have been made.
    const solution = m.gsudoku.sudokuPuzzle(start.number).solution;
    const blanks = start.board.flatMap((value, i) => value ? [] : [i]);
    for (const i of blanks.slice(0, Math.max(6, blanks.filter(cell => cell < 9).length))) {
      await h.pick({ type: 'select', index: i });
      await h.button(solution[i]).click();
    }
    await h.pick({ type: 'select', index: start.board.findIndex(n => n > 0) });
    await h.advance(350);
  });
  await check('match3', async h => {
    await h.open('match3');
    const first = await h.state();
    const { a, b, count } = m.gmatch3.match3Moves(first.grid)[0];
    const key = k => h.page.keyboard.press(k);
    await key('ArrowDown');
    for (let i = 0; i < a.x; i++) await key('ArrowRight');
    for (let i = 0; i < a.y; i++) await key('ArrowDown');
    await key('Enter');
    assert.deepEqual((await h.state()).selected, a);
    assert.match(await h.page.locator('#game-selection').textContent(), /Selected/);
    await key(a.x === b.x ? 'ArrowDown' : 'ArrowRight');
    await key('Space');
    const saved = () => h.page.evaluate(() => JSON.parse(localStorage.getItem('aeroplay:match3:run')));
    const clearing = await saved();
    assert.equal(clearing.cascade.phase, 'clearing');
    assert.equal(clearing.moves, 1);
    await h.page.reload();
    await h.page.waitForFunction(() => window.render_game_to_text);
    await h.advance(195);
    const falling = await saved();
    assert.equal(falling.score, count * 10);
    assert.equal(falling.cascade.phase, 'falling');
    await h.page.reload();
    await h.page.waitForFunction(() => window.render_game_to_text);
    await h.advance(6000);
    const end = await h.state();
    assert.equal(end.mode, 'playing');
    assert.equal(end.moves, 1);
    assert.equal(end.movePoints, end.score);
    assert(end.moveGems >= count);
    assert.equal((await saved()).cascade, undefined);
    const pair = m.gmatch3.match3Moves(end.grid)[0];
    await h.pick(pair.a);
    await key(pair.a.x === pair.b.x ? 'ArrowDown' : 'ArrowRight');
    assert.match(await h.page.locator('#game-selection').textContent(), new RegExp('Row ' + (pair.b.y + 1) + ', column ' + (pair.b.x + 1)));
    await key('Enter');
    assert.equal((await h.state()).moves, 2, 'Keyboard navigation starts at a tapped gem');
    await h.advance(6000);
    for (let turn = 0; turn < 20 && !(await h.page.locator('.hud-goal[data-done=true]').count()); turn++) {
      const swap = m.gmatch3.match3Moves((await h.state()).grid)[0];
      await h.pick(swap.a);
      await h.pick(swap.b);
      await h.advance(6000);
    }
    await key('ArrowLeft');
    await h.advance(300);
  });
  await check('cargo', async h => {
    await h.open('cargo');
    const start = await h.state(), board = start.board;
    const [target, route] = [...m.gcargo.walkingRoutes(board, start.state)].sort((a, b) => b[1].length - a[1].length)[0];
    assert(route.length > 1);
    await h.pick(target);
    assert.equal((await h.state()).walk.length, route.length - 1);
    const firstStep = (await h.state()).state;
    await h.pick(start.state.crates[0]);
    await h.advance(1000);
    assert.match(await h.page.locator('.hud-notice').textContent(), /next to the crate/);
    assert.deepEqual((await h.state()).state, firstStep, 'A distant crate stops walking without pushing');
    await h.button('Undo').click();
    await h.pick(target);
    await h.button('Undo').click();
    await h.advance(3000);
    assert.deepEqual((await h.state()).state, start.state, 'Undo cancels the rest of a walk');
    await h.pick(target);
    await h.advance(route.length * 300);
    const end = await h.state();
    assert.equal(end.moves, route.length);
    assert.equal(end.state.player, target);
    assert.deepEqual(end.state.crates, start.state.crates);
    await h.page.reload();
    await h.page.waitForFunction(() => window.render_game_to_text);
    assert.equal((await h.state()).state.player, target);
    await h.action('restart').click();
    const solution = m.gcargo.solveCargo(board, start.state);
    for (const dir of solution.moves) {
      const current = await h.state();
      const cell = m.gcargo.neighbor(board, current.state.player, dir);
      await h.pick(cell);
      await h.advance(450);
    }
    assert.equal((await h.state()).mode, 'won');
    let pushes = (await h.state()).pushes;
    while (pushes < 6) {
      await h.button('Next island').click();
      const island = await h.state();
      for (const dir of m.gcargo.solveCargo(island.board, island.state).moves) await h.action(dir).click();
      const solved = await h.state();
      assert.equal(solved.mode, 'won');
      assert(solved.pushes > 0);
      pushes += solved.pushes;
    }
  });
  await check('sky', async h => {
    await h.open('sky');
    await h.button('Start flight').click();
    const play = (await h.state()).playBounds;
    const steer = right => h.page.touchscreen.tap(play.x + play.width * (right ? .78 : .22), play.y + play.height * .6);
    await steer(false);
    assert.equal((await h.state()).lane, 0);
    const nearest = s => s.rows.filter(r => !r.passed).sort((a, b) => a.distance - b.distance)[0];
    const aim = async lane => {
      while ((await h.state()).lane !== lane) await steer((await h.state()).lane < lane);
    };
    await aim(nearest(await h.state()).obstacles[0]);
    await h.advance(800);
    assert((await h.state()).visual.warning);
    for (let i = 0; i < 80 && (await h.state()).rings < 7; i++) {
      await aim(nearest(await h.state()).safeLane);
      await h.advance(100);
    }
    assert.equal((await h.state()).combo, 7);
    assert.equal((await h.state()).shield, 1);
    assert.match(await h.page.locator('.hud-goal').textContent(), /Done/);
    await h.action('boost').click();
    await h.advance(130);
    assert((await h.state()).boost > 0);
  });
  await check('pushball', async h => {
    await h.open('pushball');
    await h.button('Start match').click();
    await h.page.waitForFunction(() => JSON.parse(window.render_game_to_text()).mode === 'playing', null, { timeout: 120000 });
    await h.advance(1150);
    await h.page.locator('canvas').focus();
    // A slightly off-center dash sends the ball just inside the left post.
    await h.page.keyboard.down('ArrowRight');
    await h.advance(50);
    await h.page.keyboard.up('ArrowRight');
    await h.page.keyboard.down('ArrowUp');
    await h.advance(780);
    await h.page.keyboard.press('Space');
    await h.advance(1780);
    await h.page.keyboard.up('ArrowUp');
    assert.deepEqual((await h.state()).score, [1, 0]);
    await h.advance(1800);
    await h.page.keyboard.down('ArrowRight');
    await h.advance(100);
    await h.page.keyboard.up('ArrowRight');
    assert.equal((await h.state()).robots[0].facingX, 1);
    for (let i = 0; i < 3; i++) {
      assert((await h.state()).visual.dashArrow);
      await h.page.keyboard.press('Space');
      await h.advance(50);
      const dash = await h.state();
      assert(dash.robots[0].cooldown > 2 && dash.robots[0].vx > 0);
      assert(!dash.visual.dashArrow && dash.visual.dashCharge < .1);
      await h.advance(1400);
      assert(Math.abs((await h.state()).visual.dashCharge - .5) < .05);
      await h.advance(1450);
      assert.equal((await h.state()).visual.dashCharge, 1);
    }
    assert.match(await h.page.locator('.hud-goal').textContent(), /Done|Score a goal/);
  });
} finally {
  await browser.close();
}
