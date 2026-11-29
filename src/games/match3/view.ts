import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, Shape, SphereGeometry } from 'three';
import { gelSpring } from '../../core/gel';
import type { Stage } from '../../core/stage';
import { INK, printBackdrop } from '../../core/print';
import type { Match3Model } from './model';

const colors = [INK.red, INK.yellow, INK.blue, INK.green, INK.purple];
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function createMatch3View(stage: Stage, model: Match3Model) {
  const jelly = stage.theme === 'jelly';
  const highlightDuration = jelly ? .24 : .12;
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
      geometry.scale(1, 1, .57);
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
      const depth = jelly ? .18 : .26;
      geometry = new ExtrudeGeometry(shape, {
        depth, bevelEnabled: true, bevelSize: jelly ? .08 : .025, bevelThickness: jelly ? .11 : .02,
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
    gem.position.set(x, y, .23);
    stage.content.add(gem);
    const mark = new Group();
    for (const [dx, dy, w, h] of [[0, .45, .90, .022], [0, -.45, .90, .022], [-.45, 0, .022, .90], [.45, 0, .022, .90]]) {
      const edge = stage.box(jelly && w < .1 ? .042 : w, jelly && h < .1 ? .042 : h, .014, INK.paper, .002);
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
  let score = model.score, popupUntil = 0, popupAt = 0, popupY = 0, time = 0, epoch = model.epoch;
  let swap: Match3Model['swap'] = null;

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
      cells.forEach(cell => {
        const { gem, mark, point, x, y } = cell;
        const value = model.grid[point.y][point.x], selected = model.selected?.x === point.x && model.selected?.y === point.y;
        const hinted = model.hinted.some(hint => hint.x === point.x && hint.y === point.y);
        const swapped = swap && (swap.a.x === point.x && swap.a.y === point.y ? swap.b : swap.b.x === point.x && swap.b.y === point.y ? swap.a : null);
        const age = swap ? Math.max(0, model.clock - swap.at) : 1;
        const rejected = !!(swap && !swap.accepted && age < .28 && swapped);
        const clearing = model.phase === 'clearing' && model.matching.some(match => match.x === point.x && match.y === point.y);
        const highlight = Number(selected || hinted);
        if (highlight !== cell.to) { cell.from = cell.highlight; cell.to = highlight; cell.age = 0; }
        cell.age = stage.reducedMotion ? 1 : Math.min(1, cell.age + Math.max(0, dt));
        cell.highlight = cell.from + (cell.to - cell.from) * ease(cell.age / .12);
        mark.visible = rejected || selected || hinted || clearing;
        mark.children.forEach(edge => { (edge as Mesh).material = stage.material(rejected ? INK.red : selected ? INK.yellow : INK.paper); });
        gem.visible = value >= 0;
        if (value >= 0) { gem.geometry = templates[value].geometry; gem.material = templates[value].material; }
        gem.position.set(x, y, .23 + .035 * cell.highlight);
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
          gem.position.set(x + (swapped.x - point.x) * offset, y - (swapped.y - point.y) * offset, .23 + lift * (first ? .24 : .12));
          gem.rotation.x = lift * (first ? 1 : -1) * (jelly ? .31 : .06);
          if (jelly) {
            const horizontal = swapped.x !== point.x;
            gem.scale.set(1 + (horizontal ? .24 : -.14) * lift, 1 + (horizontal ? -.14 : .24) * lift, 1 - .30 * lift);
          }
        }
        if (clearing) {
          // The first clear follows its 160 ms swap; cascades retain the model's 180 ms phase.
          const duration = model.chain === 1 ? .28 : .18;
          const progress = stage.reducedMotion ? 1 : ease((duration - model.timer - (duration - .12)) / .12);
          gem.scale.multiplyScalar(Math.max(.04, 1 - progress * .92));
          gem.position.z -= progress * .12;
          if (jelly) {
            const ripple = Math.sin(Math.PI * progress);
            gem.scale.x *= 1 + .55 * ripple;
            gem.scale.y *= 1 + .55 * ripple;
            gem.scale.z *= 1 - .57 * ripple;
          }
        } else if (model.phase === 'falling') {
          const fall = model.falls.find(move => move.x === point.x && move.to === point.y);
          if (fall && !stage.reducedMotion) {
            const progress = clamp((.24 - model.timer) / .24), landing = ease(progress);
            gem.position.y = (3.5 - fall.from) + (fall.from - fall.to) * landing;
            gem.position.z = .23 + (fall.isNew ? .42 * (1 - landing) : .04 * Math.sin(progress * Math.PI));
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
    inspect: () => ({ time, popup: popup.visible, swapAge: model.swap ? model.clock - model.swap.at : null })
  };
}
