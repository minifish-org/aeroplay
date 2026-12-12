import { BufferGeometry, CircleGeometry, Color, CurvePath, ExtrudeGeometry, Float32BufferAttribute, Fog, Group, Mesh, PlaneGeometry, QuadraticBezierCurve3, Shape, TorusGeometry, TubeGeometry, Vector3, type MeshStandardMaterial } from 'three';
import type { Stage } from '../../core/stage';
import { gelDrop, gelRebound } from '../../core/gel';
import { INK, printBackdrop } from '../../core/print';
import { LANE_WIDTH, type FlightContact, type SkyRun } from './model';

type Relief = { group: Group; face: Mesh; x: number; z: number; index: number };
type Cloud = { group: Group; z: number };
type BarrierImpact = { contact: FlightContact; barrier: Group; age: number };
const ENCOUNTER_Z = 2;
const COLLECTION_SECONDS = .34;

export class SkyView {
  private pose = new Group();
  private ship = new Group();
  private wings: Group[] = [];
  private flame: Mesh;
  private tails = new Group();
  private shield = new Group();
  private shieldPieces: Mesh[] = [];
  private collection = new Group();
  private collectionRim: Mesh<TorusGeometry, MeshStandardMaterial>;
  private collectionPieces: Mesh[] = [];
  private sun: Mesh;
  private sea: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private reliefs: Relief[] = [];
  private clouds: Cloud[] = [];
  private guides: Mesh[][] = [];
  private warning = false;
  private rows: { ring: Group; barriers: Group[] }[] = [];
  private spareBarrier: Group;
  private barrierImpact: BarrierImpact | null = null;
  private lastContact: FlightContact | null = null;
  private epoch = -1;
  private sector = 0;
  private mode = '';
  private rings = 0;
  private lastShield = 1;
  private shieldBreak = 0;
  private sectorTime = 0;
  private collectionTime = 0;
  private boostBlend = 0;
  private ready = false;
  private readonly jelly: boolean;
  private rebound = .36;
  private compression = 0;
  private lane = 1;

