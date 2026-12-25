import { EYE } from "./face.ts";
import { BONES, boneIndex } from "./rig.ts";

/** How he looks: skin, cloth, thread, horn, eyes and fire. Colours are worked out in linear light and leave through `display`. */

/** The vest unrolled round his body, as scripts/character/embroidery.py lays it out. */
const VEST = { axis: 0.33, low: 0.4, high: 1.1, round: 0.245, reach: 0.012 } as const;
/** Where his flame sits at rest, and how tall it stands. */
export const FIRE = { at: BONES[boneIndex("flame")]!.at, tall: 0.33 } as const;

const LIGHT = /* glsl */ `
precision highp float;
const vec3 KEY = vec3(0.3906, 0.6510, 0.6510), RIM = vec3(-0.5548, 0.4623, -0.6934), SUN = vec3(1.06, 0.965, 0.83);
/** Where his flame is, and how strongly it lights him. */
uniform vec4 fire;
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
/** Bright skin rolls off instead of clipping, which keeps it orange rather than pink. */
vec3 display(vec3 c) { vec3 over = max(c - 0.62, 0.0); c = clamp(min(c, 0.62) + 0.36 * (1.0 - exp(-over / 0.36)), 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
/** The room as a shiny surface sees it: warm floor, pale ceiling, a big window by the key light and a cool one across from it. */
vec3 air(vec3 d, float rough) {
  vec3 c = mix(vec3(0.17, 0.08, 0.045), vec3(0.5, 0.45, 0.4), smoothstep(-0.5, 0.9, d.y));
  c += vec3(2.5, 2.25, 1.9) * (1.0 - 0.75 * rough) * smoothstep(0.86 - rough * 0.7, 0.95 + rough * 0.05, dot(d, vec3(0.4851, 0.5659, 0.6670)));
  return c + vec3(0.34, 0.42, 0.55) * (1.0 - 0.6 * rough) * smoothstep(0.7 - rough * 0.6, 1.0, dot(d, vec3(-0.8638, 0.2699, 0.4254)));
}
float lobe(float nh, float rough) { float a = rough * rough; a *= a; float d = nh * nh * (a - 1.0) + 1.0; return a / (d * d); }

/** soft: how far light spreads inside it. coat: a thin oily film on top. thin: light comes through from behind. */
struct Stuff { vec3 colour; float soft, rough, metal, coat, thin; };

vec3 lit(Stuff s, vec3 n, vec3 v, vec3 at, float sky, float sun) {
  float nl = dot(n, KEY), on = max(nl, 0.0), nv = max(dot(n, v), 0.001);
  // red light travels furthest inside skin, so the edge of a shadow glows
  vec3 wrap = s.soft * vec3(0.42, 0.33, 0.29), d = max(vec3(0.0), (nl + wrap) / (1.0 + wrap));
  d = d * d * (3.0 - 2.0 * d) * 0.35 + d * 0.65;
  float edge = max(0.0, 1.0 - abs(nl + 0.05) / 0.45) * s.soft, dusk = sun * (1.0 - sun) * 4.0 * s.soft;
  d *= mix(0.16, 1.0, sun);
  vec3 base = s.colour * (1.0 - s.metal), f0 = mix(vec3(0.04), s.colour, s.metal), h = normalize(KEY + v);
  vec3 ambient = mix(vec3(0.2, 0.1, 0.055), vec3(0.4, 0.345, 0.3), 0.5 + 0.5 * n.y) * sky;
  vec3 c = base * (ambient + SUN * d * (0.6 + 0.4 * sky) + (edge * mix(0.45, 1.0, sun) + dusk * 0.4) * vec3(0.16, 0.035, 0.0));

  float nh = max(dot(n, h), 0.0), a = s.rough * s.rough, shine = mix(lobe(nh, s.rough), lobe(nh, s.rough * 0.55), s.coat);
  c += sun * on * shine * 0.5 / mix(2.0 * on * nv, on + nv, a) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0)) * SUN;
  c += air(reflect(-v, n), s.rough) * (f0 + (max(vec3(1.0 - s.rough), f0) - f0) * pow(1.0 - nv, 5.0)) * sky * mix(0.55, 1.0, sun);

  float rim = pow(1.0 - nv, 3.2) * max(0.0, dot(n, RIM) * 0.6 + 0.4) * 0.3 * sky;
  c += rim * vec3(1.0, 0.86, 0.7) * (s.colour * 0.7 + 0.3);
  c += base * vec3(1.0, 0.6, 0.34) * max(0.0, -dot(n, RIM)) * 0.3 * s.thin * sky;
  vec3 to = fire.xyz - at; float far = length(to);
  c += (base + f0 * 0.6) * vec3(2.3, 0.88, 0.2) * fire.w * max(0.0, (dot(n, to / far) + 0.3) / 1.3) / (1.0 + far * far * 34.0);
  return vec3(c.r * 0.95, c.g * 0.96 + c.r * 0.045, c.b * 0.96 + c.r * 0.02);
}`;

