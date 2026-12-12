import { BufferGeometry, CanvasTexture, CircleGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace } from 'three';
import type { Stage } from './stage';

export const INK = {
  paper: 0xe9ddc4, white: 0xf5f0e2, black: 0x172326,
  red: 0xc43c2f, blue: 0x194d83, yellow: 0xd9a641,
  green: 0x397866, purple: 0x775a7b, muted: 0xa29478,
  night: 0x152d46,
} as const;
export type PrintKind = 'numbers' | 'night' | 'wind' | 'measure' | 'pattern' | 'harbor' | 'air' | 'sport';

/** One deterministic paper plate, multiplied by each opaque ink color. */
export function paperTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(512, 512);
  let seed = 42917;
  for (let i = 0; i < image.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = 239 + (seed >>> 28);
    image.data[i] = image.data[i + 1] = image.data[i + 2] = grain;
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  context.fillStyle = '#1016160b';
  for (let i = 0; i < 1100; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = seed & 511, y = (seed >>> 9) & 511;
    context.fillRect(x, y, 1 + (seed >>> 29), 1);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

type Point = [number, number];

/** Batch each illustration into a single flat ink layer, independent of the interactive board. */
function marginArt(kind: PrintKind) {
  const positions: number[] = [], colors: number[] = [];
  const ink = new Color();
  function triangle(a: Point, b: Point, c: Point, color: number, opacity: number) {
    ink.setHex(color);
    for (const [x, y] of [a, b, c]) {
      positions.push(x, y, 0);
      colors.push(ink.r, ink.g, ink.b, opacity);
    }
  }
  function line(x: number, y: number, u: number, v: number, width: number, color: number, opacity: number) {
    const scale = width / (2 * Math.hypot(u - x, v - y));
    const dx = (v - y) * scale, dy = (x - u) * scale;
    const a: Point = [x + dx, y + dy], b: Point = [u - dx, v - dy];
    triangle(a, [u + dx, v + dy], b, color, opacity);
    triangle(a, b, [x - dx, y - dy], color, opacity);
  }
  function ring(x: number, y: number, radius: number, width: number, color: number, opacity: number) {
    const segments = Math.max(10, Math.min(100, Math.ceil(50 * radius)));
    const point = (n: number, r: number): Point => {
      const angle = n * Math.PI * 2 / segments;
      return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
    };
    for (let i = 0; i < segments; i++) {
      triangle(point(i, radius), point(i + 1, radius), point(i, radius - width), color, opacity);
      if (width < radius)
        triangle(point(i, radius - width), point(i + 1, radius), point(i + 1, radius - width), color, opacity);
    }
  }
  function dots(x: number, y: number, color: number) {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) {
      const size = .049 - j * .005;
      ring(x + i * .22, y + j * .22, size, size, color, .58);
    }
  }
  if (kind === 'numbers') {
    dots(-3.4, 3.5, INK.black);
    dots(3.8, .65, INK.red);
    for (let i = 0; i < 3; i++) {
      ring(2.9, -3.8, 1.2 + i * .18, .06, INK.blue, .8);
      line(-3.8, -2.8 - i * .24, -1.9, -4.7 - i * .24, .11, INK.yellow, .9);
    }
    line(-1.8, 3.32, 1.15, 5.4, .04, INK.black, .65);
    ring(1.15, 5.4, .31, .31, INK.red, 1);
  } else if (kind === 'night') {
    for (let i = 0; i < 82; i++) {
      const x = 11 * Math.cos(i * 5.5), y = 8 * Math.sin(i * 2.3), r = i % 5 === 0 ? .062 : .027;
      if (Math.abs(x) < 3.15 && Math.abs(y) < 3.15) continue;
      ring(x, y, r, r, INK.white, .66);
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const end = (1.7 + .55 * i) * sign, y = (4.6 - .25 * i) * sign;
        line(0, y, end, y, .026, 0x95bed2, .52);
        line(end, y, end + sign, y - sign, .026, 0x95bed2, .52);
        ring(0, y, .072, .072, INK.yellow, .96);
      }
      const x = 4.04 * sign, y = 2.24 * sign;
      ring(x, y, .69, .025, INK.yellow, .76);
      for (let i = -5; i <= 5; i++) {
        const half = Math.sqrt(.52 ** 2 - (i * .095) ** 2);
        line(x - half, y + i * .095, x + half, y + i * .095, .049, INK.yellow, .89);
      }
    }
  } else if (kind === 'measure') {
    for (const sign of [-1, 1]) {
      for (let i = -18; i <= 18; i++) {
        const length = i % 4 ? .105 : .27;
        line(i / 4, 5.14 * sign, i / 4, (5.14 + length) * sign, .026, INK.black, .65);
        line(5.14 * sign, i / 4, (5.14 + length) * sign, i / 4, .026, INK.black, .65);
      }
      const x = 4.65 * sign, y = -4.65 * sign;
      ring(x, y, 1.41, .028, INK.red, .7);
      ring(x, y, 1.64, .028, INK.red, .7);
      line(0, y, 9 * sign, y, .023, INK.blue, .65);
      line(x, 0, x, -9 * sign, .023, INK.blue, .65);
    }
  } else if (kind === 'pattern') {
    for (const sign of [-1, 1]) {
      const x = 3.76 * sign, y = 4.28 * sign;
      for (const side of [-1, 1]) {
        line(x - 1.12, y, x, y + 1.12 * side, .12, INK.purple, .76);
        line(x + 1.12, y, x, y + 1.12 * side, .12, INK.purple, .76);
      }
      ring(-x, y, 1.55, .3, sign > 0 ? INK.red : INK.blue, .92);
      dots(-x - .6, y - .55, INK.black);
      line(5.15 * sign, 0, 6.8 * sign, 0, .44, INK.green, .54);
      line(5.98 * sign, -.83, 5.98 * sign, .83, .44, INK.green, .54);
    }
  } else if (kind === 'harbor') {
    for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) {
      const x = i * 3.1 - 14.5 + Math.sin(j + i), y = j * 2.08 - 7.2 + Math.cos(i + j);
      for (let k = 0; k < 2; k++) {
        const start = x + k * .25, level = y + k * .14;
        line(start, level, start + (k ? .46 : .9), level, .038, INK.paper, .52);
      }
    }
  } else if (kind === 'sport') {
    for (const sign of [-1, 1]) {
      const color = sign > 0 ? INK.red : INK.blue;
      for (let i = 0; i < 4; i++) ring(0, 7.6 * sign, 3.4 + i * .45, .11, color, .62);
      dots(4 * sign - .75, 10.3 * sign - .6, INK.black);
      for (let j = 0; j < 5; j++)
        line(6.8 * sign, (j * .65 - 2.1) * sign, 8.45 * sign, (j * .65 - .45) * sign, .24, color, .66);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    vertexColors: true, toneMapped: false, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true
  }));
  mesh.name = 'margin-ink';
  mesh.position.z = -.63;
  mesh.raycast = () => {};
  return mesh;
}

