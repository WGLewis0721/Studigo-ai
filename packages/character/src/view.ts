import type { BodyPart, CharacterPose } from "./contract.ts";
import { EYE, FaceSolver } from "./face.ts";
import { decodeFace } from "./face-data.ts";
import { readGlb, type GlbMesh } from "./glb.ts";
import { BONES, RigPose, boneIndex } from "./rig.ts";
import { BODY_FS, BODY_VS, EYE_FS, EYE_VS, FACE_FS, FACE_VS, FIRE, FIRE_FS, FIRE_VS, GEAR_FS, GEAR_VS, GROUND_FS, GROUND_VS, SHADE_BODY, SHADE_FACE, TRIAL_FS, TRIAL_VS } from "./shaders.ts";

/**
 * Draws Studigo with plain WebGL 2, so the same view runs on a web canvas, in
 * expo-gl and in a game's off-screen texture. It draws poses and decides nothing.
 */

export interface Shot { at: readonly [number, number, number]; yaw: number; pitch: number; distance: number; /** vertical field of view, degrees */ fov: number }
export interface ViewAssets { body: ArrayBuffer; face: ArrayBuffer; /** the decoded pictures from `bodyImages`, in the same order */ images: readonly TexImageSource[] }

/** The pictures stored inside the body asset, for the platform to decode: his colours, his relief and the embroidery on his vest. */
export const bodyImages = (body: ArrayBuffer) => {
  const { images } = readGlb(body);
  if (images.length !== 3) throw new Error(`Body asset has ${images.length} pictures where the view expects 3`);
  return images;
};

/** How a piece is coloured and what it is made of. One shape takes any of these, so a new look never needs a new shape. */
export interface GearSkin {
  main: string; second: string; trim: string; detail: string;
  /** How much of `second` shows at a point, 0 to 1. Both numbers run 0 to 1 across the pattern. */
  pattern?: (u: number, v: number) => number;
  finish?: { rough?: number; metal?: number; glow?: number; rainbow?: number; grain?: number };
}
interface Gear { mesh: GlbMesh; bone: number; array: WebGLVertexArrayObject; buffers: WebGLBuffer[]; pattern: WebGLTexture; colours: Record<"main_" | "second" | "trim" | "detail", Float32Array>; finish: readonly number[]; grain: number }

/** The middle of each upper arm at its shoulder and at its elbow, the bones that carry that point, and how much room it needs. */
const SLEEVES: readonly { at: readonly number[]; held: readonly (readonly [string, number])[]; radius: number }[] = (["L", "R"] as const).flatMap((S) => [
  { at: BONES[boneIndex(`arm${S}`)]!.at, held: [[`arm${S}`, 1]] as const, radius: 0.087 },
  { at: S === "L" ? [0.402, 0.705, 0.319] : [-0.372, 0.703, 0.31], held: [[`arm${S}`, 0.5], [`fore${S}`, 0.5]] as const, radius: 0.092 }
]);

/** Seen from the side, the far eye would show only the rim of its colour. It turns a little towards whoever is looking, as a drawn one does. */
function toward(gaze: Float32Array, q: number, head: Float32Array, eye: ArrayLike<number>): [number, number, number] {
  const from = [eye[0]! - head[3]!, eye[1]! - head[7]!, eye[2]! - head[11]!], along = (c: number) => head[c]! * from[0]! + head[4 + c]! * from[1]! + head[8 + c]! * from[2]!;
  const round = Math.atan2(along(0), along(2)) * (q ? 1 : -1), t = Math.min(1, Math.max(0, (round - 0.2) / 0.5)), turn = (q ? 1 : -1) * FAR_EYE * t * t * (3 - 2 * t);
  const [x, y, z] = [gaze[q * 3]!, gaze[q * 3 + 1]!, gaze[q * 3 + 2]!];
  return [x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn)];
}
const FAR_EYE = 0.36;

/** Points along one side of the shadow picture. */
const SHADE = 1024;

