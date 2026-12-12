import { CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, Object3D, RingGeometry, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import type { Stage } from '../../core/stage';
import { gelDrop, gelRebound } from '../../core/gel';
import { INK, printBackdrop } from '../../core/print';
import { BALL_RADIUS, DASH_COOLDOWN, FIELD, ROBOT_RADIUS, type MatchState, type WallImpact } from './model';

type Bot = { pose: Group; shell: Group; wheels: Group[] };
type Afterimage = { group: Group; material: MeshBasicMaterial; life: number };
type RailKind = 'side' | 'end' | 'corner' | 'goal';
type Rail = { object: Object3D; kind: RailKind; x: number; z: number; rest: Vector3; impact: WallImpact | null; age: number };
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const settle = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };

export class PushballView {
  private robots: [Bot, Bot];
  private dashArc = new Mesh(new RingGeometry(.82, .93, 64, 1, Math.PI / 2), new MeshBasicMaterial({ toneMapped: false }));
  private dashArrow = new Group();
  private ball = new Group();
  private ballSpin = new Group();
  private ballRebound = .34;
  private readonly jelly: boolean;
  private goalPrints: [Group, Group];
  private goalCaps: [Mesh[], Mesh[]] = [[], []];
  private goalAge = .32;
  private lastScorer: 0 | 1 | null = null;
  private serial: number | null = null;
  private elapsed = 0;
  private ballVX = 0;
  private ballVZ = 0;
  private contactAge = [.14, .14];
  private afterimages: [Afterimage[], Afterimage[]] = [[], []];
  private trailClock = [0, 0];
  private trailIndex = [0, 0];
  private rails: Rail[] = [];
  private seenWallImpacts: (WallImpact | null)[] = [null, null, null];

  constructor(private stage: Stage) {
    this.jelly = stage.theme === 'jelly';
    stage.framing('arena', 14.6, 22.8);
    printBackdrop(stage, 'sport');
    this.buildCourt();
    this.goalPrints = [this.buildGoal(0), this.buildGoal(1)];
    this.robots = [this.robot(INK.blue), this.robot(INK.red)];
    // The arc follows the actual heading, including stationary dashes after a kickoff.
    this.dashArc.rotation.x = -Math.PI / 2;
    this.dashArc.position.y = .11;
    this.robots[0].pose.add(this.dashArc, this.dashArrow);
    for (const sign of [-1, 1]) {
      const bar = new Mesh(stage.box(.52, .025, .14, INK.white).geometry, this.dashArc.material);
      bar.position.set(sign * .18, .11, 1.23);
      bar.rotation.y = sign * .64;
      this.dashArrow.add(bar);
    }
    const trailGeometry = this.jelly ? new SphereGeometry(1, 16, 12) : null;
    for (const side of [0, 1] as const) {
      for (let index = 0; index < 3; index++) {
        const material = new MeshBasicMaterial({ color: stage.color(side === 0 ? INK.paper : INK.red), transparent: true, opacity: 0, depthWrite: false });
        const group = new Group();
        if (trailGeometry) {
          for (let drop = 0; drop < 3; drop++) {
            const blob = new Mesh(trailGeometry, material);
            const size = .22 - drop * .045;
            blob.scale.set(size, size * .65, size * 1.6);
            blob.position.set((drop - 1) * .29, .17, .2 + drop * .13);
            group.add(blob);
          }
        } else {
          for (const [w, d, x, z] of [[1.05, .035, 0, -.46], [1.05, .035, 0, .46], [.035, .9, -.51, 0], [.035, .9, .51, 0]]) {
            const stroke = new Mesh(stage.box(w, .018, d, INK.paper, .003).geometry, material);
            stroke.position.set(x, .045, z);
            group.add(stroke);
          }
        }
        group.visible = false;
        stage.content.add(group);
        this.afterimages[side].push({ group, material, life: 0 });
      }
    }
    if (this.jelly) {
      gelDrop(this.stage, this.ballSpin, 0xffae27, BALL_RADIUS, 0, 0, 0);
      for (const [x, y, z] of [[.15, .13, .08], [-.075, .03, -.16], [.02, -.17, .12]]) {
        const pearl = stage.shape('sphere', .065, 0xfff2cf);
        pearl.position.set(x, y, z);
        pearl.castShadow = false;
        this.ballSpin.add(pearl);
      }
    } else {
      const sphere = stage.shape('sphere', BALL_RADIUS, INK.white);
      sphere.material = stage.material(INK.white, 0, 'ceramic');
      this.ballSpin.add(sphere);
      for (const angle of [0, Math.PI / 2]) {
        const seam = new Mesh(new TorusGeometry(BALL_RADIUS - .004, .018, 6, 48), stage.material(INK.black));
        seam.rotation.x = angle;
        this.ballSpin.add(seam);
      }
    }
    this.ball.add(this.ballSpin);
    stage.content.add(this.ball);
  }