/** The shadow he casts: how much of the key light reaches a point, with a soft edge. */
const SHADOW = /* glsl */ `
precision highp sampler2DShadow;
/** bright: 1 where the graphics card can't look a shadow up, so he stands in full light and not in full shade. */
uniform sampler2DShadow shadow; uniform mat4 sunlight; uniform float bright;
const vec2 NEAR[12] = vec2[12](vec2(-0.33, -0.12), vec2(0.21, 0.31), vec2(0.36, -0.24), vec2(-0.14, 0.42), vec2(-0.62, 0.38), vec2(0.09, -0.64), vec2(0.71, 0.19), vec2(-0.55, -0.59), vec2(0.46, 0.78), vec2(-0.93, -0.1), vec2(-0.2, 0.94), vec2(0.74, -0.65));
float sunAt(vec3 at, float wide) {
  vec3 p = (sunlight * vec4(at, 1.0)).xyz * 0.5 + 0.5;
  float s = 0.0;
  for (int i = 0; i < 12; i++) s += texture(shadow, vec3(p.xy + NEAR[i] * wide, p.z));
  return max(s / 12.0, bright);
}
float sunOn(vec3 at, vec3 n) { return sunAt(at + n * 0.009 + KEY * 0.006, 0.0042); }`;

const BUMPS = /* glsl */ `
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bumps(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;
/** Fine bumps in the skin, like the film's. They fade out before they could shimmer at small sizes. */
const PORES = /* glsl */ `${BUMPS}
/** Bends the light as if the surface rose by h.x to the right and h.y upwards, one pixel away. */
vec3 tilted(vec3 n, vec2 h, vec3 world) {
  vec3 dx = dFdx(world), dy = dFdy(world), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1);
  return normalize(abs(det) * n - sign(det) * (h.x * r1 + h.y * r2));
}
vec2 slope(float h) { return vec2(dFdx(h), dFdy(h)); }
float pores(vec3 at, float grain) {
  vec3 p = at * grain, q = p;
  // a little wander, or the grid behind the noise shows as rings where his skin faces it
  p += sin(p.yzx * 0.37 + 1.3) * 1.1 + sin(p.zxy * 0.83) * 0.45;
  return bumps(p) * 0.06 / grain * (1.0 - smoothstep(0.3, 0.75, length(fwidth(q))));
}`;

const thinBones = BONES.map((b, i) => (/^fin|^crest/.test(b.name) ? i : -1)).filter((i) => i >= 0);
export const BODY_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec2 uv; layout(location=3) in vec4 joints; layout(location=4) in vec4 weights; layout(location=5) in vec4 shade;
uniform mat4 camera; uniform vec4 bone[${BONES.length * 3}]; uniform vec4 box, sleeve[4];
out vec3 vNormal, vWorld, vRest, vFacing; out vec2 vUv; out vec3 vSky; out float vHem;
void main() {
  vec4 p = vec4(position * box.w + box.xyz, 1.0);
  vec4 a = vec4(0.0), b = vec4(0.0), c = vec4(0.0);
  float flame = 0.0, thin = 0.0;
  for (int i = 0; i < 4; i++) {
    int k = int(joints[i]), j = k * 3; float w = weights[i];
    a += bone[j] * w; b += bone[j + 1] * w; c += bone[j + 2] * w;
    if (k == ${boneIndex("flame")}) flame += w;
    if (${thinBones.map((i) => `k == ${i}`).join(" || ")}) thin += w;
  }
  vWorld = vec3(dot(a, p), dot(b, p), dot(c, p));
  vNormal = vec3(dot(a.xyz, normal), dot(b.xyz, normal), dot(c.xyz, normal));
  vUv = uv; vSky = vec3(shade.r, flame, thin); vRest = p.xyz; vFacing = normal; vHem = shade.g * 0.05;
  // the vest gives way to his arm, so the arm comes out of the sleeve and never through the cloth
  if (shade.b > 0.0) for (int i = 0; i < 4; i += 2) {
    vec3 along = sleeve[i + 1].xyz - sleeve[i].xyz, from = vWorld - sleeve[i].xyz;
    float h = dot(from, along) / dot(along, along); vec3 off = from - along * clamp(h, 0.0, 1.0); float d = length(off);
    float thick = mix(sleeve[i].w, sleeve[i + 1].w, clamp(h, 0.0, 1.0));
    // cloth deep inside the arm stays there, out of sight
    vWorld += off / max(d, 1e-4) * max(0.0, thick - d) * smoothstep(0.35, 0.7, d / thick) * shade.b;
    // and its edge stays snug round him, so no dark hole opens behind an arm that reaches across
    vWorld -= off / max(d, 1e-4) * min(max(0.0, d - thick * 1.1), 0.05) * 0.8 * shade.b * (1.0 - smoothstep(0.0, 0.045, vHem)) * step(0.0, i == 0 ? p.x : -p.x);
  }
  gl_Position = camera * vec4(vWorld, 1.0);
}`;
export const BODY_FS = /* glsl */ `#version 300 es
${LIGHT}${SHADOW}${PORES}
in vec3 vNormal, vWorld, vRest, vFacing; in vec2 vUv; in vec3 vSky; in float vHem;
/** relief: height, roughness, metal. thread: how far a point of the vest is from the edge of the embroidery. */
uniform sampler2D picture, relief, thread; uniform vec3 eye;
out vec4 frag;
const float TAU = 6.2831853;
void main() {
  if (vSky.y > 0.24) discard;
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal), v = normalize(eye - vWorld), colour = texture(picture, vUv).rgb, r = texture(relief, vUv).rgb;
  // where a joint folds far, the stored normal lags behind the skin and the light would wash it out
  vec3 flat_ = normalize(cross(dFdx(vWorld), dFdy(vWorld))); n = normalize(n + v * 0.65 * smoothstep(0.1, 0.4, dot(flat_, v) - dot(n, v)));
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  float sun = sunOn(vWorld, n), cloth = smoothstep(0.0, 0.05, colour.g - colour.r);
  float close = 1.0 - smoothstep(1.0, 3.0, max(length(dx), length(dy)) * 1024.0);
  vec2 h = vec2(texture(relief, vUv + dx).r, texture(relief, vUv + dy).r) - r.r;
  h *= 0.0026 * close * (1.0 - cloth);

  // the vest, unrolled. Two ways round, so the seam at his back never shows
  vec2 round = vRest.xz - vec2(0.0, ${VEST.axis.toFixed(3)});
  float one = atan(round.x, round.y) / TAU + 0.5, two = fract(one + 0.5) - 0.5, u = fwidth(one) <= fwidth(two) + 1e-5 ? one : two;
  float far = (texture(thread, vec2(u, (${VEST.high.toFixed(3)} - vRest.y) / ${(VEST.high - VEST.low).toFixed(3)})).r - 0.5) * ${(2 * VEST.reach).toFixed(4)};
  float outside = cloth * smoothstep(0.1, 0.4, dot(normalize(vFacing.xz + 1e-5), normalize(round))), wide = max(fwidth(far), 0.0004);
  float gold = smoothstep(-wide, wide, far) * outside, beside = smoothstep(-0.006, 0.0, far) * (1.0 - gold) * outside;
  // two lines of thread run round each armhole, worked out from how far away its edge is
  float crisp = max(fwidth(vHem), 0.0003);
  gold = mix(gold, smoothstep(-crisp, crisp, 0.0016 - abs(abs(vHem - 0.0085) - 0.0035)), cloth * (1.0 - smoothstep(0.03, 0.036, vHem)));
  float fine = 1.0 - smoothstep(0.25, 0.7, fwidth(vRest.y) / 0.004 + fwidth(u) * ${(2 * Math.PI * VEST.round * 250).toFixed(1)});
  // twill, and thread laid across it at a slant
  float weave = (0.5 + 0.5 * sin(u * TAU * 366.0 + vRest.y * TAU / 0.0042)) * (0.75 + 0.25 * sin(u * TAU * 366.0 - vRest.y * TAU / 0.0042));
  float stitch = 0.5 + 0.5 * sin(u * TAU * 520.0 - vRest.y * TAU / 0.0034);
  h += slope(smoothstep(-0.0005, 0.0036, far) * 0.0017 * outside + fine * (weave * 0.00016 * (cloth - gold) + stitch * 0.00022 * gold));
  h += slope(pores(vRest, 230.0)) * (1.0 - cloth);
  n = tilted(n, h, vWorld);

  colour = mix(colour, vec3(0.82, 0.15, 0.03), smoothstep(0.0, 0.2, vSky.y));
  float skin = smoothstep(0.55, 0.7, (colour.r - colour.b) / max(colour.r, 0.01));
  colour *= mix(vec3(1.0), vec3(0.8, 1.06, 1.0), cloth);
  colour *= 1.0 - 0.38 * beside - 0.13 * (1.0 - weave) * fine * (cloth - gold);
  colour = mix(colour, vec3(0.80, 0.50, 0.135) * (0.78 + 0.3 * mix(0.6, stitch, fine)), gold);
  Stuff s = Stuff(colour, mix(1.0, 0.25, cloth), mix(r.g + 0.05 * skin, 0.42, gold), 0.72 * gold, 0.1 * skin * (1.0 - cloth), vSky.z * (1.0 - skin));
  vec3 c = lit(s, n, v, vWorld, vSky.x, sun);
  // the nap of the cloth catches light at a glance
  c += colour * pow(1.0 - max(dot(n, v), 0.0), 2.6) * 0.42 * (cloth - gold) * vSky.x;
  // his tail glows where the fire sits on it
  c += vec3(1.5, 0.52, 0.06) * smoothstep(0.0, 0.2, vSky.y);
  frag = vec4(display(c), 1.0);
}`;