type Program = { id: WebGLProgram; shaders: WebGLShader[]; at: (name: string) => WebGLUniformLocation | null };

export class CharacterView {
  readonly face: FaceSolver;
  readonly rig = new RigPose();
  private readonly gl: WebGL2RenderingContext;
  private readonly body: GlbMesh;
  private readonly bones = new Float32Array(BONES.length * 12);
  private readonly box: [number, number, number, number];
  private readonly sleeves = new Float32Array(16);
  private readonly programs: Programs;
  private readonly arrays: { body: WebGLVertexArrayObject; face: WebGLVertexArrayObject; eye: WebGLVertexArrayObject; ground: WebGLVertexArrayObject };
  private readonly live: { position: WebGLBuffer; normal: WebGLBuffer; colour: WebGLBuffer; shade: WebGLBuffer; bodySky: WebGLBuffer; finish: WebGLBuffer };
  private readonly finish: Float32Array;
  /** How hard his brows push up, 0 to 1. */
  private lift = 0;
  private gear: Gear | null = null;
  private readonly buffers: WebGLBuffer[] = [];
  private readonly pictures: WebGLTexture[];
  private readonly shade: { picture: WebGLTexture; target: WebGLFramebuffer; /** This graphics card can look a shadow up. */ works: boolean };
  private time = 0;
  private camera: Float32Array = new Float32Array(16);
  private aspect = 1;

  /** Like the constructor, but the graphics card builds his shaders while the page carries on. Building them on the spot stops everything for up to a second. */
  static async open(gl: WebGL2RenderingContext, assets: ViewAssets) {
    const programs = build(gl), done = (gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null)?.COMPLETION_STATUS_KHR;
    if (done) while (!gl.isContextLost() && Object.values(programs).some(({ id }) => !gl.getProgramParameter(id, done))) await new Promise((next) => setTimeout(next, 16));
    return new CharacterView(gl, assets, programs);
  }