/** Graphic margins share the game's camera; their marks never receive input. */
export function printBackdrop(stage: Stage, kind: PrintKind) {
  const group = new Group();
  group.name = 'print-' + kind;
  stage.content.add(group);
  const dark = kind === 'night' || kind === 'wind' || kind === 'air' || kind === 'harbor';
  const background = kind === 'night' ? INK.night : dark ? INK.blue : INK.paper;
  stage.background(background);
  if (stage.theme === 'jelly' || kind === 'air') return group;

  const plane = new Mesh(new PlaneGeometry(160, 160), stage.material(background));
  plane.position.z = -.68;
  plane.receiveShadow = true;
  group.add(plane);
  if (kind !== 'wind') group.add(marginArt(kind));
  function polygon(points: [number, number][], color: number, z = -.66) {
    const shape = new Shape();
    points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y));
    shape.closePath();
    const mesh = new Mesh(new ShapeGeometry(shape), stage.material(color));
    mesh.position.z = z;
    group.add(mesh);
    return mesh;
  }
  function disk(x: number, y: number, radius: number, color: number, z = -.66) {
    const mesh = new Mesh(new CircleGeometry(radius, 72), stage.material(color));
    mesh.position.set(x, y, z);
    group.add(mesh);
  }
  function numeral(value: string, x: number, y: number, width: number, color = INK.black) {
    const label = stage.label(value, width, '#' + color.toString(16).padStart(6, '0'), width * 1.35);
    label.position.set(x, y, -.64);
    group.add(label);
  }
  if (kind === 'numbers') {
    disk(-4.0, 2.4, 1.7, INK.red);
    numeral('8', 4.3, -1.7, 2.5);
  } else if (kind === 'measure') {
    for (const x of [-4.8, 4.8]) {
      polygon([[x - .16, 4.85], [x + .16, 4.85], [x + .16, 4.88], [x - .16, 4.88]], INK.red);
      polygon([[x - .015, 4.7], [x + .015, 4.7], [x + .015, 5.02], [x - .015, 5.02]], INK.red);
    }
  }
  if (kind === 'harbor' || kind === 'sport') group.rotation.x = -Math.PI / 2;
  return group;
}

export function disposePrintBackdrop(group: Group) {
  group.removeFromParent();
  group.traverse(object => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      if (object.name === 'margin-ink') object.material.dispose();
    }
  });
}