export const FACE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec3 colour; layout(location=3) in vec2 finish;
uniform mat4 camera; uniform vec4 head[3];
out vec3 vNormal, vWorld, vColour, vLocal; out vec2 vFinish;
void main() {
  vec4 p = vec4(position, 1.0);
  vWorld = vec3(dot(head[0], p), dot(head[1], p), dot(head[2], p));
  vNormal = vec3(dot(head[0].xyz, normal), dot(head[1].xyz, normal), dot(head[2].xyz, normal));
  vColour = colour; vFinish = finish; vLocal = position;
  gl_Position = camera * vec4(vWorld, 1.0);
}`;
export const FACE_FS = /* glsl */ `#version 300 es
${LIGHT}${SHADOW}${PORES}
in vec3 vNormal, vWorld, vColour, vLocal; in vec2 vFinish;
uniform vec3 eye;
out vec4 frag;
void main() {
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal), v = normalize(eye - vWorld), colour = linear(max(vColour, 0.0));
  float g = vFinish.x, wet = step(0.02, g), lip = smoothstep(0.005, 0.013, g) * (1.0 - wet), inside = max(0.0, -g), sun = sunOn(vWorld, n);
  if (abs(g) < 0.01) n = tilted(n, slope(pores(vLocal, 230.0)), vWorld);
  Stuff s = Stuff(colour, mix(1.0, 0.35, wet), mix(mix(0.55, 0.96, lip), g < 0.05 ? 0.9 : mix(0.46, 0.14, g), wet), 0.0, 0.13 * (1.0 - wet) * (1.0 - lip), 0.0);
  frag = vec4(display(mix(lit(s, n, v, vWorld, vFinish.y, sun), colour * 0.55, inside)), 1.0);
}`;

export const EYE_VS = /* glsl */ `#version 300 es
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
export const EYE_FS = /* glsl */ `#version 300 es
${LIGHT}${BUMPS}
in vec3 vLocal, vWorld; in float vShade;
uniform vec3 eye, centre, gaze; uniform vec4 head[3]; uniform float pupil;
out vec4 frag;
vec3 local(vec3 w) { return vec3(head[0].x * w.x + head[1].x * w.y + head[2].x * w.z, head[0].y * w.x + head[1].y * w.y + head[2].y * w.z, head[0].z * w.x + head[1].z * w.y + head[2].z * w.z); }
vec3 world(vec3 l) { return vec3(dot(head[0].xyz, l), dot(head[1].xyz, l), dot(head[2].xyz, l)); }
float spot(vec3 n, vec3 r, vec2 at, float size) {
  vec3 side = normalize(vec3(r.z, 0.0, -r.x)), up = vec3(-r.y * r.x, 1.0 - r.y * r.y, -r.y * r.z);
  return 1.0 - smoothstep(size - 0.025, size + 0.025, acos(min(1.0, dot(n, normalize(r + side * at.x + up * at.y)))));
}
void main() {
  vec3 n = normalize(vLocal - centre), v = normalize(local(normalize(eye - vWorld))), key = normalize(local(KEY));
  float across = min(1.0, dot(n, gaze)), rim = ${Math.cos(EYE.iris).toFixed(5)}, ring = acos(across) / ${EYE.iris.toFixed(4)}, soft = max(fwidth(ring), 0.012);
  // the coloured part lies deeper than the clear front of the eye, so it is seen through a bend and slides as he turns
  vec3 inward = refract(-v, n, 0.75), hit = n + inward * max(0.0, (across - rim + 0.02 * smoothstep(1.0, 0.7, ring)) / max(0.25, -dot(inward, gaze)));
  vec3 flat_ = hit - gaze * dot(hit, gaze); float deep = min(length(flat_) / ${Math.sin(EYE.iris).toFixed(5)}, 1.0), seen = ring < 1.0 ? mix(deep, ring, smoothstep(0.86, 1.0, ring)) : ring;
  vec3 up = normalize(vec3(0.0, 1.0, 0.0) - gaze.y * gaze), side = cross(up, gaze), way = flat_ / max(length(flat_), 1e-4);
  vec2 dir = vec2(dot(way, side), dot(way, up));
  float hole = 0.56 * (1.0 + 0.15 * pupil), out_ = clamp((seen - hole) / (1.0 - hole), 0.0, 1.0);
  // fibres that run out from the pupil, and light that gathers across from where it came in
  float thread = bumps(vec3(dir * 13.0, seen * 1.6)) * 0.55 + bumps(vec3(dir * 29.0, seen * 2.6 + 7.0)) * 0.45, clearer = 1.0 - smoothstep(0.05, 0.16, fwidth(ring));
  float gather = smoothstep(-0.25, 1.0, -dot(dir, normalize(vec2(dot(key, side), dot(key, up)))));
  vec3 iris = mix(linear(vec3(0.3, 0.115, 0.035)), linear(vec3(0.78, 0.37, 0.08)), 0.34 + 0.5 * mix(0.5, smoothstep(0.2, 0.8, thread), clearer));
  iris *= 0.62 + 0.5 * smoothstep(0.0, 0.35, out_);
  iris += linear(vec3(0.98, 0.58, 0.16)) * gather * smoothstep(0.0, 0.6, out_) * (0.7 + 0.4 * thread) * 0.7;
  vec3 c = mix(linear(vec3(0.05, 0.022, 0.016)) + linear(vec3(0.12, 0.07, 0.05)) * smoothstep(-0.2, 1.0, dir.y) * smoothstep(0.0, hole, seen), iris, smoothstep(hole - 0.035, hole + 0.045, seen));
  c = mix(c, linear(vec3(0.16, 0.055, 0.025)), smoothstep(0.8, 0.97, seen));
  float white = smoothstep(1.0 - soft - 0.025, 1.0 + soft + 0.025, ring);
  c = mix(c, linear(vec3(1.0, 0.98, 0.95)) * mix(vec3(1.0), vec3(1.0, 0.86, 0.8), smoothstep(1.55, 2.3, ring)), white);
  c *= (0.55 + 0.6 * max(0.0, dot(n, key) * 0.5 + 0.5)) * vec3(vShade, vShade * (0.93 + 0.07 * vShade), vShade * (0.9 + 0.1 * vShade));
  // the wet surface: the room in it, a bright window, and a small light low on the other side
  vec3 r = normalize(v * 0.45 + gaze * 0.55);
  c += air(world(reflect(-v, n)), 0.12) * (0.012 + 0.45 * pow(1.0 - max(dot(n, v), 0.0), 4.0)) * vShade * vShade;
  float big = spot(n, r, vec2(0.05, 0.22), 0.1), small = spot(n, r, vec2(-0.17, -0.25), 0.045) * 0.3;
  frag = vec4(display(mix(c, vec3(0.6 + 0.5 * vShade), big) + small * 0.55), 1.0);
}`;