  constructor(gl: WebGL2RenderingContext, assets: ViewAssets, programs = build(gl)) {
    this.gl = gl;
    this.body = readGlb(assets.body);
    BONES.forEach((b, i) => { if (this.body.joints[i] !== b.name) throw new Error(`Body asset has ${this.body.joints[i]} where the rig expects ${b.name}`); });
    const { bind } = this.body;
    this.box = [bind[12]! + BONES[0]!.at[0], bind[13]! + BONES[0]!.at[1], bind[14]! + BONES[0]!.at[2], bind[0]!];
    this.face = new FaceSolver(decodeFace(assets.face));
    for (const [name, { id, shaders }] of Object.entries(programs)) {
      if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Character shader failed: ${name} ${gl.getProgramInfoLog(id)} ${shaders.map((s) => gl.getShaderInfoLog(s)).join(" ")}`);
      shaders.forEach((s) => gl.deleteShader(s));
    }
    this.programs = programs;

    const a = this.body.attributes, f = this.face;
    const bodyArray = this.array();
    const [, , , , , bodySky] = (["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0", "COLOR_0"] as const).map((name, i) => { const x = a[name]!; return this.attribute(i, x.data, x.size, x.type, x.normalized, x.stride); });
    this.indices(this.body.index);
    const faceArray = this.array();
    const position = this.attribute(0, f.position, 3, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW), normal = this.attribute(1, f.normal, 3, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW);
    const colour = this.attribute(2, f.colour, 3, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW);
    const finish = this.finish = new Float32Array(f.count * 2);
    for (let i = 0; i < f.count; i++) { finish[i * 2] = f.gloss[i]!; finish[i * 2 + 1] = f.sky[i]!; }
    const finishBuffer = this.attribute(3, finish, 2, gl.FLOAT);
    this.indices(f.index);
    const eyeArray = this.array();
    this.attribute(0, f.ball.position, 3, gl.FLOAT);
    const shade = this.attribute(1, f.ball.shade, 1, gl.FLOAT, false, 0, gl.DYNAMIC_DRAW);
    this.indices(f.ball.index);
    const groundArray = this.array();
    this.attribute(0, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2, gl.FLOAT);
    gl.bindVertexArray(null);
    this.arrays = { body: bodyArray, face: faceArray, eye: eyeArray, ground: groundArray };
    this.live = { position, normal, colour, shade, bodySky: bodySky!, finish: finishBuffer };

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
    this.pictures = assets.images.map((image, i) => {
      const picture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, picture);
      // only the first holds colour. The vest is unrolled, so its picture meets itself at his back
      gl.texImage2D(gl.TEXTURE_2D, 0, i ? gl.RGBA8 : gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, i === 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharper.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
      return picture;
    });
    this.shade = this.shadeTarget();
  }

  /** Puts a piece on him, or takes it off. It moves with its bone, shades him where it presses, and throws a shadow. */
  wear(piece: { data: ArrayBuffer; skin: GearSkin } | null) {
    const { gl } = this;
    if (this.gear) { gl.deleteVertexArray(this.gear.array); this.gear.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteTexture(this.gear.pattern); this.gear = null; }
    const sky = this.body.attributes.COLOR_0!.data.slice(), finish = this.finish.slice();
    if (piece) {
      const mesh = readGlb(piece.data), { worn } = mesh, at = mesh.attributes, before = this.buffers.length;
      if (!worn) throw new Error("This file is not something he can wear");
      if (worn.madeFor[0] !== this.body.attributes.POSITION!.count || worn.madeFor[1] !== this.face.count) throw new Error("This piece was fitted to an older body. Build it again");
      const stride = this.body.attributes.COLOR_0!.stride;
      for (let i = 0; i < worn.shade.body.length; i += 2) sky[worn.shade.body[i]! * stride]! *= worn.shade.body[i + 1]! / 65535;
      for (let i = 0; i < worn.shade.face.length; i += 2) finish[worn.shade.face[i]! * 2 + 1]! *= worn.shade.face[i + 1]! / 65535;
      const array = this.array();
      (["POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"] as const).forEach((name, i) => { const x = at[name]!; this.attribute(i, x.data, x.size, x.type, x.normalized, x.stride); });
      this.indices(mesh.index);
      gl.bindVertexArray(null);
      const { main, second, trim, detail, finish: make = {}, pattern: draw } = piece.skin, n = 256, dots = new Uint8Array(n * n);
      if (draw) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) dots[y * n + x] = 255 * Math.min(1, Math.max(0, draw((x + 0.5) / n, (y + 0.5) / n)));
      const pattern = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, pattern);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, n, n, 0, gl.RED, gl.UNSIGNED_BYTE, dots);
      gl.generateMipmap(gl.TEXTURE_2D);
      // mirrored, so no pattern shows a seam where it starts over
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.gear = { mesh, bone: boneIndex(worn.bone), array, buffers: this.buffers.splice(before), pattern, colours: { main_: light(main), second: light(second), trim: light(trim), detail: light(detail) }, finish: [make.rough ?? 0.6, make.metal ?? 0, make.glow ?? 0, make.rainbow ?? 0], grain: make.grain ?? 0 };
    }
    for (const [buffer, data] of [[this.live.bodySky, sky], [this.live.finish, finish]] as const) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); }
  }

  /** Which part of him is at a point of the last frame, from -1 to 1 across the canvas, y up. */
  part(x: number, y: number): BodyPart | null { return partAt(this.camera, this.bones, this.aspect, x, y); }

  /** Draws one frame into the current framebuffer, over a transparent background. */
  draw(pose: CharacterPose, shot: Shot, width: number, height: number, dt = 0) {
    const { gl, face, rig, programs: p, arrays, live, bones } = this;
    this.time += dt;
    face.solve(pose.face); rig.solve(pose.body); rig.matrices(bones);
    this.lift = Math.min(1, Math.max(0, BROWS.reduce((sum, c) => sum + pose.face[c], 0) / BROWS.length));
    const { matrix, eye } = lens(shot, width / height);
    this.camera = matrix; this.aspect = width / height;
    SLEEVES.forEach(({ at, held, radius }, i) => {
      for (let k = 0; k < 3; k++) this.sleeves[i * 4 + k] = held.reduce((sum, [bone, w]) => { const o = boneIndex(bone) * 12 + k * 4; return sum + w * (bones[o]! * at[0]! + bones[o + 1]! * at[1]! + bones[o + 2]! * at[2]! + bones[o + 3]!); }, 0);
      this.sleeves[i * 4 + 3] = radius;
    });
    const head = bones.subarray(boneIndex("head") * 12, boneIndex("head") * 12 + 12);
    this.refill(live.position, face.position); this.refill(live.normal, face.normal); this.refill(live.colour, face.colour); this.refill(live.shade, face.ball.shade);
    const sun = sunView([pose.body.rootX, 0.86 + pose.body.rootY, 0.1]);
    this.drawShade(sun, head);

    gl.viewport(0, 0, width, height);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const hot = bones.subarray(boneIndex("flame") * 12, boneIndex("flame") * 12 + 12), blaze = pose.body.blaze, size = 1 + 0.42 * blaze;
    const flicker = Math.sin(this.time * 9.1) * 0.6 + Math.sin(this.time * 14.7) * 0.4, lift = FIRE.at[1] + FIRE.tall * 0.4 * size;
    const fire = [0, 4, 8].map((r) => hot[r]! * FIRE.at[0] + hot[r + 1]! * lift + hot[r + 2]! * FIRE.at[2] + hot[r + 3]!);
    const lamp = (q: Program) => gl.uniform4f(q.at("fire"), fire[0]!, fire[1]!, fire[2]!, (1 + 0.6 * blaze) * (1 + flicker * 0.09));

    const shaded = (q: Program) => { gl.uniform1i(q.at("shadow"), 3); gl.uniformMatrix4fv(q.at("sunlight"), false, sun); gl.uniform1f(q.at("bright"), this.shade.works ? 0 : 1); };

    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.shade.picture);
    gl.useProgram(p.ground.id); gl.bindVertexArray(arrays.ground);
    lamp(p.ground); shaded(p.ground);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const up = Math.max(0, pose.body.rootY), near = 1 / (1 + up * 2.2);
    gl.uniformMatrix4fv(p.ground.at("camera"), false, matrix);
    gl.uniform4f(p.ground.at("spot"), pose.body.rootX + pose.body.hipsX, 0.32 + pose.body.rootZ, 0.62 * (1 + up * 0.5), 0.42 * (1 + up * 0.5));
    gl.uniform1f(p.ground.at("strength"), 0.62 * near);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND); gl.depthMask(true);

    this.pictures.forEach((picture, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, picture); });
    gl.useProgram(p.body.id); gl.bindVertexArray(arrays.body);
    lamp(p.body); shaded(p.body);
    gl.uniform1i(p.body.at("picture"), 0); gl.uniform1i(p.body.at("relief"), 1); gl.uniform1i(p.body.at("thread"), 2);
    gl.uniformMatrix4fv(p.body.at("camera"), false, matrix); gl.uniform3fv(p.body.at("eye"), eye);
    gl.uniform4fv(p.body.at("bone"), bones); gl.uniform4fv(p.body.at("box"), this.box); gl.uniform4fv(p.body.at("sleeve"), this.sleeves);
    gl.drawElements(gl.TRIANGLES, this.body.index.length, this.body.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, 0);

    gl.useProgram(p.face.id); gl.bindVertexArray(arrays.face);
    lamp(p.face); shaded(p.face);
    gl.uniformMatrix4fv(p.face.at("camera"), false, matrix); gl.uniform3fv(p.face.at("eye"), eye); gl.uniform4fv(p.face.at("head"), head);
    gl.drawElements(gl.TRIANGLES, face.index.length, gl.UNSIGNED_INT, 0);

    gl.useProgram(p.eye.id); gl.bindVertexArray(arrays.eye);
    gl.uniformMatrix4fv(p.eye.at("camera"), false, matrix); gl.uniform3fv(p.eye.at("eye"), eye); gl.uniform4fv(p.eye.at("head"), head); gl.uniform1f(p.eye.at("pupil"), face.pupil);
    const half = face.ball.index.length / 2;
    for (let q = 0; q < 2; q++) {
      gl.uniform3f(p.eye.at("centre"), EYE.x * (q ? -1 : 1), EYE.y, EYE.z); gl.uniform3fv(p.eye.at("gaze"), toward(face.gaze, q, head, eye));
      gl.drawElements(gl.TRIANGLES, half, gl.UNSIGNED_INT, q * half * 4);
    }

    if (this.gear) {
      const g = this.gear;
      gl.useProgram(p.gear.id); lamp(p.gear);
      shaded(p.gear); gl.uniform3fv(p.gear.at("eye"), eye);
      for (const [name, colour] of Object.entries(g.colours)) gl.uniform3fv(p.gear.at(name), colour);
      gl.uniform4fv(p.gear.at("finish"), g.finish); gl.uniform1f(p.gear.at("grain"), g.grain);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, g.pattern); gl.uniform1i(p.gear.at("pattern"), 4);
      this.drawGear(p.gear, matrix);
    }

    gl.useProgram(p.fire.id); gl.bindVertexArray(arrays.ground);
    gl.enable(gl.BLEND); gl.depthMask(false);
    gl.uniformMatrix4fv(p.fire.at("camera"), false, matrix); gl.uniform3fv(p.fire.at("eye"), eye); gl.uniform4fv(p.fire.at("hot"), hot);
    gl.uniform1f(p.fire.at("size"), size); gl.uniform1f(p.fire.at("time"), this.time); gl.uniform1f(p.fire.at("blaze"), blaze);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose() {
    const { gl } = this;
    this.wear(null);
    for (const p of Object.values(this.programs)) gl.deleteProgram(p.id);
    for (const a of Object.values(this.arrays)) gl.deleteVertexArray(a);
    for (const b of this.buffers) gl.deleteBuffer(b);
    for (const picture of this.pictures) gl.deleteTexture(picture);
    gl.deleteTexture(this.shade.picture); gl.deleteFramebuffer(this.shade.target);
  }

  private shadeTarget() {
    const { gl } = this, picture = gl.createTexture()!, target = gl.createFramebuffer()!, before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADE, SHADE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, picture, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    const works = this.shadowsWork(picture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, before);
    return { picture, target, works };
  }

  /** Apple's simulators answer every look-up with "in the shade", which leaves him dark from head to foot. */
  private shadowsWork(picture: WebGLTexture) {
    const { gl } = this, { trial } = this.programs, dot = gl.createTexture()!, target = gl.createFramebuffer()!, seen = new Uint8Array(4);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, dot);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dot, 0);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.viewport(0, 0, 1, 1); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.useProgram(trial.id); gl.uniform1i(trial.at("shadow"), 3);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, seen);
    gl.deleteFramebuffer(target); gl.deleteTexture(dot); gl.activeTexture(gl.TEXTURE0);
    return seen[0]! > 127;
  }

  /** Draws his depth as the key light sees it. The caller may be drawing into a target of its own, so that comes back afterwards. */
  private drawShade(sun: Float32Array, head: Float32Array) {
    const { gl, programs: p, arrays } = this, before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shade.target);
    gl.viewport(0, 0, SHADE, SHADE);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    gl.useProgram(p.bodyShade.id); gl.bindVertexArray(arrays.body);
    gl.uniformMatrix4fv(p.bodyShade.at("camera"), false, sun); gl.uniform4fv(p.bodyShade.at("bone"), this.bones); gl.uniform4fv(p.bodyShade.at("box"), this.box); gl.uniform4fv(p.bodyShade.at("sleeve"), this.sleeves);
    gl.drawElements(gl.TRIANGLES, this.body.index.length, this.body.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, 0);
    gl.useProgram(p.faceShade.id); gl.bindVertexArray(arrays.face);
    gl.uniformMatrix4fv(p.faceShade.at("camera"), false, sun); gl.uniform4fv(p.faceShade.at("head"), head);
    gl.drawElements(gl.TRIANGLES, this.face.index.length, gl.UNSIGNED_INT, 0);
    if (this.gear) { gl.useProgram(p.gearShade.id); this.drawGear(p.gearShade, sun); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, before);
  }

  private drawGear(q: Program, camera: Float32Array) {
    const { gl } = this, { mesh, bone, array } = this.gear!;
    gl.bindVertexArray(array);
    gl.uniformMatrix4fv(q.at("camera"), false, camera); gl.uniform4fv(q.at("head"), this.bones, bone * 12, 12);
    gl.uniform4f(q.at("box"), mesh.place.move[0]!, mesh.place.move[1]!, mesh.place.move[2]!, mesh.place.scale);
    const r = mesh.worn!.rides;
    gl.uniform4f(q.at("pushed"), r?.pivot[0] ?? 0, r?.pivot[1] ?? 0, r?.from ?? 9, r?.to ?? 10); gl.uniform1f(q.at("push"), (r?.turn ?? 0) * this.lift);
    gl.drawElements(gl.TRIANGLES, mesh.index.length, gl.UNSIGNED_SHORT, 0);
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
  private indices(data: Uint16Array | Uint32Array) { this.buffer(this.gl.ELEMENT_ARRAY_BUFFER, data, this.gl.STATIC_DRAW); }}

const SOURCES = {
  body: [BODY_VS, BODY_FS], face: [FACE_VS, FACE_FS], eye: [EYE_VS, EYE_FS], gear: [GEAR_VS, GEAR_FS], ground: [GROUND_VS, GROUND_FS], fire: [FIRE_VS, FIRE_FS],
  bodyShade: [BODY_VS, SHADE_BODY], faceShade: [FACE_VS, SHADE_FACE], gearShade: [GEAR_VS, SHADE_FACE],
  trial: [TRIAL_VS, TRIAL_FS]
} as const;
type Programs = Record<keyof typeof SOURCES, Program>;

/** Hands every shader to the graphics card. Asking how one turned out waits for it, so nothing here asks. */
function build(gl: WebGL2RenderingContext) {
  return Object.fromEntries(Object.entries(SOURCES).map(([name, sources]): [string, Program] => {
    const id = gl.createProgram()!, known = new Map<string, WebGLUniformLocation | null>();
    const shaders = sources.map((source, i) => {
      const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(id, s);
      return s;
    });
    gl.linkProgram(id);
    return [name, { id, shaders, at: (uniform) => { if (!known.has(uniform)) known.set(uniform, gl.getUniformLocation(id, uniform)); return known.get(uniform)!; } }];
  })) as Programs;
}

const BROWS = ["browInL", "browMidL", "browOutL", "browInR", "browMidR", "browOutR"] as const;
/** A web colour in linear light. */
const light = (hex: string) => Float32Array.from([1, 3, 5], (i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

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

/** The way to the key light. The shader has the same three numbers. */
const KEY = [0.3906, 0.651, 0.651] as const;
/** What the key light sees: a box around him, looking straight down the light. */
function sunView(c: readonly [number, number, number], half = 1.22): Float32Array {
  const l = Math.hypot(KEY[0], KEY[2]), x = [KEY[2] / l, 0, -KEY[0] / l] as const, y = [KEY[1] * x[2], KEY[2] * x[0] - KEY[0] * x[2], -KEY[1] * x[0]] as const, z = KEY.map((v) => -v), d = (v: readonly number[]) => v[0]! * c[0] + v[1]! * c[1] + v[2]! * c[2];
  const row = (i: number) => [x[i]! / half, y[i]! / half, z[i]! / 2, 0];
  return new Float32Array([...row(0), ...row(1), ...row(2), -d(x) / half, -d(y) / half, -d(z) / 2, 1]);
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
