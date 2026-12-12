import { assert, games, viewports, launch, context, harness, models, inspectLayout, layoutSizes } from './verify-lib.mjs';

const m = await models();
const browser = await launch();
const folder = 'output/playwright/upgrade/library';
const fixed = new Date('2026-12-12T00:00:00+08:00');
const day = Date.UTC(2026, 11, 12) / 86400000;
const options = { timezoneId: 'Asia/Singapore', deviceScaleFactor: 1 };
async function inspectLibrary(h, viewport) {
  await inspectLayout(h, 'hub', viewport);
  const overflow = await h.page.evaluate(() => {
    const nodes = document.querySelectorAll('.hub header,.theme-picker,.daily,.card-caption,.card-record,.card-goal');
    return [...nodes].filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth - 11
      || (el.matches('.card-goal') && el.querySelector('span').clientHeight > 1.6 * parseFloat(getComputedStyle(el).fontSize)))
      .map(el => el.textContent.trim());
  });
  assert.deepEqual(overflow, [], 'Library, records and daily progress fit: ' + viewport.name);
}
try {
  const ctx = await context(browser, { ...viewports[0], ...options });
  const home = await harness(ctx, undefined, folder), play = await harness(ctx, undefined, folder);
  await home.page.clock.install({ time: fixed });
  await home.open('hub');
  const count = value => home.page.waitForFunction(value => document.querySelector('.daily-count').textContent === value, value);
  await count('0 / 3');
  await play.page.bringToFront();
  await play.open('2048', { 'aeroplay:game2048:state': {
    grid: [[2, 2, 4, 4], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], moves: 0, score: 0
  } });
  await play.swipe('left');
  await count('1 / 3');
  assert.match(await home.page.locator('.week span').last().getAttribute('title'), / · 1 goal$/);
  await home.page.waitForFunction(() =>
    document.querySelector('.hub-card[data-last=true]')?.dataset.game === '2048' &&
    document.querySelector('[data-game="2048"] .card-record').textContent === 'Best 12');
  assert.equal(await home.page.locator('[data-game="2048"] .card-return').textContent(), 'Continue');
  await play.open('lightsout');
  const lamps = await play.state();
  for (const tap of m.glightsout.solveLights(lamps.board, lamps.size)) await play.pick(tap);
  await count('2 / 3');
  assert.match(await home.page.locator('.week span').last().getAttribute('title'), / · 2 goals$/);
  await play.open('cargo');
  const cargo = await play.state();
  for (const dir of m.gcargo.solveCargo(cargo.board, cargo.state).moves) await play.action(dir).click();
  await count('3 goals');
  await home.page.waitForFunction(() => document.querySelector('[data-game="cargo"] .card-record').textContent.endsWith('1 delivered'));
  assert.equal(await home.page.locator('.card-return:visible').count(), 1);
  assert.equal(await home.page.locator('.hub-card[data-last=true]').getAttribute('data-game'), 'cargo');
  assert.equal(await home.page.locator('.week .complete').count(), 1);
  await play.button('Back').click();
  await play.page.waitForSelector('.hub-card[data-game=cargo][data-last=true]');
  assert.equal(await play.page.locator('.hub-card[data-done=true]').count(), 3);
  await play.shot('three-goals');
  await play.page.reload();
  await play.page.waitForSelector('.daily[data-done=true]');
  assert.equal(await play.page.locator('.hub-card[data-done=true]').count(), 3);
  await play.page.keyboard.press('4');
  await play.page.waitForFunction(() => window.render_game_to_text && JSON.parse(window.render_game_to_text()).game === 'sudoku');
  await play.button('Back').click();
  await play.page.waitForSelector('.hub-card[data-game=sudoku]:focus');
  await play.page.keyboard.press('ArrowDown');
  assert.equal(await play.page.locator('.hub-card:focus').getAttribute('data-game'), 'cargo');
  await play.page.keyboard.press('ArrowLeft');
  await play.page.keyboard.press('Enter');
  await play.page.waitForFunction(() => window.render_game_to_text && JSON.parse(window.render_game_to_text()).game === 'match3');
  play.clean();
  await play.page.close();
  await home.page.bringToFront();
  await home.page.clock.fastForward(86400000 + 2000);
  await count('0 / 3');
  assert.equal(await home.page.locator('.hub-card[data-done=true]').count(), 0);
  assert.equal(await home.page.locator('.week .complete').count(), 1);
  assert.match(await home.page.locator('[data-game="2048"] .card-goal').textContent(), /10 pairs/);
  home.clean();
  await ctx.close();
  console.log('PASS three real goals across tabs, local midnight, weekly history, keyboard shortcuts and focus return');

  for (const vp of layoutSizes) {
    const layout = await context(browser, { ...vp, ...options });
    const h = await harness(layout, undefined, folder);
    await h.page.clock.setFixedTime(fixed);
    await h.open('hub');
    const other = await layout.newPage();
    await other.goto(h.page.url());
    await h.page.bringToFront();
    // Exercise the final service-worker label even though this isolated context blocks workers.
    await h.page.locator('.offline-state').evaluate(el => { el.textContent = 'Offline ready'; });
    for (const theme of ['postmodern', 'jelly']) {
      await h.page.locator('input[value=' + theme + ']').check();
      for (const complete of [false, true]) {
        await other.evaluate(({ games, day, complete }) => {
          for (const game of games) {
            const key = 'aeroplay:daily-v1:' + game;
            if (!complete) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify({ day, count: 99, completed: [day - 6, day - 3, day] }));
          }
        }, { games, day, complete });
        await h.page.waitForFunction(n => document.querySelectorAll('.hub-card[data-done=true]').length === n, complete ? games.length : 0);
        await inspectLibrary(h, vp);
        if (complete) {
          assert.equal(await h.page.locator('.week .complete').count(), 3);
          await h.shot(vp.name + '-' + theme);
        }
      }
    }
    h.clean();
    await layout.close();
    console.log('PASS full and empty daily cards in both themes at ' + vp.name);
  }
} finally {
  await browser.close();
}
