import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, Path, Shape, TorusGeometry } from 'three';
import type { Stage } from '../../core/stage';
import { gelDrop, gelRebound } from '../../core/gel';
import { INK, printBackdrop } from '../../core/print';
import { FLIGHT, type FlappyModel } from './model';

const unit = 50;
const worldX = (x: number) => (x - FLIGHT.width / 2) / unit;
const worldY = (y: number) => (FLIGHT.height / 2 - y) / unit;

export function createFlappyView(stage: Stage, model: FlappyModel) {
  const jelly = stage.theme === 'jelly';
  stage.framing('board', 5.2, 10, { x: worldX(FLIGHT.birdX), screen: .25 });
  stage.relief(9);
  printBackdrop(stage, 'wind');
  const relief = (shape: Shape, color: number, parent: Group, depth = .24, side: number = INK.black) => {
    const bevel = Math.min(.012, depth / 4);
    const mesh = new Mesh(new ExtrudeGeometry(shape, { depth, bevelEnabled: depth > .025, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 14 }), [stage.material(color, 0, 'paper'), stage.material(side, 0, 'paper')]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const polygon = (points: number[][], color: number, parent: Group, depth = .24) => {
    const shape = new Shape();
    points.forEach(([x, y], index) => index ? shape.lineTo(x, y) : shape.moveTo(x, y));
    shape.closePath();
    return relief(shape, color, parent, depth);
  };
  const block = (width: number, height: number, depth: number, color: number, parent: Group, x = 0, y = 0, z = 0) => {
    const mesh = stage.box(width, height, depth, color, Math.min(.018, depth / 5));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const folded = (vertices: number[][], faces: number[][], colors: number[], parent: Group) => {
    const positions: number[] = [], inks: number[] = [];
    faces.forEach((face, index) => {
      const color = new Color(stage.color(colors[index % colors.length]));
      face.forEach(vertex => { positions.push(...vertices[vertex]); inks.push(color.r, color.g, color.b); });
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(inks, 3));
    geometry.computeVertexNormals();
    const material = stage.material(0xffffff, 0, 'paint').clone();
    material.vertexColors = true;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  };
  const drop = (parent: Group, color: number, x: number, y: number, z: number, width: number, height: number, depth: number) => {
    const mesh = gelDrop(stage, parent, color, 1, x, y, z);
    mesh.scale.set(width, height, depth);
    return mesh;
  };
  const wingPlate = (points: number[][], color: number, parent: Group, y = .05, depth = .07) => {
    const plate = polygon(points, color, parent, depth);
    plate.rotation.x = Math.PI / 2;
    plate.position.y = y;
    plate.material = [stage.material(color, 0, 'paint'), stage.material(0x8a2925, 0, 'paint')];
  };

  const scenery = new Group();
  stage.content.add(scenery);
  const disc = new Shape();
  disc.absarc(0, 0, 1.35, 0, Math.PI * 2, false);
  const sun = jelly ? drop(scenery, 0xffa85e, 0, 0, 0, 1.38, 1.38, .36) : relief(disc, INK.red, scenery, .065, INK.red);
  sun.position.set(-2.6, 3.25, -.58);
  if (!jelly) {
    const horizon = polygon([[-24, -4.48], [-24, -3.8], [-12, -3.7], [-6, -3.95], [2, -3.65], [9, -3.85], [24, -3.5], [24, -4.48]], 0x163f65, scenery);
    horizon.position.z = -.55;
  }
  const coast = new Group();
  scenery.add(coast);
  coast.position.set(0, -4.17, -.48);
  if (jelly) {
    [0x9e7bdc, 0xf18abd, 0x5fc8da, 0xb197ee, 0xffbd80, 0x81d9bb, 0xdba7ee].forEach((color, index) =>
      drop(coast, color, -2.65 + index * .81, .08, -.26 - index % 3 * .1, .55 + index % 2 * .1, .58 + index % 3 * .28, .38));
  } else {
    for (let index = 0; index < 6; index++) {
      const height = .65 + index * .19;
      block(.63, height, .38, index % 2 ? INK.black : INK.paper, coast, -2.25 + index * .6, height / 2, -.04);
    }
    const arches = new Shape();
    arches.moveTo(-3, 0); arches.lineTo(3, 0); arches.lineTo(3, 1.05); arches.lineTo(-3, 1.05); arches.closePath();
    for (let index = 0; index < 7; index++) {
      const x = -2.55 + index * .85, hole = new Path();
      hole.moveTo(x - .24, .06); hole.lineTo(x - .24, .46); hole.absarc(x, .46, .24, Math.PI, 0, true); hole.lineTo(x + .24, .06); hole.closePath();
      arches.holes.push(hole);
    }
    relief(arches, INK.paper, coast, .27).position.z = .13;
  }
  type Curve = [number, number, number, number, number, number];
  const crests: Curve[][] = [
    [[-4.8, .85, -3.95, 1.05, -3.5, .45], [-3.5, 1.8, -2.05, 1.95, -1.6, .7], [-.9, 1.4, .2, 1.15, .3, .4], [1.15, 1.02, 2.3, .55, 2.6, -.08], [3.4, .2, 4.2, -.25, 5, -.6]],
    [[-3.9, .05, -3.15, .4, -2.9, -.02], [-3.05, .88, -1.9, 1.12, -1.45, .35], [-1.05, 1.68, .65, 1.7, 1.05, .65], [1.55, 1.04, 2.35, .56, 2.48, .08], [3.2, .48, 4.1, -.05, 5, -.55]],
    [[-4.5, .62, -3.45, .55, -3.1, .08], [-2.85, 1.24, -1.3, 1.4, -.95, .45], [-.15, 1.05, .8, .68, .95, .12], [1.7, .62, 2.9, .42, 3.2, -.05], [3.8, .25, 4.6, -.15, 5, -.4]]
  ];
  const clouds = crests.map((curves, index) => {
    const cloud = new Group(), silhouette = new Shape();
    if (jelly) {
      const color = [0xe8a6e3, 0x9edaf4, 0xc8adf7][index];
      for (let bubble = 0; bubble < 4; bubble++) {
        const mesh = drop(cloud, color, (bubble - 1.5) * .9, Math.sin(bubble) * .2, -.38 - bubble % 2 * .16,
          .60 + bubble % 3 * .18, .36 + bubble % 3 * .12, .28);
        mesh.castShadow = false;
      }
      scenery.add(cloud);
      return cloud;
    }
    silhouette.moveTo(-5, -1.1);
    silhouette.lineTo(-5, -.5);
    curves.forEach(curve => silhouette.bezierCurveTo(...curve));
    silhouette.lineTo(5, -1.1);
    silhouette.closePath();
    relief(silhouette, INK.paper, cloud, .32, 0xa8b8bd);
    // Separate, tapering gouges follow the bank instead of nesting one cloud icon.
    for (let line = 0; line < 4; line++) {
      const inset = .13 + line * .12, start = [-4.65 + line * .2, -.5 - inset];
      const cuts: Curve[] = curves.map((curve, segment) => [
        curve[0] * .9, curve[1] - inset - segment * .025,
        curve[2] * .9, curve[3] - inset - segment * .025,
        curve[4] * .9, curve[5] - inset - segment * .025
      ]);
      const gouge = new Shape(), thickness = .025 + line * .004;
      gouge.moveTo(start[0], start[1]);
      cuts.forEach(curve => gouge.bezierCurveTo(...curve));
      const end = cuts[cuts.length - 1];
      gouge.lineTo(end[4], end[5] - thickness);
      for (let segment = cuts.length - 1; segment >= 0; segment--) {
        const curve = cuts[segment], previous = segment ? cuts[segment - 1].slice(4) : start;
        gouge.bezierCurveTo(curve[2], curve[3] - thickness, curve[0], curve[1] - thickness, previous[0], previous[1] - thickness);
      }
      gouge.closePath();
      relief(gouge, 0x728eaa, cloud, .009, 0x728eaa).position.z = .35;
    }
    cloud.scale.set(index === 2 ? .9 : 1, index === 2 ? -.72 : index === 1 ? .86 : 1, 1);
    cloud.position.z = -.53 + index * .025;
    scenery.add(cloud);
    return cloud;
  });
  const wind = Array.from({ length: 7 }, (_, index) => {
    const y = 2.5 - index * .8;
    const line = jelly ? drop(scenery, 0xd7b8ef, 0, y, -.6, .26 + index % 3 * .19, .025, .023)
      : block(2.2 + index % 3, .018, .012, INK.paper, scenery, 0, y, -.12);
    line.rotation.z = .12;
    line.castShadow = false;
    return line;
  });
  function boundary(y: number, direction: -1 | 1, bodyHeight: number, color: number) {
    const group = new Group();
    group.position.y = worldY(y);
    stage.content.add(group);
    const strip = (height: number, thickness: number, z: number, ink: number, gel: boolean) => {
      const geometry = new BoxGeometry(40, height, thickness, 160, 1, 1);
      const material = gel ? stage.gelMaterial(ink) : stage.material(ink);
      const mesh = new Mesh(geometry, material);
      mesh.position.set(0, direction * height / 2, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      const positions = geometry.getAttribute('position');
      return { mesh, geometry, positions, rest: new Float32Array(positions.array) };
    };
    return { group, direction, deformed: false, strips: [
      strip(bodyHeight, .3, .25, color, jelly),
      strip(.045, .025, .42, jelly ? 0xffd6f2 : INK.paper, false)
    ] };
  }
  const ground = boundary(FLIGHT.ground, -1, .5, jelly ? 0xab72ea : INK.black);
  const ceiling = boundary(0, 1, .38, jelly ? 0xb87fe6 : INK.black);
  ceiling.group.visible = jelly;
  function poseBoundary(surface: ReturnType<typeof boundary>, pulse: number) {
    if (!surface.deformed && pulse === 0) return;
    surface.deformed = pulse !== 0;
    const at = worldX(FLIGHT.birdX) - surface.group.position.x;
    const dent = pulse * (jelly ? .43 : .12) * surface.direction;
    for (const { mesh, geometry, positions, rest } of surface.strips) {
      for (let index = 0; index < positions.count; index++) {
        const offset = 3 * index;
        const x = rest[offset], y = rest[offset + 1], z = rest[offset + 2];
        const falloff = Math.max(0, 1 - ((x - at) / 1.07) ** 2) ** 2;
        const edgeWeight = 1 - Math.min(.74, Math.abs(y + mesh.position.y) * 1.5);
        positions.setXYZ(index, x, y + dent * falloff * edgeWeight, z * (1 + falloff * pulse * .32));
      }
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
    }
  }

  const bird = new Group(), body = new Group(), sculpture = new Group();
  stage.content.add(bird);
  bird.add(body);
  body.add(sculpture);
  sculpture.scale.setScalar(jelly ? .48 : .47);
  if (jelly) {
    drop(sculpture, 0xf42d82, -.05, 0, 0, .61, .51, .54);
    drop(sculpture, 0xffae43, .59, -.04, .17, .23, .115, .18);
    drop(sculpture, 0xffa5d5, -.5, -.06, -.08, .32, .15, .16).rotation.z = -.22;
    for (const [x, y, z, size] of [[.31, .19, .41, .135], [.48, .16, .32, .095]]) {
      const eye = stage.shape('sphere', size, INK.white);
      eye.position.set(x, y, z);
      eye.scale.z = .45;
      sculpture.add(eye);
      const pupil = stage.shape('sphere', size * .48, INK.black);
      pupil.position.set(x + .035, y, z + .06);
      sculpture.add(pupil);
    }
  } else {
    folded([[.72, .08, 0], [-.55, .04, 0], [-.20, .35, 0], [-.08, -.28, 0], [-.05, .02, .28], [-.05, .02, -.28]], [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 4, 2], [1, 3, 4], [1, 5, 3], [1, 2, 5]], [INK.red, 0xa82f27, INK.red, 0xdd5340], sculpture);
    folded([[.69, .13, -.08], [.69, .13, .08], [.95, .03, 0], [.69, -.01, 0]], [[0, 1, 2], [1, 3, 2], [3, 0, 2], [0, 3, 1]], [INK.yellow, 0x9b6e27], sculpture);
    const eye = new Mesh(new CylinderGeometry(.052, .052, .025, 12), stage.material(INK.black));
    eye.rotation.x = Math.PI / 2;
    eye.position.set(.34, .15, .261);
    sculpture.add(eye);
  }
  const wings = [new Group(), new Group()];
  wings.forEach((wing, index) => {
    const side = index ? -1 : 1;
    wing.position.set(-.16, .08, side * .16);
    sculpture.add(wing);
    if (jelly) drop(wing, index ? 0xb739b7 : 0xf87cc5, -.16, -.09, side * .23, .34, .14, .36);
    else {
      wingPlate([[.12, 0], [-.68, side * .46], [-.47, side * .89], [.15, side * .37]], index ? 0x9b2e28 : 0xda4b39, wing);
      wingPlate([[-.12, side * .12], [-.55, side * .46], [-.40, side * .66]], INK.red, wing, .07, .015);
    }
  });
  if (!jelly) wingPlate([[-.43, -.12], [-.98, -.24], [-.73, .02], [-.99, .18], [-.43, .12]], 0xa22f27, sculpture, .01);
  const trail = Array.from({ length: 2 }, (_, index) => {
    const x = -.51 - index * .28, y = -.07 - index * .07;
    const mark = jelly ? drop(bird, 0xf482d3, x, y, -.03, .14 + index * .03, .038, .047)
      : block(.28 + index * .18, .018, .018, INK.paper, bird, x, y, -.03);
    mark.rotation.z = .1;
    mark.castShadow = false;
    return mark;
  });

  const pipes = Array.from({ length: 12 }, () => {
    const group = new Group();
    stage.content.add(group);
    const width = (FLIGHT.pipeWidth + 8) / unit;
    const halves = Array.from({ length: 2 }, () => {
      if (jelly) {
        const shaft = stage.box(width, 1, .70, 0x1caec3, .16);
        const cap = stage.box(width, .26, .78, 0x41d6c3, .11);
        shaft.material = stage.gelMaterial(0x1caec3);
        cap.material = stage.gelMaterial(0x41d6c3);
        group.add(shaft, cap);
        return { shaft, cap, side: null, rim: null };
      }
      return {
        shaft: block(width, 1, .8, INK.black, group),
        side: block(.1, 1, .025, INK.paper, group),
        cap: block(width, .14, .86, INK.black, group),
        rim: block(width, .036, .025, INK.paper, group)
      };
    });
    const target = new Group();
    const rim = new Mesh(new TorusGeometry(.46, .032, 8, 36), stage.material(0xffbb24, 0x996400, 'metal'));
    const core = stage.shape('sphere', .088, 0xffbf23);
    core.castShadow = false;
    target.add(rim, core);
    group.add(target);
    return { group, halves, target };
  });
  const popup = stage.label('', 1.9, '#f4dfad', .42);
  popup.visible = false;
  const seal = new Mesh(new TorusGeometry(.25, .022, 6, 32), stage.material(INK.yellow, 0, 'metal'));
  seal.visible = false;
  stage.content.add(seal);
  let serial = model.serial, flapAt = -1, epoch = model.epoch, layoutReady = false;
  let rebound = 1, intensity = 0, impactProgress = 1, pulse = 0;
  const impactDuration = jelly ? .34 : .20;
  const setHalf = (half: typeof pipes[number]['halves'][number], x: number, start: number, end: number, upper: boolean, response: number) => {
    const direction = upper ? 1 : -1;
    const height = Math.max(.01, (end - start) / unit);
    const squeeze = response * Math.min(jelly ? .86 : .13, height * .48);
    const edge = worldY(upper ? end : start) + direction * squeeze;
    const remainingHeight = height - squeeze;
    const center = edge + direction * remainingHeight / 2;
    const width = 1 + response * (jelly ? .29 : .035);
    const depth = 1 + response * (jelly ? .38 : .065);
    const capHeight = 1 - response * (jelly ? .34 : .07);
    const shiftedX = x + response * (jelly ? .14 : .07);
    half.shaft.position.set(shiftedX, center, 0);
    half.shaft.scale.set(width, remainingHeight, depth);
    if (half.side) {
      half.side.position.set(shiftedX - ((FLIGHT.pipeWidth + 8) / unit / 2 - .065) * width, center, .418 * depth);
      half.side.scale.y = remainingHeight;
    }
    half.cap.position.set(shiftedX, edge + direction * (jelly ? .13 : .07) * capHeight, .02);
    half.cap.scale.set(width, capHeight, depth);
    if (half.rim) {
      half.rim.position.set(shiftedX, edge + direction * .018, .47 * depth);
      half.rim.scale.x = width;
    }
  };

  return {
    get animating() { return impactProgress < 1 || jelly && rebound < 1; },
    inspect() {
      const contact = model.contact;
      return { impact: contact?.kind ?? null, pipe: contact && 'pipe' in contact ? model.pipes.indexOf(contact.pipe) : null,
        active: impactProgress < 1, pulse };
    },
    draw(dt = 0) {
      const bounds = stage.bounds(), center = (bounds.left + bounds.right) / 2;
      model.setVisibleWidth(bounds.right * unit + FLIGHT.width / 2);
      const distance = stage.reducedMotion ? 0 : model.distance / unit;
      if (model.mode !== 'paused' || !layoutReady) {
        ground.group.position.x = ceiling.group.position.x = center;
        sun.position.x = bounds.left + .65;
        coast.position.x = bounds.left + 2.4;
        clouds.forEach((cloud, index) => {
          const span = bounds.width + 14;
          const anchor = index === 0 ? bounds.left + 1.1 : index === 1 ? bounds.right + 2.3 : bounds.right + .7;
          cloud.position.x = bounds.left - 7 + ((anchor - bounds.left + 7 - distance * (.035 + index * .018)) % span + span) % span;
          cloud.position.y = index === 0 ? -4.3 : index === 1 ? -1.85 : 5.55;
        });
        wind.forEach((line, index) => { line.position.x = bounds.left - 2 + ((index * 4.3 - distance * .28) % (bounds.width + 5) + bounds.width + 5) % (bounds.width + 5); });
        layoutReady = true;
      }
      if (epoch !== model.epoch) {
        epoch = model.epoch;
        if (model.mode !== 'paused') {
          body.scale.setScalar(1);
          body.rotation.z = 0;
          stage.tween(body, { scale: 1, rz: 0 }, 'failure', 0);
          flapAt = -1;
          rebound = 1;
          impactProgress = 1;
        }
      }
      if (serial !== model.serial && model.event === 'flap')
        flapAt = model.time;
      if (jelly && !stage.reducedMotion && serial !== model.serial) {
        rebound = 0;
        intensity = model.event === 'hit' ? .68 : model.event === 'score' ? .42 : .56;
      }
      if (!stage.reducedMotion && serial !== model.serial && model.event === 'hit') impactProgress = 0;
      impactProgress = stage.reducedMotion || model.mode !== 'over' ? 1 : Math.min(1, impactProgress + dt / impactDuration);
      pulse = impactProgress === 1 ? 0 : jelly ? gelRebound(impactProgress) : Math.sin(Math.PI * impactProgress);
      const contact = model.contact;
      poseBoundary(ground, contact?.kind === 'ground' ? pulse : 0);
      poseBoundary(ceiling, contact?.kind === 'ceiling' ? pulse : 0);
      ceiling.group.visible = jelly || contact?.kind === 'ceiling' && impactProgress < 1;
      bird.position.set(worldX(FLIGHT.birdX), worldY(model.y), .31);
      bird.rotation.z = Math.max(-.7, Math.min(.4, -model.velocity / 550));
      const flap = Math.min(1, Math.max(0, (model.time - flapAt) / .22));
      wings.forEach((wing, index) => {
        const side = index ? -1 : 1;
        wing.rotation.x = side * (model.mode === 'over' ? .55 : -.34 + (stage.reducedMotion ? 0 : (jelly ? 1.41 : 1.14) * Math.sin(flap * Math.PI)));
      });
      trail.forEach(mark => { mark.visible = model.mode === 'playing' && !stage.reducedMotion && flap < .6; });
      pipes.forEach(({ group, halves, target }, index) => {
        const pipe = model.pipes[index];
        group.visible = !!pipe;
        if (!pipe)
          return;
        const x = worldX(pipe.x + FLIGHT.pipeWidth / 2), bottom = pipe.gapY + pipe.gap;
        const hit = contact && 'pipe' in contact && contact.pipe === pipe ? contact.kind : null;
        setHalf(halves[0], x, 0, pipe.gapY, true, hit === 'upper-pipe' ? pulse : 0);
        setHalf(halves[1], x, bottom, FLIGHT.ground, false, hit === 'lower-pipe' ? pulse : 0);
        // The bonus is evaluated as the bird clears the back of the gate.
        target.visible = !pipe.scored;
        target.position.set(worldX(pipe.x + FLIGHT.pipeWidth + 4 + FLIGHT.radius), worldY(pipe.gapY + pipe.gap / 2), .32);
        target.scale.x = .58;
      });
      if (serial !== model.serial) {
        serial = model.serial;
        if (model.event === 'score') {
          stage.text(popup, model.perfect ? 'PERFECT +2' : '+1');
          popup.rotation.z = model.perfect ? .09 : 0;
          popup.position.set(Math.max(bounds.left + 1, bird.position.x - .3), Math.min(4.15, bird.position.y + .55), 1);
          popup.scale.setScalar(model.perfect ? .78 : .9);
          stage.tween(popup, { scale: 1, y: popup.position.y + .18 }, 'score');
          seal.position.set(bird.position.x - .3, bird.position.y + .25, .57);
          seal.scale.setScalar(.8);
          stage.tween(seal, { scale: 1.35 }, 'score', .24);
        }
        if (model.event === 'hit' && !jelly) {
          body.scale.set(1.08, .82, 1);
          stage.tween(body, { scale: 1, rz: -.16 }, 'failure', .24);
        }
      }
      if (jelly) {
        rebound = stage.reducedMotion ? 1 : Math.min(1, rebound + dt / .34);
        const compression = intensity * gelRebound(rebound);
        body.scale.set(1 + compression * .58, 1 - compression, 1 + compression * .55);
        body.rotation.z = compression * .22;
      }
      popup.visible = model.flash > 0 && model.mode === 'playing';
      seal.visible = popup.visible && model.flash > .16 && model.perfect && !stage.reducedMotion;
    }
  };
}