  private box(w: number, h: number, d: number, color: number, parent: Group, x = 0, y = 0, z = 0, metal = false) {
    const mesh = this.stage.box(w, h, d, color, Math.min(.035, w / 5, h / 5, d / 5));
    mesh.material = this.stage.material(color, 0, metal ? 'metal' : 'paint');
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  private outline(inset = 0) {
    const points: Vector2[] = [], r = FIELD.cornerRadius + inset;
    const cx = FIELD.width / 2 - FIELD.cornerRadius, cy = FIELD.length / 2 - FIELD.cornerRadius;
    for (let corner = 0; corner < 4; corner++) {
      const x = corner === 0 || corner === 3 ? cx : -cx, y = corner < 2 ? cy : -cy;
      for (let step = 0; step <= 16; step++) {
        const angle = corner * Math.PI / 2 + step * Math.PI / 32;
        points.push(new Vector2(x + Math.cos(angle) * r, y + Math.sin(angle) * r));
      }
    }
    return points;
  }

  private addRail(object: Object3D, kind: RailKind, x: number, z: number) {
    this.rails.push({ object, kind, x, z, rest: object.position.clone(), impact: null, age: 0 });
  }

  private inkRegion(points: Vector2[], positive: boolean) {
    const clipped: Vector2[] = [], value = (p: Vector2) => (p.y + p.x * (this.jelly ? 0 : .72)) * (positive ? 1 : -1);
    points.forEach((p, index) => {
      const q = points[(index + 1) % points.length], a = value(p), b = value(q);
      if (a >= 0) clipped.push(p.clone());
      if ((a < 0) !== (b < 0)) clipped.push(p.clone().lerp(q, a / (a - b)));
    });
    return new Shape(clipped);
  }

  private buildCourt() {
    const points = this.outline();
    const plinth = new Mesh(new ExtrudeGeometry(new Shape(this.outline(.18)), {
      depth: .60, bevelEnabled: true, bevelSize: this.jelly ? .17 : .025, bevelThickness: this.jelly ? .17 : .025,
      bevelSegments: this.jelly ? 5 : 1
    }), this.jelly ? this.stage.gelMaterial(0xa26bef) : this.stage.material(INK.black));
    plinth.rotation.x = -Math.PI / 2;
    plinth.position.y = -.655;
    plinth.castShadow = plinth.receiveShadow = true;
    this.stage.content.add(plinth);
    const court = new Mesh(new ExtrudeGeometry(new Shape(points), { depth: .09, bevelEnabled: false }), this.stage.material(INK.black));
    court.rotation.x = -Math.PI / 2;
    court.position.y = -.09;
    court.castShadow = court.receiveShadow = true;
    this.stage.content.add(court);
    for (const positive of [false, true]) {
      const color = this.jelly ? (positive ? 0xfbb9df : 0x77d5f6) : (positive ? INK.red : INK.blue);
      const inlay = new Mesh(new ShapeGeometry(this.inkRegion(points, positive)), this.stage.material(color));
      inlay.rotation.x = -Math.PI / 2;
      inlay.position.y = .012;
      inlay.receiveShadow = true;
      this.stage.content.add(inlay);
    }
    const line = this.jelly ? 0x815fba : INK.paper;
    this.box(11.9, .017, this.jelly ? .06 : .045, line, this.stage.content, 0, .04);
    const center = new Mesh(new TorusGeometry(1.8, this.jelly ? .047 : .035, 8, 64), this.stage.material(line));
    center.rotation.x = Math.PI / 2;
    center.position.y = .045;
    this.stage.content.add(center);
    for (const side of [-1, 1]) {
      const wall = this.jelly ? .24 : .15, height = this.jelly ? .30 : .22;
      const count = this.jelly ? 6 : 1, length = 13.2 / count;
      for (let index = 0; index < count; index++) {
        const z = (index - (count - 1) / 2) * length;
        const rail = this.box(wall, height, length, INK.paper, this.stage.content, side * 6, height / 2 + .01, z, true);
        if (this.jelly) rail.material = this.stage.gelMaterial(0xbda5f1);
        this.addRail(rail, 'side', side, 0);
      }
      for (const end of [-1, 1]) {
        const rail = this.box(1.2, height, wall, INK.paper, this.stage.content, side * 3, height / 2 + .01, end * 9, true);
        if (this.jelly) rail.material = this.stage.gelMaterial(0xbda5f1);
        this.addRail(rail, 'end', side, end);
      }
    }
    for (let corner = 0; corner < 4; corner++) {
      const material = this.jelly ? this.stage.gelMaterial(0xbda5f1) : this.stage.material(INK.paper, 0, 'metal');
      const rail = new Mesh(new TorusGeometry(FIELD.cornerRadius, this.jelly ? .12 : .075, 8, 32, Math.PI / 2), material);
      rail.rotation.set(Math.PI / 2, 0, corner * Math.PI / 2);
      rail.position.set(corner === 0 || corner === 3 ? 3.6 : -3.6, .12, corner < 2 ? 6.6 : -6.6);
      rail.castShadow = rail.receiveShadow = true;
      this.stage.content.add(rail);
      this.addRail(rail, 'corner', Math.sign(rail.position.x), Math.sign(rail.position.z));
    }
    for (const side of [-1, 1]) {
      const stroke = this.jelly ? .065 : .035;
      this.box(4.8, .017, stroke, line, this.stage.content, 0, .04, side * 7.45).castShadow = false;
      for (const x of [-2.4, 2.4]) this.box(stroke, .017, 1.55, line, this.stage.content, x, .04, side * 8.22).castShadow = false;
    }
  }

  private buildGoal(side: 0 | 1) {
    const group = new Group(), sign = side === 0 ? -1 : 1, z = sign * 9, color = side === 0 ? INK.red : INK.blue;
    for (const x of [-2.4, 2.4]) {
      this.box(.18, 1.0, 1.18, INK.paper, group, x, .51, z + sign * .55, true);
      this.goalCaps[side].push(this.box(.20, .08, 1.20, color, group, x, 1.03, z + sign * .55));
    }
    this.box(4.98, .15, .17, INK.paper, group, 0, 1.02, z + sign * 1.1, true);
    this.box(4.8, .74, .08, INK.black, group, 0, .40, z + sign * 1.17);
    for (let x = -2.1; x < 2.4; x += .42) this.box(.025, .68, .035, INK.paper, group, x, .40, z + sign * 1.11, true);
    for (const y of [.17, .40, .63]) this.box(4.75, .025, .035, INK.paper, group, 0, y, z + sign * 1.1, true);
    this.stage.content.add(group);
    this.addRail(group, 'goal', 0, sign);
    const stamp = new Group();
    stamp.position.z = z;
    for (const x of [-1.2, 1.2]) {
      const stripe = this.box(2.35, .022, .78, color, stamp, x, .045, sign * .58);
      stripe.rotation.y = sign * -.18;
      stripe.castShadow = false;
    }
    stamp.visible = false;
    this.stage.content.add(stamp);
    return stamp;
  }

  private robot(color: number): Bot {
    const pose = new Group(), shell = new Group(), wheels: Group[] = [];
    if (this.jelly) {
      const team = color === INK.blue ? 0x269eee : 0xf1358a;
      gelDrop(this.stage, shell, team, .59, 0, .43, 0).scale.set(1.06, .75, 1.0);
      gelDrop(this.stage, shell, team, .24, 0, .79, -.20).scale.set(.82, .78, 1);
      gelDrop(this.stage, shell, color === INK.blue ? 0x45def1 : 0xff87cb, .17, 0, .99, -.26);
      for (const x of [-.21, .21]) {
        const eye = this.stage.shape('sphere', .102, INK.black);
        eye.position.set(x, .759, .28);
        eye.scale.set(.78, .52, 1.15);
        shell.add(eye);
        const wheel = gelDrop(this.stage, shell, team, .23, x * 2.2, .19, -.16);
        wheel.scale.set(.72, .76, 1.28);
      }
      pose.add(shell);
      this.stage.content.add(pose);
      return { pose, shell, wheels };
    }
    this.box(.92, .26, .86, color, shell, 0, .30);
    this.box(.94, .035, .89, INK.paper, shell, 0, .448);
    this.box(.72, .24, .66, INK.paper, shell, 0, .575, -.035);
    this.box(.42, .025, .12, color, shell, 0, .708, -.24);
    this.box(.96, .23, .12, INK.black, shell, 0, .25, .47);
    this.box(.74, .035, .13, INK.paper, shell, 0, .38, .46, true);
    this.box(.14, .025, .30, INK.black, shell, 0, .712, -.03);
    const arrow = new Shape();
    arrow.moveTo(-.18, -.13); arrow.lineTo(.18, -.13); arrow.lineTo(0, -.36); arrow.closePath();
    const facing = new Mesh(new ShapeGeometry(arrow), this.stage.material(INK.black));
    facing.rotation.x = -Math.PI / 2;
    facing.position.y = .731;
    shell.add(facing);
    const tyre = new CylinderGeometry(.19, .19, .15, 24), hub = new CylinderGeometry(.085, .085, .17, 20);
    for (const x of [-.49, .49]) for (const z of [-.23, .23]) {
      const axle = new Group(), wheel = new Group();
      axle.position.set(x, .20, z);
      axle.rotation.z = Math.PI / 2;
      const rubber = new Mesh(tyre, this.stage.material(INK.black));
      const center = new Mesh(hub, this.stage.material(INK.paper, 0, 'metal'));
      rubber.castShadow = rubber.receiveShadow = center.castShadow = center.receiveShadow = true;
      wheel.add(rubber, center);
      this.box(.24, .018, .04, INK.paper, wheel, 0, x < 0 ? .09 : -.09);
      axle.add(wheel);
      shell.add(axle);
      wheels.push(wheel);
    }
    pose.add(shell);
    this.stage.content.add(pose);
    return { pose, shell, wheels };
  }

  private clearTrails() {
    for (const images of this.afterimages) for (const image of images) { image.life = 0; image.group.visible = false; }
    this.trailClock[0] = this.trailClock[1] = 0;
  }

  private drawRailImpacts(state: MatchState, impacts: readonly (WallImpact | null)[], dt: number, fresh: boolean) {
    const duration = this.jelly ? .36 : .22;
    if (fresh) this.seenWallImpacts.fill(null);
    for (const rail of this.rails) {
      rail.age += dt;
      if (fresh || this.stage.reducedMotion || rail.age >= duration) rail.impact = null;
    }
    if (!this.stage.reducedMotion) for (const [index, impact] of impacts.entries()) {
      if (!impact || this.seenWallImpacts[index] === impact) continue;
      this.seenWallImpacts[index] = impact;
      const age = Math.max(0, state.elapsed - impact.at);
      if (age >= duration) continue;
      const x = Math.sign(impact.x), z = Math.sign(impact.y);
      const corner = Math.abs(impact.nx) > .01 && Math.abs(impact.ny) > .01;
      const kind = corner ? 'corner' : Math.abs(impact.nx) > .01 ? 'side' : Math.abs(impact.x) < FIELD.goalWidth / 2 ? 'goal' : 'end';
      const nearby = this.rails.filter(rail => rail.kind === kind && (rail.x === 0 || rail.x === x) && (rail.z === 0 || rail.z === z));
      const rail = nearby.reduce<Rail | undefined>((nearest, current) =>
        !nearest || Math.abs(impact.y - current.rest.z) < Math.abs(impact.y - nearest.rest.z) ? current : nearest, undefined);
      if (!rail) continue;
      if (impact.body === 'ball') this.ballRebound = age;
      else this.contactAge[impact.body] = age;
      if (rail.impact && rail.impact.at > impact.at) continue;
      rail.impact = impact;
      rail.age = age;
    }
    for (const rail of this.rails) {
      const { object, impact, rest } = rail;
      object.position.copy(rest);
      object.scale.setScalar(1);
      if (!impact) continue;
      const progress = rail.age / duration;
      const force = .45 + Math.min(.55, impact.speed / 13);
      const squash = force * (this.jelly ? gelRebound(progress) : Math.sin(Math.PI * progress) * (1 - progress));
      const deflection = squash * (this.jelly ? .43 : .14);
      object.position.x += impact.nx * deflection;
      object.position.z += impact.ny * deflection;
      const end = rail.kind === 'end';
      const side = rail.kind === 'side';
      const vertical = (this.jelly ? .68 : .18) * squash;
      object.scale.set(side ? 1 - .55 * squash : 1,
        rail.kind === 'corner' ? 1 : 1 + vertical,
        end ? 1 - .55 * squash : rail.kind === 'corner' ? 1 + vertical : 1);
    }
  }

  render(state: MatchState, dt: number, impacts: readonly (WallImpact | null)[]) {
    const fresh = this.serial === null || state.elapsed < this.elapsed;
    const scored = !fresh && state.goalSerial > this.serial!;
    const visualDt = state.mode === 'paused' ? 0 : Math.max(0, dt);
    const contactDuration = this.jelly ? .34 : .14;
    if (fresh) {
      this.serial = state.goalSerial;
      this.goalAge = .32;
      this.lastScorer = null;
      this.contactAge[0] = this.contactAge[1] = contactDuration;
      this.ballSpin.rotation.set(0, 0, 0);
      this.ballRebound = .34;
      for (const robot of this.robots) robot.shell.rotation.x = 0;
      this.clearTrails();
    }
    if (scored) {
      this.clearTrails();
      this.goalAge = this.stage.reducedMotion ? .32 : 0;
      this.lastScorer = state.lastScorer;
      if (this.lastScorer !== null) {
        const color = this.lastScorer === 0 ? INK.blue : INK.red;
        for (const child of this.goalPrints[this.lastScorer].children) (child as Mesh).material = this.stage.material(color);
      }
    }
    this.goalAge = Math.min(.32, this.goalAge + visualDt);
    const impulse = !fresh && !scored && Math.hypot(state.ball.vx - this.ballVX, state.ball.vy - this.ballVZ) > 1.1;
    this.ballRebound = this.stage.reducedMotion ? .34 : Math.min(.34, this.ballRebound + visualDt);
    if (this.jelly && !this.stage.reducedMotion && visualDt > 0 && (impulse || scored)) this.ballRebound = 0;
    this.drawRailImpacts(state, impacts, visualDt, fresh);
    const cooldown = state.robots[0].cooldown;
    this.dashArc.geometry.setDrawRange(0, 6 * Math.floor(64 * clamp(1 - cooldown / DASH_COOLDOWN)));
    this.dashArc.material.color.setHex(this.jelly ? (cooldown ? 0x6875b7 : 0x431096) : (cooldown ? INK.paper : 0xffdf59));
    this.dashArrow.visible = cooldown === 0 && state.mode !== 'over';
    const ballProgress = this.ballRebound / .34;
    const ballSqueeze = ballProgress === 1 ? 0 : this.jelly ? .62 * gelRebound(ballProgress) : .14 * Math.sin(Math.PI * ballProgress);
    this.ball.scale.set(1 + ballSqueeze * .5, 1 - ballSqueeze, 1 + ballSqueeze * .5);
    for (const side of [0, 1] as const) {
      const robot = state.robots[side], view = this.robots[side], speed = Math.hypot(robot.vx, robot.vy);
      this.contactAge[side] = Math.min(contactDuration, this.contactAge[side] + visualDt);
      if (impulse && visualDt > 0 && state.kickoff === 0 && Math.hypot(state.ball.x - robot.x, state.ball.y - robot.y) < ROBOT_RADIUS + BALL_RADIUS + .10) this.contactAge[side] = 0;
      view.pose.position.set(robot.x, 0, robot.y);
      view.pose.rotation.y = Math.atan2(robot.facingX, robot.facingY);
      const target = this.stage.reducedMotion ? 0 : robot.dashLeft > 0 ? -.14 : -Math.min(1, speed / 4.6) * .035;
      view.shell.rotation.x += (target - view.shell.rotation.x) * (1 - Math.exp(-visualDt * 26));
      if (Math.abs(target - view.shell.rotation.x) < .001) view.shell.rotation.x = target;
      if (this.jelly) {
        const compression = this.stage.reducedMotion ? 0 : .60 * gelRebound(this.contactAge[side] / contactDuration);
        const dash = !this.stage.reducedMotion && robot.dashLeft > 0 ? .32 : 0;
        view.shell.scale.set(1 + compression * .48 - dash * .28, (1 - compression) * (1 - dash), 1 + compression * .5 + dash);
        view.shell.position.z = -compression * .23;
      } else view.shell.position.z = this.stage.reducedMotion ? 0 : -.035 * Math.sin(this.contactAge[side] / .14 * Math.PI);
      view.shell.position.y = state.mode === 'over' && state.winner === side ? .09 * settle(this.goalAge / .24) : 0;
      if (!this.stage.reducedMotion && visualDt > 0) {
        const forward = robot.vx * robot.facingX + robot.vy * robot.facingY;
        for (const wheel of view.wheels) wheel.rotation.y += forward * visualDt / .19;
      }
      for (const image of this.afterimages[side]) {
        image.life = Math.max(0, image.life - visualDt);
        image.group.visible = image.life > 0 && !this.stage.reducedMotion;
        image.material.opacity = image.life / .22 * .28;
      }
      if (robot.dashLeft > 0 && visualDt > 0 && !this.stage.reducedMotion) {
        this.trailClock[side] += visualDt;
        if (this.trailClock[side] >= .045) {
          this.trailClock[side] %= .045;
          const image = this.afterimages[side][this.trailIndex[side]++ % 3];
          image.life = .22;
          image.material.opacity = .28;
          image.group.visible = true;
          image.group.position.set(robot.x - robot.facingX * .3, 0, robot.y - robot.facingY * .3);
          image.group.rotation.y = view.pose.rotation.y;
        }
      } else this.trailClock[side] = 0;
      const stamp = this.goalPrints[side];
      stamp.visible = this.lastScorer === side && this.goalAge < .32;
      stamp.scale.set(.20 + .80 * settle(this.goalAge / .22), 1, 1 - settle(this.goalAge / .32));
      const flash = this.goalAge < .32 && this.lastScorer === side;
      const color = flash ? side === 0 ? INK.blue : INK.red : side === 0 ? INK.red : INK.blue;
      for (const cap of this.goalCaps[side]) cap.material = this.stage.material(color, flash ? color : 0);
    }
    if (!fresh && !scored && !this.stage.reducedMotion && visualDt > 0) {
      this.ballSpin.rotation.x += (state.ball.y - this.ball.position.z) / BALL_RADIUS;
      this.ballSpin.rotation.z -= (state.ball.x - this.ball.position.x) / BALL_RADIUS;
    }
    this.ball.position.set(state.ball.x, BALL_RADIUS * (1 - ballSqueeze) + .02, state.ball.y);
    this.ballVX = state.ball.vx;
    this.ballVZ = state.ball.vy;
    this.serial = state.goalSerial;
    this.elapsed = state.elapsed;
  }

  get animating() {
    const contactDuration = this.jelly ? .34 : .14;
    if (this.goalAge < .32 || this.contactAge[0] < contactDuration || this.contactAge[1] < contactDuration ||
      this.ballRebound < .34 || this.rails.some(rail => rail.impact)) return true;
    for (const robot of this.robots) if (Math.abs(robot.shell.rotation.x) > .001) return true;
    for (const images of this.afterimages) for (const image of images) if (image.life > 0) return true;
    return false;
  }

  inspect() {
    return {
      dashCharge: this.dashArc.geometry.drawRange.count / (6 * 64), dashArrow: this.dashArrow.visible,
      wallImpacts: this.rails.flatMap(({ impact, kind, age, object, rest }) =>
      impact ? [{ kind, body: impact.body, x: impact.x, y: impact.y, age, offset: object.position.distanceTo(rest) }] : []) };
  }
}
