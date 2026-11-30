import { MeshPhysicalMaterial, type Group, type MeshPhysicalMaterialParameters } from 'three';
import type { Stage } from './stage';

export function gelDrop(stage: Stage, parent: Group, color: number, radius: number, x: number, y: number, z: number) {
  const mesh = stage.shape('sphere', radius, color);
  mesh.material = stage.gelMaterial(color);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/** A damped spring with exact start and end poses. */
export function gelSpring(progress: number) {
  const time = Math.max(0, Math.min(1, progress));
  return 1 - Math.cos(time * Math.PI * 4.5) * (1 - time) ** 3;
}

/** A squash followed by smaller elastic rebounds. */
export function gelRebound(progress: number) {
  const time = Math.max(0, Math.min(1, progress));
  return Math.sin(time * Math.PI * 4.2) * (1 - time) ** 1.6;
}

const gelSurface = /* glsl */ `
  vec3 gelView = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
  float facing = clamp(dot(normal, gelView), 0.0, 1.0);
  float gelRim = pow(1.0 - facing, 1.52);
  vec3 gelTint = sqrt(max(diffuseColor.rgb, vec3(0.0)));
  vec3 body = mix(outgoingLight, gelTint * 0.97, 0.34);
  float lowerEdge = smoothstep(0.12, 0.92, -normal.y);
  body = mix(body, diffuseColor.rgb * 0.67, gelRim * 0.47 + lowerEdge * 0.16);

  vec3 softbox = normalize(vec3(-0.47, 0.62, 0.62));
  float peak = pow(max(dot(normal, softbox), 0.0), 31.0);
  vec2 reflection = normal.xy - vec2(0.46, 0.47);
  reflection.x += reflection.y * 0.4;
  reflection *= vec2(2.9, 7.5);
  float sheen = exp(-dot(reflection, reflection)) * smoothstep(0.24, 0.62, facing);
  vec3 backlight = normalize(vec3(0.56, -0.63, 0.44));
  float glow = pow(max(dot(normal, backlight), 0.0), 7.0);
  outgoingLight = body + vec3(1.0, 0.93, 0.98) * (1.19 * peak + 0.57 * sheen) + gelTint * (0.65 * glow);
  diffuseColor.a *= clamp(0.55 + 0.38 * gelRim + 0.24 * peak + 0.17 * sheen + 0.13 * glow, 0.0, 0.98);
  #include <opaque_fragment>
`;

/** A translucent candy shell using the existing lights and framebuffer blending. */
export class GelMaterial extends MeshPhysicalMaterial {
  constructor(parameters: MeshPhysicalMaterialParameters = {}) {
    super({ roughness: .27, clearcoat: .92, clearcoatRoughness: .12, ...parameters, transparent: true });
  }

  override onBeforeCompile(shader: Parameters<MeshPhysicalMaterial['onBeforeCompile']>[0]) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', gelSurface);
  }

  override customProgramCacheKey() { return 'aeroplay-gel'; }
}
