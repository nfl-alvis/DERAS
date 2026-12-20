export type Point3 = [number, number, number];

// Shared real-world metres. All camera, water, grate and terrain work must use these bounds.
export const DRAINAGE = {
  frontZ: 6,
  backZ: -12,
  gateZ: 5.88,
  railYs: [-1.37, 0.88],
  barThickX: 0.075,
  barDepth: 0.1,
  barPitch: 0.64,
  barXs: [-2.88, -2.24, -1.6, -0.96, -0.32, 0.32, 0.96, 1.6, 2.24, 2.88],
  cameraGapX: 0,
  cameraGateY: -0.4,
  cameraRadius: 0.09,
  apertureRadius: 3.2,
  innerHalfWidth: 3.02,
  waterXHalf: 2.94,
  waterY: -1.55,
  floorY: -1.62,
  upstreamZ: -11.3,
  catchLineZ: 5.48,
} as const;

export const CAMERA_STATIONS: Point3[] = [
  [0, 0.75, 11.2],
  [0, 0.1, 8.2],
  [0, -0.4, 6.18],
  [0, -0.4, 5.38],
  [0.18, -0.38, 0.8],
  [-0.16, -0.36, -5.2],
  [0, -0.28, -11.55],
  [0, 0.05, -15],
];

export const CAMERA_PHASES = [0, 0.16, 0.23, 0.31, 0.52, 0.72, 0.87, 1] as const;

export const FOCUS_STATIONS: Point3[] = [
  [0, 0.2, 5.9],
  [0, -0.2, 5.9],
  [0, -0.4, 3.9],
  [0.1, -0.65, -1.4],
  [0, -0.7, -7.5],
  [0, -0.5, -13.5],
  [0, 0.65, -21],
  [0, 1.35, -24.5],
];

export function distanceToNearestBar(x: number) {
  return Math.min(...DRAINAGE.barXs.map((barX) => Math.abs(x - barX))) - DRAINAGE.barThickX / 2;
}

export function assertDrainageDimensions() {
  const side = DRAINAGE.barPitch / 2 - DRAINAGE.barThickX / 2 - DRAINAGE.cameraRadius;
  if (side <= 0) throw new Error("Insufficient camera clearance through the fixed grate");
  if (DRAINAGE.backZ >= DRAINAGE.frontZ || DRAINAGE.catchLineZ >= DRAINAGE.gateZ) {
    throw new Error("Drainage traversal boundaries are inconsistent");
  }
  return side;
}
