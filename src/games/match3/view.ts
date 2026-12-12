import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, Shape, SphereGeometry, type Material } from 'three';
import { gelSpring } from '../../core/gel';
import type { Stage } from '../../core/stage';
import { INK, printBackdrop } from '../../core/print';
import type { Match3Model } from './model';

const colors = [INK.red, INK.yellow, INK.blue, INK.green, INK.purple];
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const burstAt = .38;
const emptyAt = .90;
const fragmentLimit = 48;

function makeFragments(stage: Stage, jelly: boolean, material: Material) {
  let geometry;
  if (jelly) {
    geometry = new SphereGeometry(1, 14, 10);
  } else {
    const shard = new Shape();
    shard.moveTo(-.94, -.43);
    shard.lineTo(.96, -.28);
    shard.lineTo(.43, .66);
    shard.lineTo(-.26, .34);
    shard.closePath();
    geometry = new ExtrudeGeometry(shard, { depth: .34, bevelEnabled: false });
    geometry.translate(0, 0, -.17);
  }
  const fragments = new Group();
  fragments.name = 'Match elimination';
  stage.content.add(fragments);
  return Array.from({ length: fragmentLimit }, () => {
    const mesh = new Mesh(geometry, material);
    mesh.visible = false;
    fragments.add(mesh);
    return mesh;
  });
}