  constructor(private stage: Stage) {
    this.jelly = stage.theme === 'jelly';
    stage.framing('flight', 10.5, 10);
    printBackdrop(stage, 'air');
    this.sea = this.jelly ? this.makeJellyWater() : new Mesh(new PlaneGeometry(220, 260), stage.material(0x244d70, 0, 'paper'));
    this.sea.rotation.x = -Math.PI / 2;
    this.sea.position.set(0, -1.3, this.jelly ? -69 : -95);
    this.sea.receiveShadow = true;
    stage.content.add(this.sea);
    if (this.jelly) {
      const sun = gelDrop(stage, stage.content, 0xffae54, 17, 26, 33, -110);
      sun.scale.z = .27;
      sun.material.fog = false;
      this.sun = sun;
    } else {
      const sunMaterial = stage.material(INK.red, 0, 'paper').clone();
      sunMaterial.fog = false;
      this.sun = new Mesh(new CircleGeometry(17, 64), sunMaterial);
      this.sun.position.set(26, 37, -110);
      stage.content.add(this.sun);
    }
    this.buildClouds();
    this.buildRelief();
    this.buildShip();
    // The dashed flight lines share the same world-space lanes as the rings.
    for (let lane = 0; lane < 3; lane++) {
      const line = Array.from({ length: 9 }, () => {
        const mark = stage.box(.085, .022, 1.4, INK.white, .008);
        mark.castShadow = mark.receiveShadow = false;
        mark.position.set((lane - 1) * LANE_WIDTH, -.22, 0);
        stage.content.add(mark);
        return mark;
      });
      this.guides.push(line);
    }
    this.flame = this.plate([[0, -.02], [.14, .3], [0, .68], [-.14, .3]], INK.red, .025, this.ship, 0, .035, .65);
    for (const x of [-.48, .48]) {
      const tail = stage.box(.035, .025, 2.8, INK.paper, .005);
      tail.position.set(x, -.025, 2.1);
      tail.castShadow = false;
      this.tails.add(tail);
    }
    this.ship.add(this.tails, this.shield);
    this.pose.add(this.ship);
    stage.content.add(this.pose);
    for (let index = 0; index < 8; index++) {
      const piece = new Mesh(new TorusGeometry(1.04, .022, 5, 10, Math.PI / 5), stage.material(INK.paper));
      piece.rotation.set(Math.PI / 2, 0, index * Math.PI / 4);
      piece.castShadow = false;
      this.shield.add(piece);
      this.shieldPieces.push(piece);
    }
    this.shield.position.y = .055;
    const flash = (this.jelly ? stage.gelMaterial(0xffbe37, 0xcf6910) : stage.material(INK.yellow, 0, 'metal')).clone();
    flash.transparent = true;
    flash.depthWrite = false;
    this.collectionRim = new Mesh(new TorusGeometry(.95, this.jelly ? .13 : .09, 12, 48), flash);
    this.collection.add(this.collectionRim);
    for (let index = 0; index < 8; index++) {
      const color = index % 2 ? INK.yellow : INK.white;
      const piece = this.jelly ? gelDrop(stage, this.collection, color, .13, 0, 0, 0)
        : stage.box(.23, .065, .065, color, .008);
      if (!this.jelly) this.collection.add(piece);
      piece.castShadow = false;
      this.collectionPieces.push(piece);
    }
    this.collection.visible = false;
    stage.content.add(this.collection);
    for (let index = 0; index < 14; index++) {
      const ring = new Group();
      for (const [radius, stroke, color, z] of [[.97, .105, INK.black, 0], [.95, .09, INK.yellow, .055]]) {
        if (this.jelly && color === INK.black) continue;
        const material = this.jelly ? stage.gelMaterial(0xffbe37, 0xcf6910) : stage.material(color, color === INK.yellow ? INK.yellow : 0, 'metal');
        const hoop = new Mesh(new TorusGeometry(radius, this.jelly ? .13 : stroke, this.jelly ? 12 : 8, 48), material);
        hoop.position.z = z;
        hoop.castShadow = hoop.receiveShadow = true;
        ring.add(hoop);
      }
      for (const x of [-1.14, 1.14]) {
        const registration = stage.box(.13, .045, .035, INK.yellow, .005);
        registration.position.x = x;
        registration.castShadow = false;
        ring.add(registration);
      }
      const barriers = Array.from({ length: 3 }, () => this.makeBarrier());
      stage.content.add(ring);
      this.rows.push({ ring, barriers });
    }
    this.spareBarrier = this.makeBarrier();
  }

  private makeBarrier() {
    const barrier = new Group();
    const backing = this.stage.box(2.36, 2.36, this.jelly ? .46 : .26, INK.black, this.jelly ? .22 : .025);
    if (this.jelly) backing.material = this.stage.gelMaterial(0xf2549d);
    barrier.add(backing);
    for (const angle of [-Math.PI / 4, Math.PI / 4]) {
      const cross = this.stage.box(2.6, this.jelly ? .26 : .38, .3, this.jelly ? 0x9b2468 : INK.red, this.jelly ? .065 : .025);
      cross.position.z = this.jelly ? .30 : .22;
      cross.rotation.z = angle;
      barrier.add(cross);
    }
    barrier.visible = false;
    this.stage.content.add(barrier);
    return barrier;
  }

  private releaseBarrier() {
    if (!this.barrierImpact) return;
    this.spareBarrier = this.barrierImpact.barrier;
    this.spareBarrier.visible = false;
    this.spareBarrier.rotation.set(0, 0, 0);
    this.spareBarrier.scale.setScalar(1);
    this.barrierImpact = null;
  }

