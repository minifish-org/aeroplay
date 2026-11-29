import { Color, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector2 } from 'three';

const gradientVertex = /* glsl */ `
  varying vec2 screen;

  void main() {
    screen = uv;
    gl_Position = vec4(position.xy, 0.99, 1.0);
  }
`;

const gradientFragment = /* glsl */ `
  uniform vec3 base;
  uniform vec3 lavender;
  uniform vec3 peach;
  uniform vec3 mint;
  varying vec2 screen;

  float glow(vec2 center, vec2 spread) {
    vec2 offset = (screen - center) * spread;
    return exp(-dot(offset, offset));
  }

  void main() {
    vec3 color = mix(base, lavender, 0.52 * glow(vec2(0.04, 0.86), vec2(2.5, 2.8)));
    color = mix(color, peach, 0.58 * glow(vec2(0.95, 0.15), vec2(2.7, 3.2)));
    color = mix(color, mint, 0.48 * glow(vec2(0.20, 0.03), vec2(2.3, 3.6)));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const jellyVertex = /* glsl */ `
  uniform float time;
  uniform float phase;
  uniform float softness;
  varying vec3 surfaceNormal;
  varying vec3 localSurface;

  vec3 soften(vec3 point) {
    vec3 axes = pow(abs(point), vec3(6.0));
    float roundBox = pow(axes.x + axes.y + axes.z, -1.0 / 6.0);
    float wave = sin(3.8 * point.x + time * 1.58 + phase) * cos(4.1 * point.y - time * 1.17);
    float ripple = sin(4.3 * point.z + 3.4 * point.y + time * 1.78 + phase);
    return point * mix(1.0, roundBox, softness) * (1.0 + 0.083 * wave + 0.035 * ripple);
  }

  void main() {
    vec3 axis = abs(normal.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 tangent = normalize(cross(axis, normal));
    vec3 bitangent = cross(normal, tangent);
    vec3 shape = soften(position);
    vec3 slopeX = soften(normalize(position + 0.006 * tangent)) - shape;
    vec3 slopeY = soften(normalize(position + 0.006 * bitangent)) - shape;
    surfaceNormal = normalMatrix * normalize(cross(slopeX, slopeY));
    localSurface = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(shape, 1.0);
  }
`;

const jellyFragment = /* glsl */ `
  uniform vec3 tint;
  uniform float opacity;
  uniform float phase;
  varying vec3 surfaceNormal;
  varying vec3 localSurface;

  float trappedBubble(vec2 center, float radius) {
    vec2 offset = (localSurface.xy - center) / radius;
    float edge = 1.0 - smoothstep(0.05, 0.28, abs(length(offset) - 0.75));
    float glint = 1.0 - smoothstep(0.0, 0.40, length(offset - vec2(-0.28, 0.32)));
    return edge * 0.34 + glint * 0.55;
  }

  void main() {
    vec3 normal = normalize(surfaceNormal);
    float facing = max(0.0, normal.z);
    float rim = pow(1.0 - facing, 2.0);
    vec3 light = vec3(1.0, 0.98, 0.99);
    vec3 color = mix(tint, light, 0.21 + 0.34 * facing);
    color *= 0.86 + 0.14 * smoothstep(-0.60, 0.53, normal.y);

    vec2 reflection = normal.xy - vec2(-0.37, 0.54);
    reflection.x -= 0.75 * reflection.y;
    reflection *= vec2(3.3, 8.7);
    float glint = exp(-dot(reflection, reflection)) * smoothstep(0.27, 0.54, facing);
    vec3 fill = normalize(vec3(0.62, 0.47, 0.65));
    float sheen = pow(max(0.0, dot(normal, fill)), 26.0);
    float brightEdge = smoothstep(0.09, 0.66, dot(normal, vec3(0.57, -0.72, 0.1)));
    float lightBand = (normal.y + 0.56 - 0.18 * normal.x) * 11.0;
    float caustic = exp(-lightBand * lightBand) * smoothstep(0.14, 0.51, facing) * brightEdge;
    float bubbles = trappedBubble(vec2(-0.39, -0.27 + 0.09 * sin(phase)), 0.085)
      + trappedBubble(vec2(0.18 + 0.12 * cos(phase), -0.39), 0.065)
      + trappedBubble(vec2(0.51, 0.19 + 0.15 * sin(phase)), 0.05);
    bubbles *= smoothstep(0.22, 0.49, facing);
    color = mix(color, tint * 0.77, rim * (1.0 - brightEdge) * 0.32);
    color = mix(color, light, clamp(0.86 * glint + 0.56 * sheen + rim * brightEdge * 0.48 + 0.34 * caustic + 0.58 * bubbles, 0.0, 1.0));

    float edge = smoothstep(0.01, 0.17, facing);
    float alpha = opacity * edge * (0.53 + 0.40 * rim + 0.30 * (glint + sheen) + 0.19 * bubbles);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

const pieces = [
  { landscape: [.042, .26], portrait: [.01, .21], radius: .43, stretch: [1, .83, .71], tilt: -.36, phase: .5, color: 0xa06ef3, opacity: .93, softness: .55 },
  { landscape: [.97, .22], portrait: [.98, .28], radius: .30, stretch: [1, .91, .78], tilt: .28, phase: 2, color: 0xffa65b, opacity: .87, softness: .48 },
  { landscape: [.974, .80], portrait: [.95, .86], radius: .48, stretch: [1, .87, .79], tilt: -.46, phase: 3.8, color: 0xf26fa9, opacity: .92, softness: .55 },
  { landscape: [.075, .90], portrait: [.05, .79], radius: .34, stretch: [.94, .80, .75], tilt: .29, phase: 5.1, color: 0x42cbb0, opacity: .86, softness: .53 },
  { landscape: [.15, .51], portrait: [.11, .37], radius: .073, stretch: [.89, 1, 1], tilt: -.20, phase: 2.4, color: 0xbd8eff, opacity: .76, softness: .12 },
  { landscape: [.83, .65], portrait: [.88, .71], radius: .092, stretch: [1, .94, .86], tilt: .42, phase: 5.4, color: 0xf49ccc, opacity: .70, softness: .20 },
  { landscape: [.19, .79], portrait: [.22, .91], radius: .054, stretch: [1, 1, 1], tilt: .36, phase: 1.4, color: 0x72d7c8, opacity: .73, softness: .10 },
];

/** A decorative pass behind the game, sharing the stage's renderer. */
export class JellyBackdrop {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, .1, 30);
  private gradient = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    vertexShader: gradientVertex,
    fragmentShader: gradientFragment,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      base: { value: new Color(0xfffaff) },
      lavender: { value: new Color(0xe0d2fc) },
      peach: { value: new Color(0xffdedf) },
      mint: { value: new Color(0xd3f7ee) },
    },
  }));
  private sphere = new SphereGeometry(1, 40, 32);
  private time = { value: 0 };
  private centers = pieces.map(() => new Vector2());
  private jellies = pieces.map(piece => new Mesh(this.sphere, new ShaderMaterial({
    vertexShader: jellyVertex,
    fragmentShader: jellyFragment,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      time: this.time,
      phase: { value: piece.phase },
      softness: { value: piece.softness },
      tint: { value: new Color(piece.color) },
      opacity: { value: piece.opacity },
    },
  })));
  private aspect = 0;
  private unit = 1;

  constructor() {
    this.camera.position.z = 10;
    this.gradient.frustumCulled = false;
    this.jellies.forEach(jelly => { jelly.frustumCulled = false; });
    this.scene.add(this.gradient, ...this.jellies);
  }

  resize(width: number, height: number) {
    const aspect = Math.max(width, 1) / Math.max(height, 1);
    if (aspect === this.aspect) return;
    this.aspect = aspect;
    this.unit = Math.min(aspect, 1);
    this.camera.left = -aspect;
    this.camera.right = aspect;
    this.camera.updateProjectionMatrix();
    pieces.forEach((piece, index) => {
      const [x, y] = aspect < 1 ? piece.portrait : piece.landscape;
      this.centers[index].set((2 * x - 1) * aspect, 1 - 2 * y);
    });
    this.update(this.time.value);
  }

  update(seconds: number) {
    this.time.value = seconds;
    this.jellies.forEach((jelly, index) => {
      const { phase, tilt, radius, stretch } = pieces[index];
      const center = this.centers[index];
      const squash = Math.sin(seconds * 2.36 + phase) * 0.096;
      const size = radius * this.unit;
      jelly.scale.set(size * stretch[0] * (1 + squash), size * stretch[1] * (1 - squash), size * stretch[2]);
      jelly.position.set(
        center.x + Math.sin(seconds * .76 + phase) * .043 * this.unit,
        center.y + Math.cos(seconds * .92 + phase) * .066 * this.unit,
        0,
      );
      jelly.rotation.set(.29 + .16 * Math.sin(seconds * .49 + phase), -.35 + .19 * Math.cos(seconds * .60 + phase), tilt + .12 * Math.sin(seconds * .64 + phase));
    });
  }

  dispose() {
    this.scene.clear();
    this.gradient.geometry.dispose();
    this.gradient.material.dispose();
    this.sphere.dispose();
    this.jellies.forEach(jelly => jelly.material.dispose());
  }
}