/** Something he wears, carried by one bone. */
export const GEAR_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 position; layout(location=1) in vec3 normal; layout(location=2) in vec2 uv; layout(location=3) in vec4 make;
/** pushed: the line it turns about (height, depth) and where it starts and ends giving. push: how far it turns. */
uniform mat4 camera; uniform vec4 head[3], box, pushed; uniform float push;
out vec3 vNormal, vWorld, vRest; out vec2 vUv, vMake;
void main() {
  vec4 p = vec4(position * box.w + box.xyz, 1.0);
  vRest = p.xyz;
  float a = push * smoothstep(pushed.z, pushed.w, p.z), c = cos(a), s = sin(a);
  mat2 turn = mat2(c, -s, s, c);
  p.yz = turn * (p.yz - pushed.xy) + pushed.xy;
  vec3 n = vec3(normal.x, turn * normal.yz);
  vWorld = vec3(dot(head[0], p), dot(head[1], p), dot(head[2], p));
  vNormal = vec3(dot(head[0].xyz, n), dot(head[1].xyz, n), dot(head[2].xyz, n));
  vUv = uv; vMake = vec2(make.r, make.g * 12.75);
  gl_Position = camera * vec4(vWorld, 1.0);
}`;
/** One solid shape in any skin: three colours, a second colour in a pattern, and what it is made of. */
export const GEAR_FS = /* glsl */ `#version 300 es
${LIGHT}${SHADOW}${PORES}
in vec3 vNormal, vWorld, vRest; in vec2 vUv, vMake;
uniform vec3 eye, main_, second, trim, detail; uniform sampler2D pattern;
/** roughness, metal, light of its own, rainbow. And how coarse its surface is. */
uniform vec4 finish; uniform float grain;
out vec4 frag;
void main() {
  int made = int(vMake.y + 0.5);
  vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal), v = normalize(eye - vWorld);
  float sun = sunOn(vWorld, n), sky = vMake.x, nv = max(dot(n, v), 0.0), glow = 0.0;
  Stuff s;
  if (made == 0 || made == 5) {
    vec2 at = made == 5 ? vec2(vUv.x, vUv.y * 0.74) : vUv;
    vec3 colour = mix(main_, second, texture(pattern, at * 0.3).r);
    float rough = finish.x, metal = finish.y, h = bumps(vRest * 420.0) * 0.00035 * (0.5 + grain * 3.0) + bumps(vRest * 90.0) * 0.0016 * grain, close = 1.0 - smoothstep(0.35, 0.9, length(fwidth(vRest * 420.0)) * 0.5);
    if (made == 5) {
      // a row of stitches inside each edge
      float edge = abs(vUv.y * 2.0 - 1.0), row = smoothstep(0.075, 0.045, abs(edge - 0.6)), dash = smoothstep(0.34, 0.26, abs(fract(vUv.x * 5.5) - 0.5)), sewn = row * dash * (1.0 - smoothstep(0.3, 0.9, fwidth(vUv.x * 5.5)));
      h += sewn * 0.0007 - row * (1.0 - dash) * 0.0003;
      colour = mix(colour, mix(colour, vec3(1.0, 0.93, 0.8), 0.72), sewn); rough = mix(rough, 0.6, sewn); metal *= 1.0 - sewn;
    }
    n = tilted(n, slope(h) * close, vWorld); glow = finish.z;
    s = Stuff(colour, 0.25 * (1.0 - metal), rough, metal, 0.35 * (1.0 - rough), 0.0);
  } else if (made == 1) s = Stuff(trim, 0.12, mix(0.34, finish.x, 0.35), 0.35 * finish.y, 0.6, 0.0);
  else if (made == 3) { n = tilted(n, slope(bumps(vRest * 300.0) * 0.0006), vWorld); s = Stuff(trim * 0.22 + 0.012, 0.3, 0.86, 0.0, 0.0, 0.0); }
  else if (made == 4) s = Stuff(vec3(0.83, 0.55, 0.17), 0.0, 0.28, 0.9, 0.0, 0.0);
  else {
    // glass: deep at the top, lit from below where light gathers, with the room on its face
    vec3 r = reflect(-v, n); float f = 0.05 + 0.95 * pow(1.0 - nv, 5.0), out_ = 1.0 - clamp(vUv.y / 1.36, 0.0, 1.0);
    vec2 at = vec2(cos(vUv.x * 6.2831853) * sign(vRest.x), sin(vUv.x * 6.2831853)) * out_;
    float gather = smoothstep(-0.15, 0.95, dot(at, vec2(-0.55, -0.83)));
    vec3 c = detail * (0.3 + 0.95 * gather + 0.25 * (1.0 - out_ * out_)) * mix(0.35, 1.0, smoothstep(1.0, 0.82, out_)) * (0.6 + 0.6 * sun) * mix(0.75, 1.0, sky);
    // the window by the key light lies across the glass in two bars, and slides as he turns
    float slide = dot(at, vec2(0.5, 0.866)) - 0.22 * dot(v, vec3(0.5, 0.2, 0.84)) + 0.1, wide = max(fwidth(slide), 0.012), inside = smoothstep(0.86, 0.8, out_);
    float bars = smoothstep(0.2 - wide, 0.2 + wide, slide) * smoothstep(0.42 + wide, 0.42 - wide, slide) + 0.7 * smoothstep(0.49 - wide, 0.49 + wide, slide) * smoothstep(0.55 + wide, 0.55 - wide, slide);
    c += (detail * 0.35 + 0.42) * bars * inside * mix(0.35, 1.0, sun);
    c += air(r, 0.05) * (0.1 + f) * mix(0.5, 1.0, sun) * sky;
    c += pow(max(dot(r, KEY), 0.0), 260.0) * 2.6 * sun * SUN;
    vec3 to = fire.xyz - vWorld; c += vec3(2.3, 0.88, 0.2) * fire.w * pow(max(dot(r, normalize(to)), 0.0), 30.0) * 0.5;
    frag = vec4(display(c), 1.0); return;
  }
  vec3 c = lit(s, n, v, vWorld, sky, sun);
  c += finish.w * float(made == 0 || made == 5) * (0.5 + 0.5 * cos(6.2832 * (nv * 1.6 + vRest.y * 3.0 + vec3(0.0, 0.33, 0.67)))) * (0.25 + 0.75 * pow(1.0 - nv, 1.5)) * sky * 0.6;
  c = mix(c, s.colour * 1.15, glow);
  frag = vec4(display(c), 1.0);
}`;

export const GROUND_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 corner; uniform mat4 camera; uniform vec4 spot; out vec2 vAt;
void main() { vAt = spot.xy + vec2(-0.22, -0.3) + corner * vec2(1.5, 1.45); gl_Position = camera * vec4(vAt.x, 0.0, vAt.y, 1.0); }`;
/** His shadow on the floor: dark and close under his feet, and a longer one that falls away from the light. */
export const GROUND_FS = /* glsl */ `#version 300 es
${LIGHT}${SHADOW}
in vec2 vAt; uniform vec4 spot; uniform float strength; out vec4 frag;
void main() {
  vec3 at = vec3(vAt.x, 0.0, vAt.y);
  float under = max(0.0, 1.0 - length((vAt - spot.xy) / spot.zw)); under *= under * strength;
  float away = length(vAt - spot.xy), thrown = (1.0 - 0.5 * (sunAt(at, 0.011) + sunAt(at, 0.021))) * 0.36 * (1.0 - smoothstep(0.45, 1.25, away));
  float dark = 1.0 - (1.0 - under) * (1.0 - thrown), warm = fire.w * 0.05 * (1.0 - smoothstep(0.1, 0.6, length(vAt - fire.xz)));
  frag = vec4(vec3(0.05, 0.028, 0.04) * dark + vec3(1.0, 0.45, 0.1) * warm, min(1.0, dark + warm));
}`;