  private drawBarrierImpact(contact: FlightContact | null, dt: number) {
    if (contact !== this.lastContact) {
      this.lastContact = contact;
      this.releaseBarrier();
      if (contact && !this.stage.reducedMotion) {
        const barriers = this.rows[contact.slot].barriers;
        this.barrierImpact = { contact, barrier: barriers[contact.lane], age: 0 };
        // The hit barrier stays at the encounter plane even if flight reuses its row.
        barriers[contact.lane] = this.spareBarrier;
      }
    }
    const impact = this.barrierImpact;
    if (!impact) return;
    const duration = this.jelly ? .36 : .22;
    impact.age += dt;
    if (impact.age >= duration) {
      this.releaseBarrier();
      return;
    }
    const pressure = gelRebound(impact.age / duration), { barrier } = impact;
    const { lane, offset } = impact.contact;
    const recoil = pressure * (this.jelly ? 1 : .3);
    barrier.visible = true;
    barrier.position.set((lane - 1) * LANE_WIDTH - .13 * offset * recoil, 1.22 - .16 * recoil, ENCOUNTER_Z - .48 * recoil);
    barrier.rotation.set(-.28 * recoil, -.25 * offset * recoil, .09 * offset * recoil);
    barrier.scale.set(1 + .24 * recoil, 1 - .31 * recoil, 1 - .69 * recoil);
  }

  private makeJellyWater() {
    const geometry = new PlaneGeometry(34, 168, 30, 30);
    const uv = geometry.getAttribute('uv'), inks: number[] = [];
    const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
    for (let index = 0; index < uv.count; index++) {
      const x = uv.getX(index), y = uv.getY(index);
      const sides = smooth(Math.min(x, 1 - x) / .44);
      const distance = smooth((y - .04) / .23) * smooth((1 - y) / .24);
      inks.push(1, 1, 1, sides * distance * .65);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(inks, 4));
    const material = this.stage.material(0x244d70, 0, 'paper').clone();
    material.vertexColors = true;
    material.transparent = true;
    material.depthWrite = false;
    const water = new Mesh(geometry, material);
    water.renderOrder = -2;
    return water;
  }

  private drawCollection(dt: number) {
    this.collectionTime = Math.max(0, this.collectionTime - dt);
    this.collection.visible = this.collectionTime > 0;
    if (!this.collection.visible) return;
    const progress = 1 - this.collectionTime / COLLECTION_SECONDS;
    const recoil = this.jelly ? .42 * gelRebound(Math.min(1, progress * 1.6)) : 0;
    const expansion = 1 + progress * (this.jelly ? .65 : .38);
    this.collectionRim.scale.set(expansion + recoil, expansion - recoil, 1 + recoil);
    this.collectionRim.material.opacity = (1 - progress) ** 2;
    const burst = Math.max(0, (progress - .12) / .88);
    this.collectionPieces.forEach((piece, index) => {
      const angle = index * Math.PI / 4;
      const distance = .91 + (this.jelly ? .99 : .64) * burst * (2 - burst);
      const size = Math.sin(Math.PI * burst) ** .65;
      piece.visible = burst > 0;
      piece.position.set(Math.cos(angle) * distance, Math.sin(angle) * distance - .27 * burst ** 2, .08 + .20 * burst);
      piece.rotation.z = angle + (this.jelly ? 0 : 1.6 * burst);
      piece.scale.set(this.jelly ? size * (1.5 - .35 * burst) : size, size * (this.jelly ? .73 : 1), size);
    });
  }

