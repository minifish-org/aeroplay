import type { GameEntry } from '../games/registry';
import { load, save } from './storage';

type Game = GameEntry['id'];
const goals = {
  '2048': [['pairs', 'Merge 10 pairs', 10], ['double', '2 merges in 1 turn', 1]],
  lightsout: [['solve', 'Solve one puzzle', 1], ['lamps', 'Turn off 12 lamps', 12]],
  flappy: [['gates', 'Pass 3 gates', 3], ['center', 'Hit a gold center', 1]],
  sudoku: [['digits', 'Place 6 digits', 6], ['row', 'Finish a row', 1]],
  match3: [['gems', 'Clear 24 gems', 24], ['cascade', 'Chain 2 clears', 1]],
  cargo: [['island', 'Deliver one island', 1], ['pushes', 'Push 6 times', 6]],
  sky: [['rings', 'Collect 7 rings', 7], ['streak', '3 rings in a row', 1]],
  pushball: [['dash', 'Dash 3 times', 3], ['goal', 'Score a goal', 1]]
} as const satisfies Record<Game, readonly (readonly [string, string, number])[]>;
export type DailyEvent = (typeof goals)[Game][number][0];
export const dailyTarget = 3;

// Calendar days, independent of UTC offset and the length of the local day.
export function localDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
export function dailyGoal(game: Game, day: number) {
  const choices = goals[game];
  const [event, label, target] = choices[(day + game.length) % choices.length];
  return { event, label, target };
}

type Stamp = { day: number; count: number; completed: number[]; cells?: string[] };
function key(game: Game) { return 'daily-v1:' + game; }

export function dailyProgress(game: Game, day = localDay()) {
  const goal = dailyGoal(game, day);
  const stored = load<Stamp | null>(key(game), null);
  const current = stored?.day === day;
  let count = current && Number.isInteger(stored.count) ? Math.max(0, Math.min(goal.target, stored.count)) : 0;
  const completed = new Set<number>();
  if (Array.isArray(stored?.completed)) for (const stamp of stored.completed)
    if (Number.isInteger(stamp) && stamp >= day - 6 && stamp <= day) completed.add(stamp);
  if (completed.has(day)) count = goal.target;
  if (count === goal.target) completed.add(day);
  const cells = current && Array.isArray(stored.cells)
    ? stored.cells.filter(cell => typeof cell === 'string').slice(0, goal.target) : [];
  return { day, ...goal, count, completed: [...completed], cells, done: count === goal.target };
}
export type DailyProgress = ReturnType<typeof dailyProgress>;

// Only credit new events. Restoring a run or looking at a completed board earns nothing.
export function creditDaily(game: Game, event: DailyEvent, amount = 1, cell?: string) {
  const progress = dailyProgress(game);
  if (progress.done || event !== progress.event || !Number.isInteger(amount) || amount < 1) return progress;
  if (cell !== undefined) {
    if (progress.cells.includes(cell)) return progress;
    progress.cells.push(cell);
  }
  progress.count = Math.min(progress.target, progress.count + amount);
  progress.done = progress.count === progress.target;
  const { day, count, completed, cells } = progress;
  if (progress.done) completed.push(day);
  save<Stamp>(key(game), { day, count, completed, cells: cells.length ? cells : undefined });
  return progress;
}

export function watchDaily(refresh: () => void) {
  let timer = 0;
  function update() {
    window.clearTimeout(timer);
    refresh();
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = window.setTimeout(update, midnight.getTime() - now.getTime() + 50);
  }
  const storage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith('aeroplay:daily-v1:')) update();
  };
  update();
  window.addEventListener('storage', storage);
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', update);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('storage', storage);
    window.removeEventListener('pageshow', update);
    document.removeEventListener('visibilitychange', update);
  };
}
