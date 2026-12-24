/**
 * Every facial control Studigo has. Each one moves a single region, so a
 * performance is made by timing regions against each other, never by blending
 * whole-face masks. 0 is the approved neutral face for every control.
 */
export const CONTROLS = [
  "gazeX", "gazeY", "pupil",
  "lidUpL", "lidUpR", "lidLowL", "lidLowR", "lidTiltL", "lidTiltR",
  "browInL", "browInR", "browMidL", "browMidR", "browOutL", "browOutR", "browPinch",
  "cheekL", "cheekR", "puffL", "puffR",
  "cornerUpL", "cornerUpR", "cornerOutL", "cornerOutR",
  "lipUpL", "lipUpR", "lipUpC", "lipLowL", "lipLowR", "lipLowC",
  "jaw", "jawX", "mouthX", "pucker", "press", "tongue", "nose",
] as const;

export type Control = (typeof CONTROLS)[number];
export type Controls = Record<Control, number>;

export const neutral = (): Controls => Object.fromEntries(CONTROLS.map((c) => [c, 0])) as Controls;

/** Safe range of each control. The solver clamps to it, so no caller can break the mesh. */
export const LIMITS: Record<Control, readonly [number, number]> = {
  gazeX: [-1, 1], gazeY: [-1, 1], pupil: [-1, 1],
  lidUpL: [-0.6, 1], lidUpR: [-0.6, 1], lidLowL: [-0.3, 1], lidLowR: [-0.3, 1], lidTiltL: [-1, 1], lidTiltR: [-1, 1],
  browInL: [-1, 1.2], browInR: [-1, 1.2], browMidL: [-1, 1.2], browMidR: [-1, 1.2], browOutL: [-1, 1.2], browOutR: [-1, 1.2], browPinch: [-0.4, 1],
  cheekL: [-0.4, 1.1], cheekR: [-0.4, 1.1], puffL: [-0.4, 1], puffR: [-0.4, 1],
  cornerUpL: [-1.1, 1.1], cornerUpR: [-1.1, 1.1], cornerOutL: [-1, 1.1], cornerOutR: [-1, 1.1],
  lipUpL: [-0.6, 1.1], lipUpR: [-0.6, 1.1], lipUpC: [-0.8, 1.1], lipLowL: [-0.6, 1.1], lipLowR: [-0.6, 1.1], lipLowC: [-0.8, 1.1],
  jaw: [-0.12, 1.1], jawX: [-1, 1], mouthX: [-1, 1], pucker: [0, 1], press: [0, 1], tongue: [0, 1], nose: [-1, 1],
};
