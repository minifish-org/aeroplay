export type GemPoint = {
  x: number;
  y: number;
};
export type GemGrid = number[][];
export const GEM_SIZE = 8;
export const GEM_COLORS = 5;
const copyGrid = (grid: GemGrid) => grid.map(row => [...row]);
const same = (a: GemPoint, b: GemPoint) => a.x === b.x && a.y === b.y;
const neighbors = (a: GemPoint, b: GemPoint) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
function exchange(grid: GemGrid, a: GemPoint, b: GemPoint) {
  [grid[a.y][a.x], grid[b.y][b.x]] = [grid[b.y][b.x], grid[a.y][a.x]];
}
export function findMatches(grid: GemGrid): GemPoint[] {
  const found = new Map<number, GemPoint>();
  for (let axis = 0; axis < 2; axis++)
    for (let fixed = 0; fixed < GEM_SIZE; fixed++) {
      let start = 0;
      for (let cursor = 1; cursor <= GEM_SIZE; cursor++) {
        const cell = (position: number) => axis ? grid[position][fixed] : grid[fixed][position];
        if (cursor < GEM_SIZE && cell(cursor) === cell(start))
          continue;
        if (cell(start) >= 0 && cursor - start >= 3)
          for (let index = start; index < cursor; index++) {
            const point = axis ? { x: fixed, y: index } : { x: index, y: fixed };
            found.set(point.y * GEM_SIZE + point.x, point);
          }
        start = cursor;
      }
    }
  return [...found.values()];
}
export function match3Moves(grid: GemGrid) {
  const legal: {
    a: GemPoint;
    b: GemPoint;
    count: number;
  }[] = [];
  for (let y = 0; y < GEM_SIZE; y++)
    for (let x = 0; x < GEM_SIZE; x++) {
      const a = { x, y };
      for (const b of [{ x: x + 1, y }, { x, y: y + 1 }]) {
        if (b.x >= GEM_SIZE || b.y >= GEM_SIZE)
          continue;
        exchange(grid, a, b);
        const count = findMatches(grid).length;
        exchange(grid, a, b);
        if (count)
          legal.push({ a, b, count });
      }
    }
  return legal.sort((a, b) => b.count - a.count);
}
export function createMatchBoard(random = Math.random): GemGrid {
  for (;;) {
    const grid = Array.from({ length: GEM_SIZE }, () => Array<number>(GEM_SIZE).fill(-1));
    for (let y = 0; y < GEM_SIZE; y++)
      for (let x = 0; x < GEM_SIZE; x++) {
        const choices = Array.from({ length: GEM_COLORS }, (_, color) => color).filter(color => !(x >= 2 && grid[y][x - 1] === color && grid[y][x - 2] === color) &&
          !(y >= 2 && grid[y - 1][x] === color && grid[y - 2][x] === color));
        grid[y][x] = choices[Math.floor(random() * choices.length)];
      }
    if (match3Moves(grid).length)
      return grid;
  }
}
export type GemFall = {
  x: number;
  from: number;
  to: number;
  isNew: boolean;
};
export function refillGems(grid: GemGrid, random = Math.random): GemFall[] {
  const falls: GemFall[] = [];
  for (let x = 0; x < GEM_SIZE; x++) {
    const kept = grid.map(row => row[x]).flatMap((value, y) => value >= 0 ? [{ value, y }] : []);
    const blanks = GEM_SIZE - kept.length;
    for (let y = 0; y < GEM_SIZE; y++) {
      const source = kept[y - blanks];
      grid[y][x] = source ? source.value : Math.floor(random() * GEM_COLORS);
      if (!source || source.y !== y)
        falls.push({ x, from: source?.y ?? y - blanks, to: y, isNew: !source });
    }
  }
  return falls;
}
type Cascade = {
  phase: 'clearing' | 'falling';
  chain: number;
  gems: number;
  points: number;
};
export type MatchSave = {
  cascade?: Cascade;
  grid: GemGrid;
  score: number;
  moves: number;
};
export function validMatchSave(value: unknown): value is MatchSave {
  if (!value || typeof value !== 'object')
    return false;
  const save = value as MatchSave;
  return Array.isArray(save.grid) && save.grid.length === GEM_SIZE && save.grid.every(row => Array.isArray(row) && row.length === GEM_SIZE && row.every(cell => Number.isInteger(cell) && cell >= 0 && cell < GEM_COLORS)) &&
    Number.isFinite(save.score) && save.score >= 0 && Number.isSafeInteger(save.moves) && save.moves >= 0 &&
    (save.cascade ? (save.cascade.phase === 'falling' ||
      save.cascade.phase === 'clearing' && findMatches(save.grid).length > 0) &&
      Number.isSafeInteger(save.cascade.chain) && save.cascade.chain > 0 &&
      Number.isSafeInteger(save.cascade.gems) && save.cascade.gems >= 0 &&
      Number.isSafeInteger(save.cascade.points) && save.cascade.points >= 0 && save.cascade.points <= save.score
      : !findMatches(save.grid).length);
}
/**
 * One endless run: there is no level, no target and no settlement that could end it.
 * Score only ever rises, an exhausted board reshuffles itself, and the saved best is
 * the record a run chases.
 */
