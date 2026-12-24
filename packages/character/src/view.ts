import type { BodyPart, CharacterPose } from "./contract.ts";
import { EYE, FaceSolver } from "./face.ts";
import { decodeFace } from "./face-data.ts";
import { readGlb, type GlbMesh } from "./glb.ts";
import { BONES, RigPose, boneIndex } from "./rig.ts";

/**
 * Draws Studigo with plain WebGL 2, so the same view runs on a web canvas, in
 * expo-gl and in a game's off-screen texture. It draws poses and decides nothing.
 */

export interface Shot { at: readonly [number, number, number]; yaw: number; pitch: number; distance: number; /** vertical field of view, degrees */ fov: number }
export interface ViewAssets { body: ArrayBuffer; face: ArrayBuffer; /** decoded picture for the body, from `bodyImage` */ image: TexImageSource }

/** The picture stored inside the body asset, for the platform to decode. */
export const bodyImage = (body: ArrayBuffer) => {
  const { image } = readGlb(body);
  if (!image) throw new Error("Body asset has no picture");
  return image;
};

const LIGHT = /* glsl */ `
precision highp float;
const vec3 KEY = vec3(0.3906, 0.6510, 0.6510), RIM = vec3(-0.5548, 0.4623, -0.6934);
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
/** Bright skin rolls off instead of clipping, which keeps it orange rather than pink. */
vec3 display(vec3 c) { vec3 over = max(c - 0.62, 0.0); c = clamp(min(c, 0.62) + 0.36 * (1.0 - exp(-over / 0.36)), 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
/** Soft clay light: wrapped key, warm bounce, a red edge where light passes through skin, and a rim. */
vec3 lit(vec3 colour, vec3 n, vec3 v, float sky, float soft, float shine, float tight) {
  float nl = dot(n, KEY), wrap = 0.35 * soft, d = max(0.0, (nl + wrap) / (1.0 + wrap));
  d = d * d * (3.0 - 2.0 * d) * 0.35 + d * 0.65;
  float edge = max(0.0, 1.0 - abs(nl + 0.05) / 0.45) * soft;
  float spec = shine * pow(max(0.0, dot(n, normalize(KEY + v))), tight);
  float rim = pow(1.0 - max(0.0, dot(n, v)), 3.2) * max(0.0, dot(n, RIM) * 0.6 + 0.4) * 0.28 * sky;
  vec3 ambient = mix(vec3(0.2, 0.1, 0.055), vec3(0.4, 0.345, 0.3), 0.5 + 0.5 * n.y) * sky;
  vec3 c = colour * (ambient + vec3(1.06, 0.965, 0.83) * d * (0.6 + 0.4 * sky) + edge * vec3(0.16, 0.035, 0.0)) + spec + rim * vec3(1.0, 0.86, 0.7) * (colour * 0.7 + 0.3);
  return vec3(c.r * 0.95, c.g * 0.96 + c.r * 0.045, c.b * 0.96 + c.r * 0.02);
}`;

/** Fine bumps in the skin, like the film's. They fade out before they could shimmer at small sizes. */
const PORES = /* glsl */ `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bumps(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 pores(vec3 n, vec3 at, vec3 world) {
  vec3 p = at * 230.0, dx = dFdx(world), dy = dFdy(world);
  float near = 1.0 - smoothstep(0.3, 0.75, length(fwidth(p)));
  if (near <= 0.0) return n;
  float h = bumps(p) * 0.00036 * near, hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  return normalize(abs(det) * n - sign(det) * (hx * r1 + hy * r2));
}`;

