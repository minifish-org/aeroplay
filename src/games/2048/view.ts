import { Group, Mesh, SphereGeometry, Vector3 } from 'three';
import { gelRebound, gelSpring } from '../../core/gel';
import type { Stage } from '../../core/stage';
import { INK, printBackdrop } from '../../core/print';
import type { MergeModel, TileChange } from './model';

const point = (cell: number) => ({ x: (cell % 4 - 1.5) * 1.5, y: (1.5 - Math.floor(cell / 4)) * 1.5 });
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const colors = [INK.white, INK.paper, 0xf5c454, 0xe78932, INK.red, 0x952b32, INK.green, INK.blue, INK.purple, 0x372748, INK.black];
const jellyColors = [0x55c3ed, 0xf684c7, 0xffb942, 0x4cd9a3, 0xb989fa, 0xff9078, 0x8d7bed, 0xf07ab4, 0xffa349];
const css = (ink: number) => '#' + ink.toString(16).padStart(6, '0');
type MergeContact = { axis: 'x' | 'y'; offset: number };
const rimDirections = {
  left: { axis: 'x', sign: -1 }, right: { axis: 'x', sign: 1 },
  up: { axis: 'y', sign: 1 }, down: { axis: 'y', sign: -1 }
} as const;
type RimDirection = keyof typeof rimDirections;

function cushionGeometry() {
  const geometry = new SphereGeometry(1, 40, 28);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const side = .66, halfDepth = .36;
  const roundness = .54, dome = .74;
  const gradient = new Vector3();
  const signedPower = (value: number, power: number) => Math.sign(value) * Math.abs(value) ** power;
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
    position.setXYZ(index, side * signedPower(x, roundness), side * signedPower(y, roundness), halfDepth * signedPower(z, dome));
    // The implicit surface gradient keeps reflections smooth between the dome and rolled edges.
    gradient.set(signedPower(x, 2 - roundness) / (side * roundness), signedPower(y, 2 - roundness) / (side * roundness),
      signedPower(z, 2 - dome) / (halfDepth * dome)).normalize();
    normal.setXYZ(index, gradient.x, gradient.y, gradient.z);
  }
  return geometry;
}

