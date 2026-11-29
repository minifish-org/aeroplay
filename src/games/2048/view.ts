import { Group } from 'three';
import { gelSpring } from '../../core/gel';
import type { Stage } from '../../core/stage';
import { INK, printBackdrop } from '../../core/print';
import type { MergeModel, TileChange } from './model';

const point = (cell: number) => ({ x: (cell % 4 - 1.5) * 1.5, y: (1.5 - Math.floor(cell / 4)) * 1.5 });
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const colors = [INK.paper, INK.paper, INK.yellow, INK.yellow, INK.red, INK.red, INK.black];
const jellyColors = [0x55c3ed, 0xf684c7, 0xffb942, 0x4cd9a3, 0xb989fa, 0xff9078, 0x8d7bed, 0xf07ab4, 0xffa349];
const css = (ink: number) => '#' + ink.toString(16).padStart(6, '0');

export function createView(stage: Stage, model: MergeModel) {
  const jelly = stage.theme === 'jelly';
  const moveDuration = jelly ? .39 : .33;
  stage.framing('board', 6.6, 6.6);
  stage.relief(jelly ? 25 : 30);
  printBackdrop(stage, 'numbers');
  const frame = new Group();
  stage.content.add(frame);
  const base = stage.box(6.4, 6.4, .48, jelly ? 0x9f85dc : INK.black, jelly ? .18 : .045);
  base.position.z = -.37;
  const trayColor = jelly ? 0xffe7f8 : INK.paper;
  const paper = stage.box(6.32, 6.32, jelly ? .16 : .13, trayColor, .025);
  paper.material = stage.material(trayColor, 0, 'paper');
  paper.position.z = -.065;
  frame.add(base, paper);
  for (const [x, y, w, h] of [[0, 3.06, 6.12, .025], [0, -3.06, 6.12, .025], [-3.06, 0, .025, 6.12], [3.06, 0, .025, 6.12]]) {
    const edge = stage.box(w, h, .025, jelly ? 0xdca5e8 : INK.black, .003);
    edge.position.set(x, y, .025);
    frame.add(edge);
  }
  stage.gridBounds(4, 4, 6, 6);

  function plate() {
    const group = new Group();
    const width = jelly ? 1.32 : 1.34;
    const face = stage.box(width, width, jelly ? .52 : .35, INK.paper, jelly ? .20 : .045);
    face.material = stage.material(INK.paper, 0, 'ceramic');
    const edge = stage.box(jelly ? 1.17 : 1.345, jelly ? 1.17 : 1.345, .035, jelly ? 0xfaf0ff : INK.black, .012);
    edge.position.z = -.145;
    const label = stage.label('', 1.15, css(INK.black), .82);
    label.position.set(0, .005, jelly ? .269 : .183);
    group.add(edge, face, label);
    frame.add(group);
    return { group, face, label, value: 0 };
  }
  function ink(tile: ReturnType<typeof plate>, value: number) {
    tile.value = value;
    const palette = jelly ? jellyColors : colors;
    const color = palette[Math.min(palette.length - 1, Math.max(0, Math.log2(value) - 1))];
    tile.face.material = stage.material(color, 0, 'ceramic');
    const lightText = !jelly && (color === INK.black || color === INK.red);
    const textColor = css(lightText ? INK.paper : INK.black);
    if (tile.label.userData.label.color !== textColor) {
      tile.label.userData.label.color = textColor;
      tile.label.userData.text = undefined;
    }
    stage.text(tile.label, String(value));
  }
  const tiles = Array.from({ length: 16 }, (_, cell) => {
    const wellColor = jelly ? (cell % 2 === Math.floor(cell / 4) % 2 ? 0xe6cdf9 : 0xe3ddfb) : 0xc6bda9;
    const p = point(cell), well = stage.box(1.40, 1.40, jelly ? .10 : .04, wellColor, .015);
    well.material = stage.material(wellColor, 0, 'paper');
    well.position.set(p.x, p.y, .03);
    frame.add(well);
    return plate();
  });
  // The pool covers both sources of every merge and remains bounded during interruption.
  const ghosts = Array.from({ length: 16 }, () => {
    const tile = plate();
    tile.group.visible = false;
    return { ...tile, from: { x: 0, y: 0, z: .24 }, to: point(0), cell: -1 };
  });
  let signature = '', epoch = model.epoch, moves = model.moves, elapsed = 1, moving = false, reversing = false;
  let previous = [...model.grid.flat()], lastChanges: TileChange[] = [], initialized = false;
  const merged = new Set<number>();

  function anchor(cell: number) {
    const tile = tiles[cell];
    if (tile.group.visible) return tile.group.position.clone();
    const sources = ghosts.filter(ghost => ghost.group.visible && ghost.cell === cell);
    if (sources.length) {
      const center = sources[0].group.position.clone().set(0, 0, 0);
      sources.forEach(source => center.add(source.group.position));
      return center.multiplyScalar(1 / sources.length);
    }
    const p = point(cell);
    return { ...p, z: .24 };
  }
  const draw = (dt: number) => {
    const values = model.grid.flat(), next = values.join(',') + ':' + model.moves + ':' + model.epoch;
    if (next !== signature) {
      const anchors = previous.map((_, cell) => anchor(cell));
      const undo = initialized && model.epoch !== epoch && model.moves < moves && model.spawned < 0;
      const forward = initialized && model.epoch === epoch && model.changes.length > 0;
      reversing = undo;
      moving = !stage.reducedMotion && (forward || undo || initialized);
      elapsed = moving ? 0 : 1;
      signature = next;
      merged.clear();
      ghosts.forEach(({ group }) => { group.visible = false; });
      let count = 0;
      const source = (cell: number, target: number, value: number, contact?: { x: number; y: number }) => {
        const ghost = ghosts[count++];
        if (!ghost) return;
        ghost.cell = target;
        ghost.from = { x: anchors[cell].x, y: anchors[cell].y, z: anchors[cell].z };
        ghost.to = contact ?? point(target);
        ink(ghost, value);
        ghost.group.visible = true;
        ghost.group.scale.setScalar(1);
        ghost.group.position.set(ghost.from.x, ghost.from.y, ghost.from.z);
      };
      if (moving && forward) {
        for (const change of model.changes) {
          if (change.merged) merged.add(change.target);
          change.sources.forEach((origin, index) => {
            const target = point(change.target), start = point(origin);
            // The trailing source touches its partner before the pair becomes one plate.
            let contact = target;
            if (change.merged && index === 1) {
              const other = point(change.sources[0]);
              const dx = start.x - other.x, dy = start.y - other.y;
              const length = Math.hypot(dx, dy) || 1;
              contact = { x: target.x + dx / length * 1.34, y: target.y + dy / length * 1.34 };
            }
            source(origin, change.target, change.merged ? change.value / 2 : change.value, contact);
          });
        }
        lastChanges = model.changes.map(change => ({ ...change, sources: [...change.sources] }));
      } else if (moving && undo) {
        const used = new Set<number>();
        values.forEach((value, cell) => {
          if (!value) return;
          const last = lastChanges.find(change => change.sources.includes(cell) && change.value === value * (change.merged ? 2 : 1));
          let origin = last?.target ?? previous.findIndex((old, index) => old === value && !used.has(index));
          if (origin < 0) origin = cell;
          used.add(origin);
          source(origin, cell, value);
        });
        lastChanges = [];
      }
      tiles.forEach((tile, cell) => {
        const p = point(cell);
        tile.group.visible = !!values[cell] && (!moving || !forward && !undo);
        tile.group.position.set(p.x, p.y, .24);
        tile.group.scale.setScalar(1);
        if (values[cell]) ink(tile, values[cell]);
      });
      previous = [...values];
      epoch = model.epoch;
      moves = model.moves;
      initialized = true;
    }
    if (!moving) return;
    elapsed = Math.min(moveDuration, elapsed + Math.max(0, dt));
    // Pausing stops visual time, so settle the current move before the loop sleeps.
    if (stage.reducedMotion || model.mode === 'paused') elapsed = moveDuration;
    const travel = ease(elapsed / .18);
    ghosts.forEach(ghost => {
      if (!ghost.group.visible) return;
      ghost.group.position.set(ghost.from.x + (ghost.to.x - ghost.from.x) * travel, ghost.from.y + (ghost.to.y - ghost.from.y) * travel, ghost.from.z + (.24 - ghost.from.z) * travel);
      if (jelly && Math.hypot(ghost.to.x - ghost.from.x, ghost.to.y - ghost.from.y) > .05) {
        const stretch = Math.sin(Math.PI * travel);
        const horizontal = Math.abs(ghost.to.x - ghost.from.x) > Math.abs(ghost.to.y - ghost.from.y);
        ghost.group.scale.set(1 + (horizontal ? .12 : -.08) * stretch, 1 + (horizontal ? -.08 : .12) * stretch, 1 - .20 * stretch);
      }
      ghost.group.visible = elapsed < .18;
    });
    tiles.forEach((tile, cell) => {
      if (!values[cell]) return;
      const isSpawn = !reversing && cell === model.spawned;
      tile.group.visible = elapsed >= (isSpawn ? .23 : .18) || !ghosts.some(ghost => ghost.cell === cell);
      if (isSpawn) {
        tile.group.visible = elapsed >= .23;
        if (jelly) {
          const landing = ease((elapsed - .23) / .06);
          const squash = landing < 1 ? landing : 1 - gelSpring((elapsed - .29) / .10);
          const grow = .55 + .45 * landing;
          tile.group.position.z = .24 + .40 * (1 - landing) - .12 * squash;
          tile.group.scale.set(grow + .11 * squash, grow + .11 * squash, grow - .48 * squash);
          return;
        }
        const arrival = ease((elapsed - .23) / .10);
        tile.group.position.z = .24 + .40 * (1 - arrival);
        tile.group.scale.setScalar(.4 + .6 * arrival);
      } else if (merged.has(cell)) {
        if (jelly) {
          const squash = elapsed < .219 ? ease((elapsed - .18) / .039) : 1 - gelSpring((elapsed - .219) / .171);
          tile.group.position.z = .24 - .11 * squash + Math.max(0, -squash) * .19;
          tile.group.scale.set(1 + .12 * squash, 1 + .12 * squash, 1 - .58 * squash);
          return;
        }
        const press = elapsed < .24 ? ease((elapsed - .18) / .06) : 1 - ease((elapsed - .24) / .09);
        tile.group.position.z = .24 - .075 * press;
        const spread = 1 + .026 * press;
        tile.group.scale.set(spread, spread, 1 - .12 * press);
      }
    });
    if (elapsed >= (reversing ? .18 : moveDuration)) {
      moving = false;
      ghosts.forEach(({ group }) => { group.visible = false; });
      tiles.forEach(({ group }, cell) => { group.visible = !!values[cell]; group.position.z = .24; group.scale.setScalar(1); });
    }
  };
  return Object.assign(draw, {
    active: () => moving,
    inspect: () => ({ active: moving, elapsed, reversing, ghosts: ghosts.filter(ghost => ghost.group.visible).length }),
    bump(input: unknown) {
      const direction = ({ left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] } as Record<string, number[]>)[String(input)];
      if (!direction || stage.reducedMotion) return;
      frame.position.set(direction[0] * .07, direction[1] * .07, 0);
      stage.tween(frame, { x: 0, y: 0 }, 'failure', .18);
    }
  });
}
