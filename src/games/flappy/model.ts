export type FlightPipe = {
  x: number;
  gapY: number;
  gap: number;
  scored: boolean;
};
export const FLIGHT = {
  width: 360,
  height: 480,
  birdX: 82,
  radius: 12,
  pipeWidth: 54,
  gravity: 650,
  flapVelocity: -235,
  ground: 452
};
export const FLIGHT_STEP = 0.16;
export const FLIGHT_TICK = 1 / 120;
export type FlightMotion = {
  y: number;
  velocity: number;
  pipes: FlightPipe[];
  passed: number;
};
type FlightContact = { kind: 'ceiling' | 'ground' } | { kind: 'upper-pipe' | 'lower-pipe'; pipe: FlightPipe };
type SavedFlight = FlightMotion & {
  version: 1;
  mode: 'playing' | 'paused' | 'over';
  score: number;
  distance: number;
  time: number;
  perfect: boolean;
  seed?: number;
  spawned?: number;
  streak?: number;
  longest?: number;
};
// Keep the initial ramp and let later gates tighten gradually without a speed ceiling.
export const flightSpeed = (passed: number) => passed <= 30 ? 110 + passed * 2 : 170 + 5 * Math.log1p((passed - 30) / 2.5);

function gateRandom(seed: number, index: number) {
  let bits = seed + Math.imul(index + 1, 0x9e3779b9);
  bits = Math.imul(bits ^ (bits >>> 16), 0x21f0aaad);
  bits = Math.imul(bits ^ (bits >>> 15), 0x735a2d97);
  return ((bits ^ (bits >>> 15)) >>> 0) / 4294967296;
}
function flightContact(y: number, pipes: FlightPipe[], margin = 0): FlightContact | null {
  const radius = FLIGHT.radius + margin;
  if (y - radius < 0) return { kind: 'ceiling' };
  if (y + radius > FLIGHT.ground) return { kind: 'ground' };
  for (const pipe of pipes) {
    if (!(FLIGHT.birdX + FLIGHT.radius > pipe.x - 4 && FLIGHT.birdX - FLIGHT.radius < pipe.x + FLIGHT.pipeWidth + 4)) continue;
    if (y - radius < pipe.gapY) return { kind: 'upper-pipe', pipe };
    if (y + radius > pipe.gapY + pipe.gap) return { kind: 'lower-pipe', pipe };
  }
  return null;
}
export function flightCollision(y: number, pipes: FlightPipe[], margin = 0) {
  return flightContact(y, pipes, margin) !== null;
}
/** The same physics step is used by live flight and its future observation. */
export function advanceFlight(state: FlightMotion, dt: number) {
  const distance = flightSpeed(state.passed) * dt;
  const velocity = state.velocity + FLIGHT.gravity * dt;
  const y = state.y + velocity * dt;
  const pipes = state.pipes.map((pipe) => ({ ...pipe, x: pipe.x - distance }));
  const contact = flightContact(y, pipes);
  const alive = contact === null;
  const gates: boolean[] = [];
  for (const pipe of pipes) {
    if (!pipe.scored &&
      pipe.x + FLIGHT.pipeWidth + 4 < FLIGHT.birdX - FLIGHT.radius &&
      alive) {
      pipe.scored = true;
      gates.push(Math.abs(y - (pipe.gapY + pipe.gap / 2)) < 24);
    }
  }
  return {
    state: {
      y,
      velocity,
      pipes: pipes.filter((pipe) => pipe.x > -FLIGHT.pipeWidth - 10),
      passed: state.passed + gates.length
    },
    distance,
    alive,
    contact,
    gates
  };
}
export function predictFlight(state: FlightMotion, remaining: number) {
  let future = state;
  while (remaining > 1e-9) {
    const dt = Math.min(FLIGHT_TICK, remaining);
    const result = advanceFlight(future, dt);
    future = result.state;
    if (!result.alive)
      return null;
    remaining -= dt;
  }
  return future;
}
export function planFlight(y: number, velocity: number, pipes: FlightPipe[], passed: number) {
  const pipe = pipes.find((candidate) => candidate.x + FLIGHT.pipeWidth + 4 >= FLIGHT.birdX - FLIGHT.radius);
  const target = pipe ? pipe.gapY + pipe.gap / 2 : FLIGHT.height / 2;
  const speed = flightSpeed(passed);
  const outcomes = ['0', '1'].map((choice) => {
    const initialVelocity = choice === '0' ? FLIGHT.flapVelocity : velocity;
    const height = y +
      initialVelocity * FLIGHT_STEP +
      (FLIGHT.gravity / 2) * FLIGHT_STEP ** 2;
    // A flap cannot be undone before its apex; check that entire upward arc.
    const horizon = Math.max(FLIGHT_STEP, -initialVelocity / FLIGHT.gravity);
    let safe = true;
    for (let t = 0; t <= horizon + 1 / 120; t += 1 / 120) {
      const elapsed = Math.min(t, horizon);
      const projected = y + initialVelocity * elapsed + (FLIGHT.gravity / 2) * elapsed ** 2;
      if (flightCollision(projected, pipes.map((p) => ({ ...p, x: p.x - speed * elapsed })), 4)) {
        safe = false;
        break;
      }
    }
    return { choice, height, distance: Math.abs(height - target), safe };
  });
  const safe = outcomes.filter((outcome) => outcome.safe);
  const closest = Math.min(...(safe.length ? safe : outcomes).map((outcome) => outcome.distance));
  return {
    target,
    outcomes,
    context: outcomes
      .map((outcome) => `${outcome.choice === '0' ? 'Flap' : 'Wait'}: ${outcome.safe ? 'safe' : 'unsafe'}, ${outcome.distance === closest ? 'closest to the gap center' : 'farther from the gap center'}.`)
      .join(' '),
    choices: Object.fromEntries(outcomes.map((outcome) => [
      outcome.choice,
      outcome.choice === '0' ? 'Flap' : 'Wait'
    ]))
  };
}
export function createFlappyModel(best = 0, random = Math.random) {
  let visibleWidth = FLIGHT.width;
  const model = {
    mode: 'ready' as 'ready' | 'playing' | 'paused' | 'over',
    y: FLIGHT.height / 2, velocity: 0, pipes: [] as FlightPipe[], passed: 0,
    score: 0, best: Math.max(0, best), distance: 0, time: 0, epoch: 0,
    seed: null as number | null, spawned: 0, streak: 0, longest: 0,
    perfect: false, flash: 0, serial: 0, event: '' as '' | 'flap' | 'score' | 'hit',
    contact: null as FlightContact | null,
    setVisibleWidth(width: number) { if (Number.isFinite(width))
      visibleWidth = Math.max(FLIGHT.width, Math.min(1800, width)); },
    spawn(x = FLIGHT.width + 28) {
      // The gate number determines the gap even if a wider screen sees it earlier.
      const gap = Math.max(142, 200 - Math.max(0, model.spawned - 1) * 3);
      const roll = model.seed === null ? random() : gateRandom(model.seed, model.spawned);
      model.spawned++;
      const previous = model.pipes.at(-1)?.gapY ?? (FLIGHT.height - gap) / 2;
      const gapY = Math.max(48, Math.min(FLIGHT.height - 32 - gap - 48, previous + (roll - 0.5) * 130));
      model.pipes.push({ x, gapY, gap, scored: false });
    },
    reset(seed = Math.floor(random() * 4294967296)) {
      model.seed = seed;
      model.spawned = model.streak = model.longest = 0;
      model.epoch++;
      model.time = 0;
      model.mode = 'ready';
      model.y = FLIGHT.height / 2;
      model.velocity = 0;
      model.score = 0;
      model.passed = 0;
      model.pipes = [];
      model.distance = 0;
      model.flash = 0;
      model.perfect = false;
      model.contact = null;
      model.event = '';
      model.serial++;
    },
    act(input: unknown): boolean {
      if (input === 'replay' && model.mode === 'over' && model.seed !== null) {
        model.reset(model.seed);
        return model.act('flap');
      }
      if (input === 'retry' || input === 'restart') {
        model.reset();
        return true;
      }
      if (model.mode === 'paused')
        return false;
      if (input === 'wait')
        return model.mode === 'playing';
      if (input !== 'flap')
        return false;
      if (model.mode === 'over') {
        model.reset();
      }
      if (model.mode === 'ready') {
        model.mode = 'playing';
        model.spawn();
      }
      model.velocity = FLIGHT.flapVelocity;
      model.event = 'flap';
      model.serial++;
      return true;
    },
    step(dt: number) {
      if (model.mode !== 'playing' || !Number.isFinite(dt) || dt <= 0)
        return;
      let remaining = dt;
      while (remaining > 1e-9 && model.mode === 'playing') {
        const tick = Math.min(FLIGHT_TICK, remaining);
        remaining -= tick;
        model.time += tick;
        const result = advanceFlight(model, tick);
        Object.assign(model, result.state);
        model.distance += result.distance;
        model.flash = Math.max(0, model.flash - tick);
        if (!result.alive) {
          model.mode = 'over';
          model.contact = result.contact;
          model.event = 'hit';
          model.serial++;
        }
        for (const perfect of result.gates) {
          model.perfect = perfect;
          model.streak = perfect ? model.streak + 1 : 0;
          model.longest = Math.max(model.longest, model.streak);
          model.score += perfect ? 2 : 1;
          model.flash = 0.4;
          model.best = Math.max(model.best, model.score);
          model.event = 'score';
          model.serial++;
        }
        if (!model.pipes.length) model.spawn();
        while (model.pipes.at(-1)!.x < visibleWidth - 190)
          model.spawn(model.pipes.at(-1)!.x + 218);
      }
    },
    pause() { if (model.mode === 'playing') {
      model.mode = 'paused';
      model.epoch++;
    } },
    resume() { if (model.mode === 'paused')
      model.mode = 'playing'; },
    savedRun(): SavedFlight | null {
      if (model.mode === 'ready')
        return null;
      return { version: 1, mode: model.mode, y: model.y, velocity: model.velocity, pipes: model.pipes.map(pipe => ({ ...pipe })), passed: model.passed, score: model.score, distance: model.distance, time: model.time, perfect: model.perfect,
        seed: model.seed ?? undefined, spawned: model.spawned, streak: model.streak, longest: model.longest };
    },
    restore(raw: unknown) {
      if (!raw || typeof raw !== 'object')
        return false;
      const run = raw as SavedFlight;
      const finite = (value: number, low: number, high: number) => Number.isFinite(value) && value >= low && value <= high;
      if (run.version !== 1 || !['playing', 'paused', 'over'].includes(run.mode) ||
        !finite(run.y, -50, FLIGHT.height + 50) || !finite(run.velocity, -1000, 2000) ||
        !Number.isInteger(run.passed) || !finite(run.passed, 0, 1e7) ||
        !Number.isInteger(run.score) || !finite(run.score, run.passed, run.passed * 2) ||
        !finite(run.distance, 0, 1e10) || !finite(run.time, 0, 1e8) || typeof run.perfect !== 'boolean' ||
        !Array.isArray(run.pipes) || run.pipes.length < 1 || run.pipes.length > 12 ||
        !run.pipes.every(pipe => pipe && typeof pipe === 'object' && finite(pipe.x, -80, 2300) && finite(pipe.gap, 142, 200) && finite(pipe.gapY, 0, FLIGHT.ground - pipe.gap) && typeof pipe.scored === 'boolean'))
        return false;
      Object.assign(model, { y: run.y, velocity: run.velocity, pipes: run.pipes.map(pipe => ({ ...pipe })), passed: run.passed, score: run.score, distance: run.distance, time: run.time, perfect: run.perfect, mode: run.mode === 'over' ? 'over' : 'paused', event: '', contact: null, flash: 0 });
      const counter = (n: unknown, max: number): n is number => typeof n === 'number' && finite(n, 0, max) && Number.isInteger(n);
      model.seed = counter(run.seed, 0xffffffff) ? run.seed : null;
      model.spawned = counter(run.spawned, run.passed + 12) ? run.spawned : run.passed + run.pipes.filter(p => !p.scored).length;
      model.streak = counter(run.streak, run.passed) ? run.streak : Number(run.perfect);
      model.longest = counter(run.longest, run.passed) ? Math.max(model.streak, run.longest) : model.streak;
      model.best = Math.max(model.best, model.score);
      model.epoch++;
      model.serial++;
      return true;
    },
    saved() { return { best: model.best }; },
    snapshot() {
      return { game: 'flappy', mode: model.mode, bird: { x: FLIGHT.birdX, y: model.y, radius: FLIGHT.radius, velocity: model.velocity },
        pipes: model.pipes.map(pipe => ({ ...pipe })), distance: model.distance, score: model.score,
        streak: model.streak, longest: model.longest, canReplay: model.seed !== null && model.mode === 'over',
        passed: model.passed, best: model.best, time: model.time, epoch: model.epoch };
    },
    planning() {
      return model.mode === 'playing' ? { game: 'flappy' as const, epoch: String(model.epoch), time: model.time,
        y: model.y, velocity: model.velocity, pipes: model.pipes.map(pipe => ({ ...pipe })), passed: model.passed } : null;
    },
    summary() { return { score: model.score, best: model.best, gates: model.passed, perfect: model.perfect }; }
  };
  model.reset();
  return model;
}
export type FlappyModel = ReturnType<typeof createFlappyModel>;