export function createView(stage: Stage, model: MergeModel) {
  const jelly = stage.theme === 'jelly';
  const slideDuration = jelly ? .15 : .165;
  const mergeTime = jelly ? .24 : .23;
  const spawnTime = jelly ? .255 : .23;
  const moveDuration = jelly ? .4 : .33;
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
  const rims = (Object.keys(rimDirections) as RimDirection[]).map(direction => {
    const { axis, sign } = rimDirections[direction];
    const width = jelly ? .14 : .025;
    const edge = stage.box(axis === 'x' ? width : 6.12, axis === 'y' ? width : 6.12,
      jelly ? .16 : .025, jelly ? 0xbe92e5 : INK.black, jelly ? .048 : .003);
    if (jelly) edge.material = stage.gelMaterial(0xbe92e5);
    edge.position.set(axis === 'x' ? sign * 3.06 : 0, axis === 'y' ? sign * 3.06 : 0, jelly ? .068 : .025);
    frame.add(edge);
    return { edge, axis, sign, direction, rest: edge.position[axis] };
  });
  const rimTime = jelly ? .34 : .18;
  let rimHit: { rail: typeof rims[number]; age: number } | null = null;
  stage.gridBounds(4, 4, 6, 6);
  const cushion = jelly ? cushionGeometry() : null;

  function plate() {
    const group = new Group();
    const material = stage.material(INK.paper, 0, 'ceramic');
    const face = cushion ? new Mesh(cushion, material) : stage.box(1.34, 1.34, .35, INK.paper, .045);
    face.material = material;
    face.castShadow = face.receiveShadow = true;
    face.position.z = cushion ? .09 : 0;
    const edge = stage.box(jelly ? 1.17 : 1.345, jelly ? 1.17 : 1.345, .035, jelly ? 0xfaf0ff : INK.black, .012);
    edge.position.z = -.145;
    const label = stage.label('', 1.15, css(INK.black), .82);
    label.position.set(0, .005, cushion ? .46 : .183);
    group.add(edge, face, label);
    frame.add(group);
    return { group, face, label, value: 0 };
  }
  function ink(tile: ReturnType<typeof plate>, value: number) {
    tile.value = value;
    const palette = jelly ? jellyColors : colors;
    const color = palette[Math.min(palette.length - 1, Math.max(0, Math.log2(value) - 1))];
    tile.face.material = stage.material(color, 0, 'ceramic');
    const lightText = !jelly && value >= 32;
    const textColor = css(lightText ? INK.white : INK.black);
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
    return { ...tile, from: { x: 0, y: 0, z: .24 }, to: point(0), cell: -1, contact: null as MergeContact | null };
  });
  let signature = '', epoch = model.epoch, moves = model.moves, elapsed = 1, moving = false, reversing = false;
  let previous = [...model.grid.flat()], lastChanges: TileChange[] = [], initialized = false;
  const merged = new Set<number>();

  function drawRim(dt: number) {
    if (!rimHit) return;
    rimHit.age = stage.reducedMotion || model.mode === 'paused' ? rimTime : Math.min(rimTime, rimHit.age + dt);
    const { rail, age } = rimHit;
    const t = age / rimTime;
    const bounce = t === 1 ? 0 : jelly ? gelRebound(t) : Math.sin(Math.PI * t) * (1 - t);
    rail.edge.position[rail.axis] = rail.rest + rail.sign * bounce * (jelly ? .19 : .065);
    rail.edge.scale[rail.axis] = 1 - bounce * (jelly ? .61 : .25);
    rail.edge.scale.z = 1 + bounce * (jelly ? .72 : .18);
    if (jelly) frame.position[rail.axis] = rail.sign * .035 * bounce;
    if (t === 1) rimHit = null;
  }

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
    drawRim(Math.max(0, dt));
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
      ghosts.forEach(ghost => { ghost.group.visible = false; ghost.cell = -1; });
      let count = 0;
      const source = (cell: number, target: number, value: number, contact: MergeContact | null = null) => {
        const ghost = ghosts[count++];
        if (!ghost) return;
        ghost.cell = target;
        ghost.from = { x: anchors[cell].x, y: anchors[cell].y, z: anchors[cell].z };
        ghost.to = point(target);
        ghost.contact = contact;
        if (contact) ghost.to[contact.axis] += contact.offset;
        ink(ghost, value);
        ghost.group.visible = true;
        ghost.group.scale.setScalar(1);
        ghost.group.position.set(ghost.from.x, ghost.from.y, ghost.from.z);
      };
      if (moving && forward) {
        for (const change of model.changes) {
          if (change.merged) merged.add(change.target);
          const first = point(change.sources[0]);
          const last = point(change.sources[change.sources.length - 1]);
          const axis = first.x !== last.x ? 'x' : 'y';
          change.sources.forEach((origin, index) => {
            // Keep both numbered plates separate as the approaching sources touch.
            const offset = index === 0 ? 0 : Math.sign(last[axis] - first[axis]) * 1.34;
            source(origin, change.target, change.merged ? change.value / 2 : change.value,
              change.merged ? { axis, offset } : null);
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
    const travel = ease(elapsed / slideDuration);
    ghosts.forEach(ghost => {
      if (!ghost.group.visible) return;
      const { contact, group } = ghost;
      if (elapsed >= (contact ? mergeTime : slideDuration)) {
        group.visible = false;
        return;
      }
      if (contact && elapsed >= slideDuration) {
        const progress = (elapsed - slideDuration) / (mergeTime - slideDuration);
        const squash = Math.sin(Math.PI * progress);
        const compression = 1 - .97 * ease(progress);
        const cross = compression * (1 + (jelly ? .72 : .14) * squash);
        const depth = compression * (1 - (jelly ? .48 : .13) * squash);
        const target = point(ghost.cell);
        target[contact.axis] += contact.offset * compression;
        group.position.set(target.x, target.y, .24 - (jelly ? .15 : .10) * (1 - depth));
        group.scale.set(contact.axis === 'x' ? compression : cross, contact.axis === 'y' ? compression : cross, depth);
        return;
      }
      ghost.group.position.set(ghost.from.x + (ghost.to.x - ghost.from.x) * travel, ghost.from.y + (ghost.to.y - ghost.from.y) * travel, ghost.from.z + (.24 - ghost.from.z) * travel);
      if (jelly && Math.hypot(ghost.to.x - ghost.from.x, ghost.to.y - ghost.from.y) > .05) {
        const stretch = Math.sin(Math.PI * travel);
        const horizontal = Math.abs(ghost.to.x - ghost.from.x) > Math.abs(ghost.to.y - ghost.from.y);
        group.scale.set(1 + (horizontal ? .32 : -.14) * stretch, 1 + (horizontal ? -.14 : .32) * stretch, 1 - .30 * stretch);
      }
    });
    tiles.forEach((tile, cell) => {
      if (!values[cell]) return;
      const isSpawn = !reversing && cell === model.spawned;
      const isMerge = merged.has(cell);
      tile.group.visible = elapsed >= (isMerge ? mergeTime : slideDuration) || !ghosts.some(ghost => ghost.cell === cell);
      if (isSpawn) {
        tile.group.visible = elapsed >= spawnTime;
        if (jelly) {
          const landing = ease((elapsed - spawnTime) / .06);
          const squash = landing < 1 ? landing : 1 - gelSpring((elapsed - spawnTime - .06) / (moveDuration - spawnTime - .06));
          const grow = .55 + .45 * landing;
          tile.group.position.z = .24 + .40 * (1 - landing) - .12 * squash;
          tile.group.scale.set(grow + .11 * squash, grow + .11 * squash, grow - .48 * squash);
          return;
        }
        const arrival = ease((elapsed - spawnTime) / (moveDuration - spawnTime));
        tile.group.position.z = .24 + .40 * (1 - arrival);
        tile.group.scale.setScalar(.4 + .6 * arrival);
      } else if (isMerge && tile.group.visible) {
        const progress = (elapsed - mergeTime) / (moveDuration - mergeTime);
        if (jelly) {
          const rise = gelSpring(progress);
          const squash = gelRebound(progress);
          const size = .51 + .49 * rise;
          const width = size + .23 * squash;
          const depth = size - .58 * squash;
          tile.group.position.z = .24 + .23 * (depth - 1) + .62 * Math.max(0, rise - 1);
          tile.group.scale.set(width, width, depth);
          return;
        }
        const press = 1 - ease(progress);
        tile.group.position.z = .24 - .045 * press;
        tile.group.scale.set(1 - .16 * press, 1 - .16 * press, 1 - .24 * press);
      }
    });
    if (elapsed >= (reversing ? slideDuration : moveDuration)) {
      moving = false;
      ghosts.forEach(({ group }) => { group.visible = false; });
      tiles.forEach(({ group }, cell) => { group.visible = !!values[cell]; group.position.z = .24; group.scale.setScalar(1); });
    }
  };
  return Object.assign(draw, {
    active: () => moving || rimHit !== null,
    inspect: () => ({ active: moving, elapsed, reversing, ghosts: ghosts.filter(ghost => ghost.group.visible).length,
      rimImpact: rimHit ? { side: rimHit.rail.direction, offset: rimHit.rail.edge.position[rimHit.rail.axis] - rimHit.rail.rest } : null }),
    bump(input: unknown) {
      const rail = rims.find(rail => rail.direction === input);
      if (!rail || stage.reducedMotion) return;
      if (rimHit) drawRim(rimTime);
      rimHit = { rail, age: 0 };
      if (!jelly) {
        frame.position.set(0, 0, 0);
        frame.position[rail.axis] = rail.sign * .07;
        stage.tween(frame, { x: 0, y: 0 }, 'failure', rimTime);
      }
    }
  });
}
