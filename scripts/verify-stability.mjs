import { assert, context, harness, inspectLayout, layoutSizes, models } from './verify-lib.mjs';

const sizes = layoutSizes.filter(vp => !vp.name.includes('compact'));

async function check(h, vp, mode, baseline, watched = false) {
  const s = await h.state(), label = [vp.name, s.game, mode].join(' ');
  assert.equal(s.mode, mode, label);
  const { stage, play } = await inspectLayout(h, label, vp);
  const bounds = { stage, play, canvas: await h.page.locator('canvas').boundingBox(), board: s.boardBounds };
  if (baseline) assert.deepEqual(bounds, baseline, label + ' preserves scene framing');
  const panel = await h.page.locator('.hud-panel').boundingBox();
  assert.equal(!!panel, !watched && mode !== 'playing', label + ' contextual controls');
  if (panel) {
    assert(panel.y >= play.y + play.height || panel.x >= play.x + play.width, label + ' panel clears playfield');
    assert(panel.x >= stage.x + 12 && panel.y >= stage.y + 12 &&
      panel.x + panel.width <= stage.right - 12 && panel.y + panel.height <= stage.bottom - 12, label + ' panel fits');
  }
  if (watched) assert(await h.page.locator('.hud-ai').isVisible(), label + ' AI bar remains visible');
  return bounds;
}

async function solo(browser, theme, vp, m) {
  const ctx = await context(browser, { ...vp, deterministic: true, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const h = await harness(ctx);
  await h.open('hub');
  if (theme === 'jelly') await h.page.getByRole('radio', { name: 'Jelly' }).check();
  const lights = Array.from({ length: 25 }, (_, i) => Number([0, 1, 5].includes(i)));
  const { puzzle, solution } = m.gsudoku.sudokuPuzzle(1), cell = puzzle.indexOf('0');
  const board = [...solution].map(Number);
  board[cell] = 0;
  const saves = {
    'aeroplay:game2048:state': { grid: [[2,2,8,16],[8,16,32,64],[16,32,64,8],[32,64,8,16]], score: 100, moves: 20 },
    'aeroplay:lightsout:state-v2': { board: lights, initial: lights, moves: 0, level: 1, hintsUsed: 0 },
    'aeroplay:sudoku:state-v2': { number: 1, board, elapsedSeconds: 64, mistakes: 1 }
  };
  const pick = async input => {
    const point = (await h.state()).picks.find(p => JSON.stringify(p.input) === JSON.stringify(input));
    if (vp.hasTouch) await h.pick(input);
    else await h.page.mouse.click(point.x, point.y);
  };
  for (const game of ['2048', 'lightsout', 'sudoku', 'match3', 'cargo', 'flappy', 'sky']) {
    await h.open(game, game === '2048' ? saves : undefined);
    if (game === 'flappy') await h.startFlappy();
    if (game === 'sky') await h.button('Start flight').click();
    await h.advance(0);
    const bounds = await check(h, vp, 'playing');
    await h.action(['flappy', 'sky'].includes(game) ? 'pause' : 'ai-pause').click();
    await h.page.locator('.hud-panel').waitFor();
    await check(h, vp, 'paused', bounds);
    await h.action('panel-0').click();
    await check(h, vp, 'playing', bounds);
    if (game === 'match3') continue;
    if (game === '2048') await h.key('ArrowLeft');
    if (game === 'lightsout') await pick(0);
    if (game === 'sudoku') {
      await pick({ type: 'select', index: cell });
      await h.button(solution[cell]).click();
    }
    if (game === 'cargo') {
      const island = await h.state();
      const route = m.gcargo.solveCargo(m.gcargo.parseCargo(island.map), island.state);
      for (const move of route.moves) {
        if (vp.hasTouch) await h.action(move).click();
        else await h.key('Arrow' + move[0].toUpperCase() + move.slice(1));
        await h.advance(300);
      }
    }
    if (game === 'flappy') await h.advance(6000);
    if (game === 'sky') {
      for (let i = 0; i < 30 && (await h.state()).mode === 'playing'; i++) {
        const { rows, lane } = await h.state();
        const target = rows.find(row => !row.passed).obstacles[0];
        for (let j = 0; j < Math.abs(target - lane); j++) await h.key(target > lane ? 'ArrowRight' : 'ArrowLeft');
        await h.advance(2000);
      }
    }
    const result = ['2048', 'flappy', 'sky'].includes(game) ? 'over' : 'won';
    await check(h, vp, result, bounds);
    await h.action(['2048', 'lightsout', 'flappy'].includes(game) ? 'panel-1' : 'panel-0').click();
    await check(h, vp, 'playing', bounds);
  }
  await h.open('flappy');
  await h.button('Watch TAMEV').click();
  await h.page.waitForFunction(() => JSON.parse(window.render_game_to_text()).ai.info?.initializations === 1);
  const watched = await check(h, vp, 'playing', null, true);
  await h.action('ai-pause').click();
  await check(h, vp, 'paused', watched, true);
  await h.action('ai-pause').click();
  await h.advance(6000);
  await check(h, vp, 'over', watched, true);
  await h.action('ai-next').click();
  await check(h, vp, 'playing', watched, true);
  h.clean();
  await ctx.close();
  console.log('PASS stable solo controls', theme, vp.name);
}

// Sample the same live match at each size so the opponent only has to play once per theme.
async function match(browser, theme) {
  const ctx = await context(browser, { deterministic: true, deviceScaleFactor: 1 });
  const h = await harness(ctx), bounds = new Map();
  await h.open('hub');
  if (theme === 'jelly') await h.page.getByRole('radio', { name: 'Jelly' }).check();
  await h.open('pushball');
  async function compare(mode) {
    for (const vp of sizes.toReversed()) {
      await h.page.setViewportSize({ width: vp.width, height: vp.height });
      await h.page.waitForFunction(wide => document.querySelector('.game-stage').dataset.wide === String(wide),
        vp.isMobile && vp.width > vp.height);
      await h.advance(0);
      const current = await check(h, vp, mode, bounds.get(vp.name));
      if (!bounds.has(vp.name)) bounds.set(vp.name, current);
    }
  }
  await compare('ready');
  await h.button('Start match').click();
  await h.page.waitForFunction(() => JSON.parse(window.render_game_to_text()).mode === 'playing');
  await compare('playing');
  // Drive a slightly off-centre shot past the keeper on each portrait kickoff.
  await h.page.evaluate(() => {
    const key = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key }));
    for (let goal = 0; goal < 3; goal++) {
      window.advanceTime(1500);
      key('keydown', 'ArrowRight');
      window.advanceTime(50);
      key('keyup', 'ArrowRight');
      key('keydown', 'ArrowUp');
      window.advanceTime(550);
      key('keydown', ' ');
      window.advanceTime(1600);
      key('keyup', 'ArrowUp');
    }
  });
  await compare('over');
  await h.button('Play again').click();
  await h.page.waitForFunction(() => JSON.parse(window.render_game_to_text()).mode === 'playing');
  await compare('playing');
  await h.button('Pause').click();
  await compare('paused');
  await h.button('Continue match').click();
  await compare('playing');
  h.clean();
  await ctx.close();
  console.log('PASS stable match controls', theme);
}

export async function verifyStability(browser) {
  const m = await models();
  for (const theme of ['postmodern', 'jelly']) {
    await match(browser, theme);
    for (const vp of sizes) await solo(browser, theme, vp, m);
  }
}