export const FIRE_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 corner; uniform mat4 camera; uniform vec3 eye; uniform vec4 hot[3]; uniform float size; out vec2 vAt;
void main() {
  vec4 p = vec4(${FIRE.at.map((v) => v.toFixed(3)).join(", ")}, 1.0);
  vec3 foot = vec3(dot(hot[0], p), dot(hot[1], p), dot(hot[2], p)), up = normalize(vec3(hot[0].y, hot[1].y, hot[2].y)), side = normalize(cross(up, eye - foot));
  vAt = vec2(corner.x * 1.5, 0.5 + corner.y * 1.05);
  gl_Position = camera * vec4(foot + (side * vAt.x * 0.64 + up * (vAt.y - 0.24)) * ${FIRE.tall.toFixed(3)} * size + normalize(eye - foot) * 0.17, 1.0);
}`;
/** Fire that is drawn, not photographed: a few clear tongues with a pale heart, always climbing. */
export const FIRE_FS = /* glsl */ `#version 300 es
precision highp float;
${BUMPS}
in vec2 vAt; uniform float time, blaze; out vec4 frag;
float tongue(vec2 p, float lean, float tall, float wide) {
  float y = p.y / tall, up = clamp(y, 0.0, 1.0);
  return wide * sqrt(clamp(y * 3.2 + 0.3, 0.0, 1.0)) * pow(1.0 - up, 1.15) * (1.0 + 0.9 * up) - abs(p.x - lean * sin(up * 2.7) * up) - max(0.0, -y - 0.05) * 3.0 - max(0.0, y - 0.86) * 0.5;
}
float join(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
void main() {
  float t = time * (1.0 + 0.35 * blaze), climb = clamp(vAt.y, 0.0, 1.3);
  vec2 p = vAt;
  p.x += (sin(climb * 4.2 - t * 5.1) * 0.09 + sin(climb * 7.7 - t * 8.3 + 1.7) * 0.045 + (bumps(vec3(climb * 1.6 - t * 1.9, 2.7, t * 0.4)) - 0.5) * 0.34) * climb;
  float a = bumps(vec3(t * 1.9, 1.5, 0.5)), b = bumps(vec3(t * 2.3, 6.5, 3.5)), f = tongue(p, 0.1, 1.0 + 0.2 * a, 0.4);
  f = join(f, tongue(p + vec2(0.15, 0.0), -0.3, 0.52 + 0.3 * b, 0.23), 0.07);
  f = join(f, tongue(p - vec2(0.15, 0.02), 0.32, 0.6 + 0.3 * (1.0 - a), 0.21), 0.07);
  f += (bumps(vec3(p.x * 4.2, p.y * 3.4 - t * 3.6, t * 0.7)) - 0.6) * 0.09 * smoothstep(0.05, 0.5, climb) * smoothstep(1.1, 0.5, climb);
  float edge = max(fwidth(f), 0.012), body = smoothstep(0.0, edge * 1.6, f) * smoothstep(-0.16, 0.05, vAt.y), heat = f + 0.13 * (1.0 - smoothstep(0.0, 0.55, climb)) * smoothstep(0.0, 0.15, f);
  vec3 c = mix(vec3(0.98, 0.33, 0.05), vec3(1.0, 0.58, 0.08), smoothstep(0.0, 0.09, heat));
  c = mix(c, vec3(1.0, 0.83, 0.23), smoothstep(0.07, 0.2, heat));
  c = mix(c, vec3(1.0, 0.975, 0.76), smoothstep(0.19, 0.4, heat));
  // a warm haze round it, and a few sparks that rise and go out
  float haze = exp(-dot(vec2(vAt.x * 1.25, vAt.y - 0.42), vec2(vAt.x * 1.25, vAt.y - 0.42)) * 4.6) * (0.3 + 0.1 * a) * (1.0 + 0.4 * blaze);
  haze *= smoothstep(1.5, 1.0, abs(vAt.x)) * smoothstep(-0.55, -0.1, vAt.y) * smoothstep(1.55, 1.15, vAt.y);
  float spark = 0.0;
  for (int i = 0; i < 4; i++) {
    float k = float(i), life = fract(t * 0.42 + k * 0.27), own = floor(t * 0.42 + k * 0.27) + k * 7.0;
    vec2 at = vec2((fract(sin(own * 12.99) * 437.5) - 0.5) * 0.7 + 0.12 * sin(life * 7.0 + k), 0.55 + life * 0.85);
    spark += smoothstep(0.034, 0.012, length((vAt - at) * vec2(1.0, 1.7))) * (1.0 - life) * smoothstep(0.0, 0.15, life);
  }
  vec4 back = vec4(vec3(1.0, 0.5, 0.12) * haze, haze * 0.8);
  back = mix(back, vec4(1.0, 0.75, 0.3, 1.0), min(1.0, spark));
  frag = mix(back, vec4(c, 1.0), body);
}`;

/** Draws only depth, for the shadow. His flame gives light, so it casts none. */
export const SHADE_BODY = /* glsl */ `#version 300 es
precision highp float; in vec3 vSky;
void main() { if (vSky.y > 0.24) discard; }`;
export const SHADE_FACE = /* glsl */ `#version 300 es
precision highp float;
void main() {}`;

/** Looks one shadow up, in a picture with nothing in it. White means light gets through, as it should. */
export const TRIAL_VS = /* glsl */ `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
export const TRIAL_FS = /* glsl */ `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform sampler2DShadow shadow; out vec4 frag;
void main() { frag = vec4(texture(shadow, vec3(0.5))); }`;