  private plate(points: number[][], color: number, depth: number, parent: Group, x = 0, y = 0, z = 0) {
    const shape = new Shape();
    points.forEach(([px, pz], index) => index ? shape.lineTo(px, pz) : shape.moveTo(px, pz));
    shape.closePath();
    const bevel = Math.min(.012, depth / 5);
    const mesh = new Mesh(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }), [this.stage.material(color, 0, 'paint'), this.stage.material(INK.black, 0, 'paint')]);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private folded(vertices: number[][], faces: number[][], colors: number[], parent: Group) {
    const positions: number[] = [], inks: number[] = [];
    faces.forEach((face, index) => {
      const color = new Color(this.stage.color(colors[index % colors.length]));
      face.forEach(vertex => { positions.push(...vertices[vertex]); inks.push(color.r, color.g, color.b); });
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(inks, 3));
    geometry.computeVertexNormals();
    const material = this.stage.material(0xffffff, 0, 'paint').clone();
    material.vertexColors = true;
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }

  private buildShip() {
    if (this.jelly) {
      gelDrop(this.stage, this.ship, 0xd856fa, 1, 0, .16, -.08).scale.set(.46, .43, 1.06);
      gelDrop(this.stage, this.ship, 0x63e6ed, 1, 0, .43, -.40).scale.set(.24, .20, .46);
      for (const side of [-1, 1]) {
        const wing = new Group();
        const fin = gelDrop(this.stage, wing, side < 0 ? 0x9473ff : 0x9580f3, 1, side * .57, .10, .18);
        fin.scale.set(.54, .17, .63);
        fin.rotation.y = side * .48;
        gelDrop(this.stage, wing, 0xfda6ea, .13, side * .98, .11, .48);
        this.ship.add(wing);
        this.wings.push(wing);
      }
      return;
    }
    this.folded([[0, .11, -1.15], [0, .07, .75], [-.18, .08, .36], [.18, .08, .36], [0, .32, .08], [0, -.12, .18]], [[0, 2, 4], [0, 4, 3], [4, 2, 1], [4, 1, 3], [0, 5, 2], [0, 3, 5], [1, 2, 5], [1, 5, 3]], [INK.white, INK.paper, 0xc9c4af, INK.white], this.ship);
    for (const side of [-1, 1]) {
      const wing = new Group();
      this.plate([[0, -.98], [side * .96, .82], [side * .22, .39], [0, .47]], INK.white, .105, wing, 0, .055);
      this.plate([[side * .36, .24], [side * .79, .68], [side * .55, .51]], INK.red, .014, wing, 0, .079);
      this.ship.add(wing);
      this.wings.push(wing);
    }
    this.plate([[0, -.48], [.09, .025], [0, .24], [-.09, .025]], INK.black, .075, this.ship, 0, .2);
  }

  private cloudShape(width: number, height: number, color: number, depth = .85) {
    const shape = new Shape();
    shape.moveTo(-width / 2, 0);
    shape.quadraticCurveTo(-width * .48, height * .64, -width * .31, height * .46);
    shape.quadraticCurveTo(-width * .28, height * 1.18, -width * .08, height * .82);
    shape.quadraticCurveTo(width * .06, height * 1.36, width * .2, height * .64);
    shape.quadraticCurveTo(width * .43, height * .94, width / 2, 0);
    shape.closePath();
    const cloud = new Mesh(new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .025, bevelThickness: .025, bevelSegments: 1, curveSegments: 15 }), [this.stage.material(color, 0, 'paper'), this.stage.material(0xa8b8bd, 0, 'paper')]);
    cloud.castShadow = cloud.receiveShadow = true;
    return cloud;
  }

  private cloudEngraving(width: number, height: number, depth: number) {
    const group = new Group();
    for (const scale of [.86, .67]) {
      const w = width * scale, h = height * scale, path = new CurvePath<Vector3>();
      const points = [
        [-w / 2, 0], [-w * .48, h * .64], [-w * .31, h * .46],
        [-w * .28, h * 1.18], [-w * .08, h * .82],
        [w * .06, h * 1.36], [w * .2, h * .64], [w * .43, h * .94], [w / 2, 0],
      ].map(([x, y]) => new Vector3(x, y + height * .03, depth + .04));
      for (let index = 0; index < 4; index++) path.add(new QuadraticBezierCurve3(points[index * 2], points[index * 2 + 1], points[index * 2 + 2]));
      const stroke = new Mesh(new TubeGeometry(path, 40, .023, 4, false), this.stage.material(0x728eaa, 0, 'paper'));
      stroke.castShadow = false;
      group.add(stroke);
    }
    return group;
  }

  private buildClouds() {
    for (let index = 0; index < 12; index++) {
      const group = new Group(), side = index % 2 ? 1 : -1, distance = Math.floor(index / 2);
      const width = 5.5 + distance * .8, height = 1.5 + distance * .14, depth = 1.05 + distance * .12;
      if (this.jelly) {
        for (let drop = 0; drop < 3; drop++) {
          const mesh = gelDrop(this.stage, group, index % 2 ? 0xb2dcfa : 0xf4b2e9, 1, (drop - 1) * width * .28, height * .2, -drop * .27);
          mesh.scale.set(width * .20, height * (.4 + drop % 2 * .19), depth * .55);
          mesh.castShadow = false;
        }
      } else {
        group.add(this.cloudShape(width, height, INK.white, depth));
        group.add(this.cloudEngraving(width, height, depth));
      }
      group.position.set(side * (8 + distance * .9), -1.25 - distance * .14, -distance * 20 - (side < 0 ? 6 : 14));
      group.rotation.y = side * .13;
      group.rotation.z = side * (index % 3 - 1) * .055;
      this.stage.content.add(group);
      this.clouds.push({ group, z: group.position.z });
    }
    if (!this.jelly) {
      const horizon = this.cloudShape(85, 6, INK.paper, 1.5);
      horizon.position.set(0, -4, -114);
      this.stage.content.add(horizon);
    }
  }

  private buildRelief() {
    const forms = [
      [-7.6, -1, 3.3, 15.8], [9.8, -20, 4.4, 11.8], [-10.6, -37, 3, 12.4],
      [14.2, -53, 4.2, 18], [-16.8, -69, 4.2, 18.8], [18.5, -88, 6.8, 17],
      [-23, -105, 5.8, 23], [28, -115, 7, 20],
    ];
    forms.forEach(([x, z, width, height], index) => {
      const side = Math.sign(x);
      if (this.jelly) {
        const group = new Group();
        const face = gelDrop(this.stage, group, index % 2 ? 0xc28aeb : 0x82c9ed, 1, 0, height * .16, 0);
        face.scale.set(width * .64, height * .49, width * .58);
        face.rotation.z = side * (.15 + index % 2 * .13);
        face.castShadow = false;
        group.position.set(x + side * 2.8, -3.5, z);
        this.stage.content.add(group);
        this.reliefs.push({ group, face, x: group.position.x, z, index });
        return;
      }
      const shape = new Shape();
      shape.moveTo(-width / 2, 0);
      shape.lineTo(width / 2, 0);
      shape.lineTo(width * .24, height);
      shape.lineTo(-width * .5, height * .73);
      shape.closePath();
      const group = new Group();
      const face = new Mesh(new ExtrudeGeometry(shape, { depth: 3.5, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 1 }), [this.stage.material(INK.paper, 0, 'paper'), this.stage.material(INK.black, 0, 'paper')]);
      face.castShadow = face.receiveShadow = true;
      group.add(face);
      group.position.set(x, -3.5, z);
      group.rotation.y = side * -.2;
      this.stage.content.add(group);
      this.reliefs.push({ group, face, x: group.position.x, z: group.position.z, index });
    });
  }

  private chapter(sector: number) {
    const chapter = (sector - 1) % 3, color = [0x164f88, 0x254367, 0x102d51][chapter];
    this.stage.background(color, [0xdde5ff, 0xebdcfa, 0xd4e5fb][chapter]);
    const waterColor = [0x244d70, 0x354f63, 0x173956][chapter];
    if (this.jelly) this.sea.material.color.set(this.stage.color(waterColor));
    else this.sea.material = this.stage.material(waterColor, 0, 'paper');
    if (this.stage.scene.fog instanceof Fog) {
      this.stage.scene.fog.near = 45;
      this.stage.scene.fog.far = 155;
    }
    this.sun.position.set([26, -24, 18][chapter], (this.jelly ? [32, 29, 35] : [37, 34, 40])[chapter], -110);
    const sunSize = [1.25, 1.1, 1.4][chapter];
    this.sun.scale.set(sunSize, sunSize, this.jelly ? sunSize * .27 : sunSize);
    this.reliefs.forEach(({ group, face, x, index }) => {
      group.position.x = x;
      group.scale.set([1, .72, 1.12][chapter], [1, 1.32, .88][chapter], 1);
      group.rotation.y = Math.sign(x) * [-.2, .1, -.4][chapter];
      face.material = this.jelly ? this.stage.gelMaterial([[0x82c9ed, 0xc28aeb], [0xdc87e0, 0xa294fa], [0x6ccecd, 0xaf9bf2]][chapter][index % 2])
        : [this.stage.material(chapter === 1 && index % 3 ? INK.yellow : INK.paper, 0, 'paper'), this.stage.material(INK.black, 0, 'paper')];
    });
    this.sector = sector;
  }

  render(model: SkyRun, dt: number) {
    const state = model.state, fresh = !this.ready || this.epoch !== model.epoch;
    if (fresh) {
      this.epoch = model.epoch;
      this.rings = state.rings;
      this.lastShield = state.shield;
      this.mode = state.mode;
      this.shieldBreak = this.collectionTime = 0;
      this.boostBlend = state.boost > 0 ? 1 : 0;
      this.ship.position.y = state.mode === 'over' ? -.35 : 0;
      this.ship.rotation.x = state.mode === 'over' ? .3 : .04;
      this.ship.scale.setScalar(1);
      this.rebound = .36;
      this.lane = state.lane;
      this.releaseBarrier();
      this.lastContact = model.contact;
      if (this.ready) this.stage.tween(this.ship, { y: this.ship.position.y, rx: this.ship.rotation.x, scale: 1 }, 'settle', 0);
      this.ready = true;
    }
    if (this.sector !== state.sector) {
      this.chapter(state.sector);
      // A new sector lifts the ship: the flight itself never stops.
      this.sectorTime = this.stage.reducedMotion ? 0 : .5;
    }
    const collected = !fresh && state.rings > this.rings;
    const hit = !fresh && state.shield < this.lastShield;
    if (collected && !this.stage.reducedMotion) {
      this.collectionTime = COLLECTION_SECONDS;
      this.collection.position.set(state.x, 1.22, ENCOUNTER_Z);
    }
    if (hit && !this.stage.reducedMotion) this.shieldBreak = .24;
    this.rings = state.rings;
    this.lastShield = state.shield;
    const visualDt = state.mode === 'paused' ? 0 : dt;
    this.drawBarrierImpact(model.contact, visualDt);
    const boost = Number(state.boost > 0);
    if (this.jelly) {
      if (!fresh && !this.stage.reducedMotion && (hit || collected || state.lane !== this.lane || boost && !this.boostBlend)) {
        this.rebound = 0;
        this.compression = hit ? .72 : state.lane !== this.lane ? .48 : .59;
      }
      this.lane = state.lane;
      this.rebound = this.stage.reducedMotion ? .36 : Math.min(.36, this.rebound + visualDt);
      const squeeze = this.compression * gelRebound(this.rebound / .36);
      this.ship.scale.set(1 + squeeze * .62, 1 - squeeze, 1 + squeeze * .32);
    }
    this.boostBlend = this.stage.reducedMotion ? boost : this.boostBlend + (boost - this.boostBlend) * (1 - Math.exp(-visualDt * 24));
    this.drawCollection(visualDt);
    this.shieldBreak = Math.max(0, this.shieldBreak - visualDt);
    this.sectorTime = Math.max(0, this.sectorTime - visualDt);
    // Parallax follows the whole endless run, not the current sector.
    const travel = this.stage.reducedMotion ? 0 : state.total;
    this.clouds.forEach(({ group, z }) => { group.position.z = ((z + travel * .19 + 130) % 130) - 130; });
    this.reliefs.forEach(({ group, z, index }) => { group.position.z = index === 0 ? z : ((z + travel * .12 + 120) % 128) - 120; });
    const impact = this.barrierImpact?.contact;
    state.rows.forEach((row, index) => {
      const view = this.rows[index];
      view.ring.position.set((row.safeLane - 1) * LANE_WIDTH, 1.22, ENCOUNTER_Z - row.distance);
      view.ring.visible = !row.passed;
      view.barriers.forEach((barrier, lane) => {
        const replaced = impact?.slot === index && impact.row === row.index && impact.lane === lane;
        barrier.visible = row.obstacles.includes(lane) && row.distance > -5 && !replaced;
        barrier.position.set((lane - 1) * LANE_WIDTH, 1.22, ENCOUNTER_Z - row.distance);
      });
    });
    const next = state.rows.reduce((closest, row) =>
      !row.passed && (closest.passed || row.distance < closest.distance) ? row : closest);
    this.warning = !next.passed && next.obstacles.includes(state.lane) && next.distance < 22 && state.invincible === 0;
    const shift = this.stage.reducedMotion ? 0 : state.total % 5;
    this.guides.forEach((line, lane) => {
      const active = state.lane === lane;
      const ink = !active ? (this.jelly ? 0x9991cd : 0x81abcd)
        : this.warning ? 0xff4733 : state.boost > 0 ? 0xffc133 : this.jelly ? 0x5637be : INK.white;
      const paint = this.stage.material(ink, active ? ink : 0);
      line.forEach((mark, i) => {
        mark.material = paint;
        mark.position.z = ENCOUNTER_Z - 2 + shift - i * 5;
        mark.scale.set(active ? 1.5 : .65, 1, active ? 1 : .58);
        mark.visible = state.mode !== 'over';
      });
    });
    this.pose.position.set(state.x, 1.2 + Math.sin(Math.PI * (1 - this.sectorTime / .5)) * .3, ENCOUNTER_Z);
    const bank = this.stage.reducedMotion ? 0 : Math.max(-1, Math.min(1, state.lane - 1 - state.x / LANE_WIDTH));
    this.pose.rotation.z = -bank * .4;
    this.pose.rotation.y = -bank * .1;
    this.wings.forEach((wing, index) => { wing.rotation.z = (index ? 1 : -1) * (.035 + this.boostBlend * .07); });
    this.flame.scale.z = 1 + this.boostBlend * .9;
    this.tails.scale.z = .15 + this.boostBlend * .85;
    this.tails.visible = this.boostBlend > .01 && (state.mode === 'playing' || state.mode === 'paused') && !this.stage.reducedMotion;
    this.shield.visible = state.shield > 0 || this.shieldBreak > 0;
    this.shieldPieces.forEach((piece, index) => {
      const distance = this.shieldBreak > 0 ? (1 - this.shieldBreak / .24) * .55 : 0, angle = index * Math.PI / 4;
      piece.position.set(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
      piece.scale.setScalar(this.shieldBreak > 0 ? this.shieldBreak / .24 : 1);
    });
    if (this.mode !== state.mode) {
      this.mode = state.mode;
      if (state.mode === 'over') this.stage.tween(this.ship, { y: -.35, rx: .3 }, 'failure', .24);
      if (state.mode === 'playing') this.stage.tween(this.ship, { y: 0, rx: .04 }, 'settle', .23);
    }
  }

  get animating() { return this.barrierImpact !== null || this.collectionTime > 0 || this.jelly && this.rebound < .36; }

  inspect() {
    const impact = this.barrierImpact;
    return { warning: this.warning, barrierImpact: impact ? { row: impact.contact.row, lane: impact.contact.lane,
      age: impact.age, scale: impact.barrier.scale.toArray() } : null };
  }
}