const BODY_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec2 uv; layout(location=3) in vec4 joints; layout(location=4) in vec4 weights; layout(location=5) in vec4 shade;
uniform mat4 camera; uniform vec4 bone[${BONES.length * 3}]; uniform vec4 box;
out vec3 vNormal, vWorld; out vec2 vUv; out vec2 vSky;
void main() {
  vec4 p = vec4(position * box.w + box.xyz, 1.0);
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
  float flame = 0.0;
  for (int i = 0; i < 4; i++) {
    int j = int(joints[i]) * 3; float w = weights[i];
    a += bone[j] * w; b += bone[j + 1] * w; c += bone[j + 2] * w;
    if (j == ${boneIndex("flame") * 3}) flame += w;
  }
  vWorld = vec3(dot(a, p), dot(b, p), dot(c, p));
  vNormal = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal));
  vUv = uv; vSky = vec2(shade.r, flame);
  gl_Position = camera * vec4(vWorld, 1.0);
}`;
const BODY_FS = /* glsl */ `#version 300 es
${LIGHT}
in vec3 vNormal, vWorld; in vec2 vUv; in vec2 vSky;
uniform sampler2D picture; uniform vec3 eye; uniform float flicker;
out vec4 frag;
void main() {
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal), v = normalize(eye - vWorld), colour = texture(picture, vUv).rgb;
  vec3 c = lit(colour, n, v, vSky.x, 1.0, 0.12, 24.0);
  c = mix(c, colour * (1.25 + flicker * 0.18) + vec3(0.1, 0.04, 0.0), smoothstep(0.6, 0.95, vSky.y));
  frag = vec4(display(c), 1.0);
}`;
const FACE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec3 colour; layout(location=3) in vec3 finish;
uniform mat4 camera; uniform vec4 head[3]; uniform vec3 eye;
out vec3 vNormal, vWorld, vColour, vLocal; out vec2 vFinish;
void main() {
  vec4 p = vec4(position, 1.0);
  vWorld = vec3(dot(head[0], p), dot(head[1], p), dot(head[2], p));
  vNormal = vec3(dot(head[0].xyz, normal), dot(head[1].xyz, normal), dot(head[2].xyz, normal));
  vColour = colour; vFinish = finish.xy; vLocal = position;
  gl_Position = camera * vec4(vWorld, 1.0);
  vec4 nearer = camera * vec4(vWorld + normalize(eye - vWorld) * finish.z, 1.0);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;
const FACE_FS = /* glsl */ `#version 300 es
${LIGHT}${PORES}
in vec3 vNormal, vWorld, vColour, vLocal; in vec2 vFinish;
uniform vec3 eye;
out vec4 frag;
void main() {
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal), v = normalize(eye - vWorld), colour = linear(max(vColour, 0.0));
  float g = vFinish.x, wet = step(0.02, g), inside = max(0.0, -g);
  if (abs(g) < 0.01) n = pores(n, vLocal, vWorld);
  vec3 c = lit(colour, n, v, vFinish.y, mix(1.0, 0.35, wet), mix(0.12, 0.1 + g * 0.5, wet), mix(24.0, 30.0 + g * 50.0, wet));
  frag = vec4(display(mix(c, colour * 0.55, inside)), 1.0);
}`;
const EYE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in float shade;
uniform mat4 camera; uniform vec4 head[3];
out vec3 vLocal, vWorld; out float vShade;
void main() {
  vec4 p = vec4(position, 1.0);
  vWorld = vec3(dot(head[0], p), dot(head[1], p), dot(head[2], p));
  vLocal = position; vShade = shade;
  gl_Position = camera * vec4(vWorld, 1.0);
}`;
const EYE_FS = /* glsl */ `#version 300 es
${LIGHT}
in vec3 vLocal, vWorld; in float vShade;
uniform vec3 eye, centre, gaze; uniform vec4 head[3]; uniform float pupil;
out vec4 frag;
vec3 local(vec3 w) { return vec3(head[0].x * w.x + head[1].x * w.y + head[2].x * w.z, head[0].y * w.x + head[1].y * w.y + head[2].y * w.z, head[0].z * w.x + head[1].z * w.y + head[2].z * w.z); }
float spot(vec3 n, vec3 r, vec2 at, float size) {
  vec3 side = normalize(vec3(r.z, 0.0, -r.x)), up = vec3(-r.y * r.x, 1.0 - r.y * r.y, -r.y * r.z);
  return 1.0 - smoothstep(size - 0.03, size + 0.03, acos(min(1.0, dot(n, normalize(r + side * at.x + up * at.y)))));
}
void main() {
  vec3 n = normalize(vLocal - centre), v = normalize(local(normalize(eye - vWorld)));
  float across = min(1.0, dot(n, gaze)), angle = acos(across), ring = angle / ${EYE.iris.toFixed(4)}, soft = max(fwidth(ring), 0.012);
  float height = dot(n, normalize(vec3(0.0, 1.0, 0.0) - gaze.y * gaze)) / max(1e-4, sin(angle)), hole = 0.6 * (1.0 + 0.14 * pupil);
  vec3 iris = mix(linear(vec3(0.56, 0.28, 0.08)), linear(vec3(0.95, 0.6, 0.19)), (1.0 - smoothstep(-1.0, 0.9, height)) * smoothstep(hole - 0.02, 0.88, ring));
  vec3 c = mix(mix(linear(vec3(0.05, 0.035, 0.04)), linear(vec3(0.25, 0.25, 0.29)), smoothstep(-0.7, 1.0, height) * smoothstep(0.0, hole, ring)), iris, smoothstep(hole - 0.03, hole + 0.05, ring));
  c = mix(c, linear(vec3(0.12, 0.05, 0.03)), smoothstep(0.86, 0.97, ring));
  c = mix(c, linear(vec3(1.0, 0.985, 0.96)), smoothstep(1.0 - soft - 0.02, 1.0 + soft + 0.02, ring));
  vec3 key = normalize(local(KEY));
  c *= (0.55 + 0.6 * max(0.0, dot(n, key) * 0.5 + 0.5)) * vec3(vShade, vShade * (0.93 + 0.07 * vShade), vShade * (0.9 + 0.1 * vShade));
  vec3 r = normalize(v * 0.45 + gaze * 0.55);
  float big = spot(n, r, vec2(0.05, 0.22), 0.1), small = spot(n, r, vec2(-0.17, -0.25), 0.05) * 0.3;
  frag = vec4(display(mix(c, vec3(0.55 + 0.45 * vShade), big) + small * 0.5), 1.0);
}`;
const GROUND_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 corner; uniform mat4 camera; uniform vec4 spot; out vec2 vAt;
void main() { vAt = corner; gl_Position = camera * vec4(spot.x + corner.x * spot.z, 0.0, spot.y + corner.y * spot.w, 1.0); }`;
const GROUND_FS = /* glsl */ `#version 300 es
precision highp float; in vec2 vAt; uniform float strength; out vec4 frag;
void main() { float d = max(0.0, 1.0 - length(vAt)); frag = vec4(vec3(0.06, 0.03, 0.05) * d, 1.0) * d * d * strength; }`;

type Program = { id: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };

export class CharacterView {
  readonly face: FaceSolver;
  readonly rig = new RigPose();
  private readonly gl: WebGL2RenderingContext;
  private readonly body: GlbMesh;
  private readonly bones = new Float32Array(BONES.length * 12);
  private readonly box: [number, number, number, number];
  private readonly programs: { body: Program; face: Program; eye: Program; ground: Program };
  private readonly arrays: { body: WebGLVertexArrayObject; face: WebGLVertexArrayObject; eye: WebGLVertexArrayObject; ground: WebGLVertexArrayObject };
  private readonly live: { position: WebGLBuffer; normal: WebGLBuffer; shade: WebGLBuffer };
  private readonly buffers: WebGLBuffer[] = [];
  private readonly picture: WebGLTexture;
  private time = 0;
  private camera: Float32Array = new Float32Array(16);
  private aspect = 1;

  constructor(gl: WebGL2RenderingContext, assets: ViewAssets) {
    this.gl = gl;
    this.body = readGlb(assets.body);
    BONES.forEach((b, i) => { if (this.body.joints[i] !== b.name) throw new Error(`Body asset has ${this.body.joints[i]} where the rig expects ${b.name}`); });
    const { bind } = this.body;
    this.box = [bind[12]! + BONES[0]!.at[0], bind[13]! + BONES[0]!.at[1], bind[14]! + BONES[0]!.at[2], bind[0]!];
    this.face = new FaceSolver(decodeFace(assets.face));
    this.programs = { body: this.program(BODY_VS, BODY_FS), face: this.program(FACE_VS, FACE_FS), eye: this.program(EYE_VS, EYE_FS), ground: this.program(GROUND_VS, GROUND_FS) };

    const a = this.body.attributes, f = this.face;
    const bodyArray = this.array();
    (["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0", "COLOR_0"] as const).forEach((name, i) => { const x = a[name]!; this.attribute(i, x.data, x.size, x.type, x.normalized, x.stride); });
    this.indices(this.body.index);
    const faceArray = this.array();
    const position = this.attribute(0, f.position, 3, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW), normal = this.attribute(1, f.normal, 3, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW);
    this.attribute(2, f.colour, 3, gl.FLOAT);
    const finish = new Float32Array(f.count * 3);
    for (let i = 0; i < f.count; i++) { finish[i * 3] = f.gloss[i]!; finish[i * 3 + 1] = f.sky[i]!; finish[i * 3 + 2] = f.ahead[i]!; }
    this.attribute(3, finish, 3, gl.FLOAT);
    this.indices(f.index);
    const eyeArray = this.array();
    this.attribute(0, f.ball.position, 3, gl.FLOAT);
    const shade = this.attribute(1, f.ball.shade, 1, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW);
    this.indices(f.ball.index);
    const groundArray = this.array();
    this.attribute(0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, gl.FLOAT);
    gl.bindVertexArray(null);
    this.arrays = { body: bodyArray, face: faceArray, eye: eyeArray, ground: groundArray };
    this.live = { position, normal, shade };

    this.picture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, assets.image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Which part of him is at a point of the last frame, from -1 to 1 across the canvas, y up. */
  part(x: number, y: number): BodyPart | null { return partAt(this.camera, this.bones, this.aspect, x, y); }

  /** Draws one frame into the current framebuffer, over a transparent background. */
  draw(pose: CharacterPose, shot: Shot, width: number, height: number, dt = 0) {
    const { gl, face, rig, programs: p, arrays, live, bones } = this;
    this.time += dt;
    face.solve(pose.face); rig.solve(pose.body); rig.matrices(bones);
    const { matrix, eye } = lens(shot, width / height);
    this.camera = matrix; this.aspect = width / height;
    const head = bones.subarray(boneIndex("head") * 12, boneIndex("head") * 12 + 12);

    gl.viewport(0, 0, width, height);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(p.ground.id); gl.bindVertexArray(arrays.ground);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const up = Math.max(0, pose.body.rootY), near = 1 / (1 + up * 2.2);
    gl.uniformMatrix4fv(p.ground.at("camera"), false, matrix);
    gl.uniform4f(p.ground.at("spot"), pose.body.rootX + pose.body.hipsX, 0.32 + pose.body.rootZ, 0.62 * (1 + up * 0.5), 0.42 * (1 + up * 0.5));
    gl.uniform1f(p.ground.at("strength"), 0.62 * near);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND); gl.depthMask(true);

    gl.useProgram(p.body.id); gl.bindVertexArray(arrays.body);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.uniform1i(p.body.at("picture"), 0);
    gl.uniformMatrix4fv(p.body.at("camera"), false, matrix); gl.uniform3fv(p.body.at("eye"), eye);
    gl.uniform4fv(p.body.at("bone"), bones); gl.uniform4fv(p.body.at("box"), this.box);
    gl.uniform1f(p.body.at("flicker"), Math.sin(this.time * 9.1) * 0.6 + Math.sin(this.time * 14.7) * 0.4);
    gl.drawElements(gl.TRIANGLES, this.body.index.length, this.body.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, 0);

    gl.useProgram(p.face.id); gl.bindVertexArray(arrays.face);
    this.refill(live.position, face.position); this.refill(live.normal, face.normal);
    gl.uniformMatrix4fv(p.face.at("camera"), false, matrix); gl.uniform3fv(p.face.at("eye"), eye); gl.uniform4fv(p.face.at("head"), head);
    gl.drawElements(gl.TRIANGLES, face.index.length, gl.UNSIGNED_INT, 0);

    gl.useProgram(p.eye.id); gl.bindVertexArray(arrays.eye);
    this.refill(live.shade, face.ball.shade);
    gl.uniformMatrix4fv(p.eye.at("camera"), false, matrix); gl.uniform3fv(p.eye.at("eye"), eye); gl.uniform4fv(p.eye.at("head"), head); gl.uniform1f(p.eye.at("pupil"), face.pupil);
    const half = face.ball.index.length / 2;
    for (let q = 0; q < 2; q++) {
      gl.uniform3f(p.eye.at("centre"), EYE.x * (q ? -1 : 1), EYE.y, EYE.z); gl.uniform3fv(p.eye.at("gaze"), face.gaze, q * 3, 3);
      gl.drawElements(gl.TRIANGLES, half, gl.UNSIGNED_INT, q * half * 4);
    }
    gl.bindVertexArray(null);
  }

  dispose() {
    const { gl } = this;
    for (const p of Object.values(this.programs)) gl.deleteProgram(p.id);
    for (const a of Object.values(this.arrays)) gl.deleteVertexArray(a);
    for (const b of this.buffers) gl.deleteBuffer(b);
    gl.deleteTexture(this.picture);
  }

  private refill(buffer: WebGLBuffer, data: Float32Array) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, data);
  }
  private array() { const a = this.gl.createVertexArray()!; this.gl.bindVertexArray(a); return a; }
  private buffer(target: number, data: ArrayBufferView, usage: number) {
    const b = this.gl.createBuffer()!;
    this.gl.bindBuffer(target, b); this.gl.bufferData(target, data, usage); this.buffers.push(b);
    return b;
  }
  private attribute(i: number, data: ArrayBufferView, size: number, type: number, normalized = false, stride = 0, usage: number = this.gl.STATIC_DRAW) {
    const b = this.buffer(this.gl.ARRAY_BUFFER, data, usage);
    this.gl.enableVertexAttribArray(i); this.gl.vertexAttribPointer(i, size, type, normalized, stride, 0);
    return b;
  }
  private indices(data: Uint16Array | Uint32Array) { this.buffer(this.gl.ELEMENT_ARRAY_BUFFER, data, this.gl.STATIC_DRAW); }
  private program(vertex: string, fragment: string): Program {
    const { gl } = this, id = gl.createProgram()!, known = new Map<string, WebGLUniformLocation | null>();
    const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(id, s);
      return s;
    });
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Character shader failed: ${gl.getProgramInfoLog(id)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(" ")}`);
    shaders.forEach((s) => gl.deleteShader(s));
    return { id, at: (name) => { if (!known.has(name)) known.set(name, gl.getUniformLocation(id, name)); return known.get(name)!; } };
  }
}

