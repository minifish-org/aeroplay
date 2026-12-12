import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { games, models } from './verify-lib.mjs';

const modulePath = process.env.PLAYWRIGHT_MODULE;
if (!modulePath) throw new Error('Set PLAYWRIGHT_MODULE to the Playwright module path.');
const option = process.argv[2] ?? '--theme=postmodern';
if (!['--theme=postmodern', '--theme=jelly'].includes(option) || process.argv.length > 3)
  throw new Error('Use --theme=postmodern or --theme=jelly.');
const jelly = option === '--theme=jelly';
const { webkit } = await import(pathToFileURL(modulePath).href);
const origin = process.env.TEST_BASE_URL ?? 'http://127.0.0.1:5173';
const { glightsout } = await models();
const board = Array(25).fill(0);
for (const [x, y] of [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]]) glightsout.applyToggle(board, x, y, 5);
const samples = {
  'aeroplay:game2048:state': {
    grid: [[0, 0, 2, 8], [0, 4, 8, 16], [2, 8, 32, 64], [8, 16, 128, 256]],
    score: 3256, moves: 249
  },
  'aeroplay:lightsout:state-v2': { board, initial: board, moves: 0, level: 1, hintsUsed: 0 },
  'aeroplay:flappy:run': {
    version: 1, mode: 'paused', y: 222, velocity: -80, passed: 0, score: 0, distance: 214, time: 1.94, perfect: false,
    pipes: [{ x: 167, gapY: 147, gap: 150, scored: false }, { x: 360, gapY: 90, gap: 180, scored: false }]
  },
  'aeroplay:cargo:run': { level: 4 }
};
const previews = new Map();
await mkdir('public/assets/previews', { recursive: true });
const browser = await webkit.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 900, height: 900 }, deviceScaleFactor: 1.5,
    serviceWorkers: 'block', reducedMotion: 'reduce'
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (new URL(request.url()).origin !== new URL(origin).origin) errors.push('External request: ' + request.url());
  });
  const route = new URL(origin);
  route.searchParams.set('motion', 'reduce');
  // This private browser context never reads or changes a real player's saves.
  await page.addInitScript(() => {
    let seed = 314;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
  route.hash = 'hub';
  await page.goto(route.href);
  await page.evaluate(samples => {
    for (const [key, sample] of Object.entries(samples)) localStorage.setItem(key, JSON.stringify(sample));
  }, samples);
  if (jelly) await page.getByRole('radio', { name: 'Jelly', exact: true }).check();
  for (const game of games) {
    route.hash = game;
    await page.goto(route.href);
    await page.waitForFunction(game => window.render_game_to_text && JSON.parse(window.render_game_to_text()).game === game, game);
    const state = await page.evaluate(() => JSON.parse(window.render_game_to_text()));
    if (game === 'sudoku') {
      const center = state.board.findIndex((value, index) => value && index > 28 && index % 9 === 4);
      const cell = state.picks.find(p => p.input.index === center);
      if (!cell) throw new Error('Missing Sudoku selection in preview');
      await page.mouse.click(cell.x, cell.y);
    }
    if (game === 'flappy' && state.mode !== 'paused') throw new Error('Expected a restored flight');
    if (game === 'cargo' && state.level !== 5) throw new Error('Expected the generated fifth island');
    await page.waitForTimeout(400);
    const clip = await page.evaluate(() => JSON.parse(window.render_game_to_text()).playBounds);
    if (game === 'flappy') {
      clip.x += .076 * clip.width;
      clip.y += .11 * clip.height;
      clip.width *= .61;
      clip.height *= .71;
    }
    if (errors.length) throw new Error(errors.join('\n'));
    const pixels = await page.evaluate(clip => {
      const source = document.querySelector('canvas'), bounds = source.getBoundingClientRect();
      const image = document.createElement('canvas');
      image.width = Math.min(768, Math.round(clip.width * source.width / bounds.width));
      image.height = Math.round(image.width * clip.height / clip.width);
      const paint = image.getContext('2d');
      paint.imageSmoothingQuality = 'high';
      paint.drawImage(source,
        (clip.x - bounds.x) * source.width / bounds.width, (clip.y - bounds.y) * source.height / bounds.height,
        clip.width * source.width / bounds.width, clip.height * source.height / bounds.height,
        0, 0, image.width, image.height);
      return image.toDataURL('image/jpeg', .86).split(',')[1];
    }, clip);
    previews.set('public/assets/previews/' + game + (jelly ? '-jelly' : '') + '.jpg', Buffer.from(pixels, 'base64'));
    console.log('Captured actual Three scene: ' + game);
  }
  await context.close();
  // Avoid Vite reloads while subsequent cards are still being rendered.
  for (const [file, bytes] of previews) await writeFile(file, bytes);
} finally {
  await browser.close();
}