export function createMatch3Model(saved: unknown = null, best = 0, random = Math.random) {
  const model = {
    mode: 'playing' as 'playing' | 'paused',
    phase: 'playing' as 'playing' | 'clearing' | 'falling',
    grid: [] as GemGrid, selected: null as GemPoint | null, hinted: [] as GemPoint[], matching: [] as GemPoint[],
    falls: [] as GemFall[], swap: null as { a: GemPoint; b: GemPoint; accepted: boolean; at: number } | null, score: 0, moves: 0, best: Math.max(0, best),
    moveGems: 0, movePoints: 0, multiplier: 0,
    chain: 0, chains: 0, timer: 0, clock: 0, epoch: 0, serial: 0, shuffled: false, reshuffles: 0,
    reset() {
      model.grid = createMatchBoard(random);
      model.score = 0;
      model.moves = 0;
      model.mode = 'playing';
      model.phase = 'playing';
      model.selected = null;
      model.hinted = [];
      model.matching = [];
      model.falls = [];
      model.swap = null;
      model.chain = 0;
      model.chains = 0;
      model.moveGems = model.movePoints = model.multiplier = 0;
      model.timer = 0;
      model.clock = 0;
      model.epoch++;
      model.serial++;
      model.shuffled = false;
      model.reshuffles = 0;
    },
    /** Cascades settle back into play; a board without a swap reshuffles instead of ending. */
    settle() {
      model.shuffled = false;
      model.mode = 'playing';
      model.phase = 'playing';
      model.chain = 0;
      if (!match3Moves(model.grid).length) {
        model.grid = createMatchBoard(random);
        model.shuffled = true;
        model.reshuffles++;
        model.serial++;
      }
    },
    hint() {
      if (model.mode !== 'playing' || model.phase !== 'playing')
        return false;
      const move = match3Moves(model.grid)[0];
      model.hinted = move ? [move.a, move.b] : [];
      model.selected = null;
      return !!move;
    },
    act(input: unknown) {
      if (input === 'hint')
        return model.hint();
      if (input === 'retry' || input === 'restart' || input === 'next') {
        if (model.phase === 'clearing' || model.phase === 'falling')
          return false;
        model.reset();
        return true;
      }
      if (model.mode !== 'playing' || model.phase !== 'playing')
        return false;
      const point = typeof input === 'number' ? { x: input % GEM_SIZE, y: Math.floor(input / GEM_SIZE) } : input as GemPoint;
      if (!point || !Number.isInteger(point.x) || !Number.isInteger(point.y) ||
        point.x < 0 || point.x >= GEM_SIZE || point.y < 0 || point.y >= GEM_SIZE)
        return false;
      model.hinted = [];
      model.shuffled = false;
      if (!model.selected)
        model.selected = { ...point };
      else if (same(model.selected, point))
        model.selected = null;
      else if (!neighbors(model.selected, point))
        model.selected = { ...point };
      else {
        const previous = model.selected;
        model.selected = null;
        exchange(model.grid, previous, point);
        model.matching = findMatches(model.grid);
        model.serial++;
        model.swap = { a: { ...previous }, b: { ...point }, accepted: !!model.matching.length, at: model.clock };
        if (!model.matching.length)
          exchange(model.grid, previous, point);
        else {
          model.moves++;
          model.moveGems = model.movePoints = model.multiplier = 0;
          model.chain = 1;
          model.phase = 'clearing';
          model.timer = 0.28;
        }
      }
      return true;
    },
    step(dt: number) {
      if (model.mode !== 'playing')
        return;
      model.clock += Math.max(0, dt);
      if (model.phase !== 'clearing' && model.phase !== 'falling')
        return;
      model.timer -= Math.max(0, dt);
      if (model.timer > 0)
        return;
      if (model.phase === 'clearing') {
        const points = model.matching.length * 10 * model.chain;
        model.moveGems += model.matching.length;
        model.movePoints += points;
        model.multiplier = model.chain;
        model.score += points;
        model.best = Math.max(model.best, model.score);
        for (const point of model.matching)
          model.grid[point.y][point.x] = -1;
        model.falls = refillGems(model.grid, random);
        model.phase = 'falling';
        model.timer = 0.24;
        model.serial++;
      }
      else {
        model.matching = findMatches(model.grid);
        if (model.matching.length) {
          model.chain++;
          model.chains++;
          model.phase = 'clearing';
          model.timer = 0.18;
          model.serial++;
        }
        else
          model.settle();
      }
    },
    pause() { if (model.mode === 'playing')
      model.mode = 'paused'; },
    resume() { if (model.mode === 'paused')
      model.mode = 'playing'; },
    saved(): MatchSave {
      const save: MatchSave = { grid: copyGrid(model.grid), score: model.score, moves: model.moves };
      if (model.phase !== 'playing') save.cascade = {
        phase: model.phase, chain: model.chain, gems: model.moveGems, points: model.movePoints
      };
      return save;
    },
    snapshot() {
      return { game: 'match3', moveGems: model.moveGems, movePoints: model.movePoints, multiplier: model.multiplier, mode: model.mode === 'paused' ? 'paused' : model.phase, ...model.saved(), best: model.best,
        selected: model.selected ? { ...model.selected } : null, hinted: model.hinted.map(point => ({ ...point })),
        matching: model.matching.map(point => ({ ...point })), chain: model.chain, chains: model.chains,
        reshuffles: model.reshuffles, epoch: model.epoch };
    },
    planning() {
      return model.mode === 'playing' && model.phase === 'playing' ? { game: 'match3' as const, epoch: String(model.epoch),
        board: copyGrid(model.grid), selected: model.selected ? { ...model.selected } : null } : null;
    },
    summary() {
      return { score: model.score, best: model.best, moves: model.moves, chain: model.chain, chains: model.chains,
        pace: model.moves ? Math.round(model.score / model.moves) : 0, reshuffles: model.reshuffles, shuffled: model.shuffled };
    }
  };
  if (validMatchSave(saved)) {
    model.grid = copyGrid(saved.grid);
    model.score = saved.score;
    model.moves = saved.moves;
    model.best = Math.max(model.best, model.score);
    if (saved.cascade) {
      const { phase, chain, gems, points } = saved.cascade;
      model.phase = phase;
      model.chain = chain;
      model.moveGems = gems;
      model.movePoints = points;
      model.multiplier = phase === 'clearing' ? chain - 1 : chain;
      model.matching = phase === 'clearing' ? findMatches(model.grid) : [];
      model.timer = phase === 'clearing' ? .18 : .24;
    } else model.settle();
  }
  else
    model.reset();
  return model;
}
export type Match3Model = ReturnType<typeof createMatch3Model>;