/** Balls that stand in for what a finger can land on: part, bone, centre at rest, radius. */
const TOUCHABLE: readonly (readonly [BodyPart, string, readonly [number, number, number], number])[] = [
  ["head", "head", [0, 1.22, 0.36], 0.29], ["belly", "belly", [0, 0.6, 0.36], 0.21], ["belly", "chest", [0, 0.82, 0.32], 0.18],
  ...([["L", 1], ["R", -1]] as const).flatMap(([S, s]) => [["ear", `finTop${S}`, [0.3 * s, 1.5, 0.22], 0.14], ["ear", `finMid${S}`, [0.36 * s, 1.25, 0.22], 0.1], ["ear", `finLow${S}`, [0.33 * s, 1.1, 0.24], 0.08]] as const),
  ["tail", "tail2", [-0.26, 0.18, -0.35], 0.14], ["tail", "tail3", [-0.42, 0.3, -0.48], 0.13], ["tail", "tail4", [-0.51, 0.46, -0.55], 0.12], ["tail", "tail5", [-0.56, 0.62, -0.6], 0.11], ["tail", "flame", [-0.6, 0.76, -0.625], 0.12],
];

/** The nearest part under a point, or null when it misses him. */
export function partAt(camera: Float32Array, bones: Float32Array, aspect: number, x: number, y: number): BodyPart | null {
  let found: BodyPart | null = null, nearest = Infinity;
  for (const [part, bone, [px, py, pz], radius] of TOUCHABLE) {
    const o = boneIndex(bone) * 12, at = [0, 4, 8].map((r) => bones[o + r]! * px + bones[o + r + 1]! * py + bones[o + r + 2]! * pz + bones[o + r + 3]!);
    const to = (r: number) => camera[r]! * at[0]! + camera[4 + r]! * at[1]! + camera[8 + r]! * at[2]! + camera[12 + r]!, w = to(3);
    const reach = (radius * Math.hypot(camera[1]!, camera[5]!, camera[9]!)) / w;
    if (w < nearest && Math.hypot((to(0) / w - x) * aspect, to(1) / w - y) < reach) { nearest = w; found = part; }
  }
  return found;
}

/** Camera matrix, column by column, and the camera's position. */
export function lens(s: Shot, aspect: number): { matrix: Float32Array; eye: Float32Array } {
  const [ax, ay, az] = s.at, cp = Math.cos(s.pitch), z = [Math.sin(s.yaw) * cp, Math.sin(s.pitch), Math.cos(s.yaw) * cp] as const;
  const eye = [ax + z[0] * s.distance, ay + z[1] * s.distance, az + z[2] * s.distance] as const, l = Math.hypot(z[0], z[2]), x = [z[2] / l, 0, -z[0] / l] as const;
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]] as const;
  const f = 1 / Math.tan((s.fov * Math.PI) / 360), n = Math.max(0.05, s.distance - 1.6), r = s.distance + 2.4, a = (r + n) / (n - r), b = (2 * r * n) / (n - r);
  const d = (v: readonly [number, number, number]) => v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2], g = f / aspect, dz = d(z);
  return {
    eye: Float32Array.from(eye),
    matrix: new Float32Array([g * x[0], f * y[0], a * z[0], -z[0], g * x[1], f * y[1], a * z[1], -z[1], g * x[2], f * y[2], a * z[2], -z[2], -g * d(x), -f * d(y), -a * dz + b, dz]),
  };
}