export function createMatch3View(stage: Stage, model: Match3Model, cursor: () => number) {
  const jelly = stage.theme === 'jelly';
  const highlightDuration = jelly ? .24 : .12;
  const gemHeight = jelly ? .26 : .23;
  stage.framing('board', 8.35, 8.35);
  stage.relief(jelly ? 29 : 35);
  printBackdrop(stage, 'pattern');
  const base = stage.box(8.3, 8.3, .48, jelly ? 0x9978d1 : INK.black, jelly ? .18 : .045);
  base.position.z = -.37;
  const panel = stage.box(8.22, 8.22, .13, jelly ? 0xb3a0e5 : INK.black, .025);
  panel.position.z = -.065;
  stage.content.add(base, panel);
  stage.gridBounds(8, 8, 8, 8);
  const templates = colors.map((color, index) => {
    let geometry;
    if (jelly && index === 0) {
      geometry = new SphereGeometry(.43, 40, 24);
      geometry.scale(1, 1, .75);
    } else if (index === 0) {
      geometry = new CylinderGeometry(.38, .38, .26, 40);
      geometry.rotateX(Math.PI / 2);
    } else {
      const shape = new Shape();
      const points = index === 1 ? [[0, -.43], [.40, .32], [-.40, .32]]
        : index === 2 ? [[0, -.43], [.40, 0], [0, .43], [-.40, 0]]
        : index === 3 ? [[-.13, -.40], [.13, -.40], [.13, -.13], [.40, -.13], [.40, .13], [.13, .13], [.13, .40], [-.13, .40], [-.13, .13], [-.40, .13], [-.40, -.13], [-.13, -.13]]
        : [[-.35, -.35], [.35, -.35], [.35, .35], [-.35, .35]];
      if (jelly) {
        points.forEach(([x, y], index) => {
          const previous = points[(index + points.length - 1) % points.length];
          const next = points[(index + 1) % points.length];
          const corner = (position: number, neighbor: number) => (position * .73 + neighbor * .27) * .88;
          const startX = corner(x, previous[0]), startY = corner(y, previous[1]);
          if (index === 0) shape.moveTo(startX, startY);
          else shape.lineTo(startX, startY);
          shape.quadraticCurveTo(x * .88, y * .88, corner(x, next[0]), corner(y, next[1]));
        });
      } else {
        points.forEach(([x, y], point) => { if (point) shape.lineTo(x, y); else shape.moveTo(x, y); });
      }
      shape.closePath();
      const depth = jelly ? .23 : .26;
      geometry = new ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelSize: jelly ? .08 : .025, bevelThickness: jelly ? .145 : .02,
        bevelSegments: jelly ? 6 : 2, curveSegments: jelly ? 7 : 12, steps: 1
      });
      geometry.translate(0, 0, -depth / 2);
    }
    const gem = new Mesh(geometry, stage.material(color, 0, 'ceramic'));
    gem.visible = false;
    gem.castShadow = !jelly;
    gem.receiveShadow = true;
    stage.content.add(gem);
    return gem;
  });
  const cells = Array.from({ length: 64 }, (_, index) => {
    const point = { x: index % 8, y: Math.floor(index / 8) }, x = point.x - 3.5, y = 3.5 - point.y;
    const socketColor = jelly ? ((point.x + point.y) % 2 ? 0xddd7f6 : 0xe9d9f5) : 0x263134;
    const socket = stage.tile(x, y, .95, .95, socketColor, jelly ? .10 : .045, point);
    socket.position.z = .035;
    const gem = templates[model.grid[point.y][point.x]].clone();
    gem.visible = true;
    gem.userData.input = point;
    gem.position.set(x, y, gemHeight);
    stage.content.add(gem);
    const mark = new Group();
    for (const [dx, dy, w, h] of [[0, .45, .95, .05], [0, -.45, .95, .05], [-.45, 0, .05, .95], [.45, 0, .05, .95]]) {
      const edge = stage.box(w, h, .014, INK.paper, .002);
      edge.position.set(dx, dy, jelly ? .066 : .035);
      mark.add(edge);
    }
    mark.visible = false;
    socket.add(mark);
    return { socket, gem, mark, x, y, point, highlight: 0, from: 0, to: 0, age: 1 };
  });
  const popup = stage.label('', 2.8, '#' + INK.paper.toString(16), .55);
  const popupPlate = stage.box(2.85, .58, .012, INK.black, .005);
  popupPlate.position.z = -.018;
  popup.add(popupPlate);
  popup.visible = false;
  const fragmentColors = jelly ? colors : [...colors, INK.paper];
  const fragmentMaterials = stage.reducedMotion ? [] : fragmentColors.map(color => jelly
    ? stage.gelMaterial(color) : stage.material(color, 0, 'paint'));
  const fragments = fragmentMaterials.length ? makeFragments(stage, jelly, fragmentMaterials[0]) : [];
  let score = model.score, popupUntil = 0, popupAt = 0, popupY = 0, time = 0, epoch = model.epoch;
  let swap: Match3Model['swap'] = null;

  function scatter(progress: number) {
    const active = progress >= burstAt && progress < emptyAt && model.matching.length > 0;
    const total = active ? Math.min(fragments.length, model.matching.length * (jelly ? 7 : 6)) : 0;
    const burst = clamp((progress - burstAt) / (emptyAt - burstAt));
    const fade = 1 - ease((burst - .54) / .46);
    for (const [index, mesh] of fragments.entries()) {
      mesh.visible = index < total;
      if (!mesh.visible) continue;
      // Give each matched gem its first fragment before adding secondary debris.
      const point = model.matching[index % model.matching.length];
      const part = Math.floor(index / model.matching.length);
      const value = model.grid[point.y][point.x];
      const spin = (point.x + point.y * 8) * 1.47 + part * 2.4;
      const spread = .19 + (1 - (1 - burst) ** 2) * (.42 + (part % 3) * .13);
      const lift = .41 * Math.sin(Math.PI * burst) + .18 * (1 - burst);
      const size = (.17 - (part % 3) * .024) * fade;
      mesh.material = fragmentMaterials[jelly || part % 3 !== 1 ? value : colors.length];
      mesh.position.set(point.x - 3.5 + Math.cos(spin) * spread, 3.5 - point.y + Math.sin(spin) * spread - .12 * burst ** 2, .23 + lift);
      if (jelly) {
        const stretch = 1 + .58 * (1 - burst);
        mesh.scale.set(size * stretch, size * .8, size * .85);
        mesh.rotation.set(0, .35 * burst, spin);
      } else {
        mesh.scale.set(size * 1.36, size * (part % 2 ? .42 : 1), size * .70);
        mesh.rotation.set(spin + burst * 4.2, burst * (part % 2 ? -5 : 5), spin + burst * 3.3);
      }
    }
  }

  return {
    draw(dt = 0) {
      time += Math.max(0, dt);
      if (stage.reducedMotion)
        for (let count = 0; count < 128 && ['clearing', 'falling'].includes(model.phase); count++) model.step(.4);
      if (epoch !== model.epoch || model.score < score) {
        popupUntil = 0;
        epoch = model.epoch;
      }
      if (model.swap !== swap) {
        swap = model.swap;
        popupUntil = 0;
        if (swap && !swap.accepted) {
          stage.text(popup, 'No match');
          popup.position.set(Math.max(-2.2, Math.min(2.2, (swap.a.x + swap.b.x) / 2 - 3.5)), Math.max(-3.2, Math.min(3.2, 3.5 - (swap.a.y + swap.b.y) / 2)), .9);
          popupAt = time;
          popupY = popup.position.y;
          popupUntil = time + .28;
        }
      }
      if (model.score > score) {
        stage.text(popup, `+${model.score - score}${model.chain > 1 ? ' · ×' + model.chain : ''}`);
        const center = model.matching[0] ?? { x: 3, y: 3 };
        popup.position.set(Math.max(-2.2, Math.min(2.2, center.x - 3.5)), Math.max(-3.2, Math.min(3.2, 3.5 - center.y)), .9);
        popupAt = time;
        popupY = popup.position.y;
        popupUntil = time + .32;
      }
      popup.visible = !stage.reducedMotion && model.mode === 'playing' && time < popupUntil;
      if (popup.visible) popup.position.y = popupY + .30 * ease((time - popupAt) / .32);
      score = model.score;
      // The accepted swap occupies the start of the first clear. Later chains
      // can begin compressing their settled gems as soon as the refill lands.
      const clearProgress = model.phase === 'clearing'
        ? clamp((.18 - model.timer) / .18)
        : -1;
      scatter(clearProgress);
      cells.forEach(cell => {
        const { gem, mark, point, x, y } = cell;
        const value = model.grid[point.y][point.x], selected = model.selected?.x === point.x && model.selected?.y === point.y;
        const hinted = model.hinted.some(hint => hint.x === point.x && hint.y === point.y);
        const swapped = swap && (swap.a.x === point.x && swap.a.y === point.y ? swap.b : swap.b.x === point.x && swap.b.y === point.y ? swap.a : null);
        const age = swap ? Math.max(0, model.clock - swap.at) : 1;
        const rejected = !!(swap && !swap.accepted && age < .28 && swapped);
        const clearing = clearProgress >= 0 && model.matching.some(match => match.x === point.x && match.y === point.y);
        const focused = cursor() === point.y * 8 + point.x;
        const highlight = Number(selected || hinted || focused);
        if (highlight !== cell.to) { cell.from = cell.highlight; cell.to = highlight; cell.age = 0; }
        cell.age = stage.reducedMotion ? 1 : Math.min(1, cell.age + Math.max(0, dt));
        cell.highlight = cell.from + (cell.to - cell.from) * ease(cell.age / .12);
        mark.visible = focused || rejected || selected || hinted || (clearing && clearProgress < burstAt);
        if (mark.visible) {
          const ink = rejected ? INK.red : selected ? INK.yellow : focused ? (jelly ? 0x6821af : 0x40f7ed) : INK.paper;
          const material = stage.material(ink);
          mark.children.forEach(edge => { (edge as Mesh).material = material; });
        }
        gem.visible = value >= 0;
        if (value >= 0) { gem.geometry = templates[value].geometry; gem.material = templates[value].material; }
        gem.position.set(x, y, gemHeight + .035 * cell.highlight);
        gem.scale.setScalar(1 + .025 * cell.highlight);
        if (jelly && cell.age < highlightDuration) {
          const squash = (1 - gelSpring(cell.age / highlightDuration)) * (highlight ? 1 : -.4);
          gem.scale.set(1 + .08 * squash, 1 + .08 * squash, 1 - .43 * squash);
          gem.position.z += .15 * Math.max(0, -squash);
        }
        gem.rotation.set(0, 0, 0);
        if (swapped && age < (swap!.accepted ? .16 : .28) && !stage.reducedMotion) {
          const progress = swap!.accepted ? ease(age / .16) : age < .12 ? ease(age / .12) : 1 - ease((age - .12) / .16);
          const offset = swap!.accepted ? 1 - progress : progress * .32;
          const lift = Math.sin(progress * Math.PI);
          const first = swap!.a.x === point.x && swap!.a.y === point.y;
          gem.position.set(x + (swapped.x - point.x) * offset, y - (swapped.y - point.y) * offset, gemHeight + lift * (first ? .24 : .12));
          gem.rotation.x = lift * (first ? 1 : -1) * (jelly ? .31 : .06);
          if (jelly) {
            const horizontal = swapped.x !== point.x;
            gem.scale.set(1 + (horizontal ? .24 : -.14) * lift, 1 + (horizontal ? -.14 : .24) * lift, 1 - .30 * lift);
          }
        }
        if (clearing) {
          gem.visible = clearProgress < burstAt;
          const pressure = clamp(clearProgress / burstAt);
          if (gem.visible && jelly) {
            const bulge = Math.sin(Math.PI * pressure);
            const pinch = ease((pressure - .59) / .41);
            gem.scale.x *= 1 + .15 * bulge + .18 * pinch;
            gem.scale.y *= 1 - .10 * bulge + .15 * pinch;
            gem.scale.z *= 1 + .74 * bulge - .68 * pinch;
            gem.position.z += .18 * bulge + .05 * pinch;
            gem.rotation.y += ((point.x + point.y) % 2 ? -1 : 1) * .23 * bulge;
          } else if (gem.visible) {
            const snap = ease(pressure);
            const direction = (point.x + point.y) % 2 ? -1 : 1;
            gem.position.z += .19 * snap;
            gem.rotation.z = direction * .19 * snap;
            gem.rotation.y = direction * .12 * snap;
            gem.scale.multiplyScalar(1 - .18 * snap);
          }
        } else if (model.phase === 'falling') {
          const fall = model.falls.find(move => move.x === point.x && move.to === point.y);
          if (fall && !stage.reducedMotion) {
            const progress = clamp((.24 - model.timer) / .24), landing = ease(progress);
            gem.position.y = (3.5 - fall.from) + (fall.from - fall.to) * landing;
            gem.position.z = gemHeight + (fall.isNew ? .42 * (1 - landing) : .04 * Math.sin(progress * Math.PI));
            gem.scale.z = 1 - .08 * Math.sin(progress * Math.PI);
            if (jelly) {
              const contact = progress < .73 ? ease((progress - .57) / .16) : 1 - gelSpring((progress - .73) / .27);
              const stretch = Math.sin(Math.PI * progress);
              gem.scale.set(1 - .12 * stretch + .20 * contact, 1 + .15 * stretch - .23 * contact, 1 - .43 * contact);
              gem.position.z += Math.max(0, -contact) * .14 - Math.max(0, contact) * .045;
            }
          }
        }
      });
    },
    active: () => !stage.reducedMotion && (time < popupUntil || !!model.swap && model.clock - model.swap.at < (model.swap.accepted ? .16 : .28) || cells.some(cell => cell.age < highlightDuration)),
    inspect: () => ({
      time, cursor: cursor(), popup: popup.visible, swapAge: model.swap ? model.clock - model.swap.at : null,
      fragments: fragments.filter(piece => piece.visible).length
    })
  };
}
