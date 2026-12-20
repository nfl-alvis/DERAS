import { DRAINAGE } from "../scene-contract";

export const DEBRIS_COUNTS = {
  leaf: 18,
  paper: 16,
  bag: 14,
  bottle: 12,
  stick: 14,
} as const;

export const DEBRIS_KINDS = Object.keys(DEBRIS_COUNTS) as DebrisKind[];
export const PERSISTENT_PIECES_PER_KIND = 3;
export const DEBRIS_SEED = 0x44e2a5;

export const FLOW_BOUNDS = {
  minX: -DRAINAGE.waterXHalf + 0.08,
  maxX: DRAINAGE.waterXHalf - 0.08,
  birthZ: DRAINAGE.upstreamZ,
  catchZ: DRAINAGE.catchLineZ,
  gateZ: DRAINAGE.gateZ,
} as const;

export type DebrisKind = keyof typeof DEBRIS_COUNTS;

/** Reproducible state for one pooled instance, in scene metres and seconds. */
export type DebrisSpec = {
  kind: DebrisKind;
  index: number;
  persistent: boolean;
  baseX: number;
  catchX: number;
  birthZ: number;
  targetZ: number;
  drift: number;
  driftRate: number;
  phase: number;
  heading: number;
  scale: number;
  shade: number;
  speed: number;
  brakeDistance: number;
  ageOffset: number;
  holdDuration: number;
};

export type DebrisPose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  scale: number;
  velocityZ: number;
  caught: boolean;
};

const WATERLINE_OFFSET: Record<DebrisKind, number> = {
  leaf: 0.013,
  paper: 0.015,
  bag: 0.026,
  bottle: 0.037,
  stick: 0.018,
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(min: number, max: number, value: number) {
  const normalized = clamp((value - min) / (max - min), 0, 1);
  return normalized * normalized * (3 - 2 * normalized);
}

function positiveModulo(value: number, modulus: number) {
  const remainder = value % modulus;
  return remainder < 0 ? remainder + modulus : remainder;
}

/** A local fixed-seed generator: no Math.random, network data or frame-rate state. */
export function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function debrisStopTime(spec: DebrisSpec) {
  if (spec.persistent) return 0;
  const cruiseDistance = spec.targetZ - spec.birthZ - spec.brakeDistance;
  const cruiseTime = Math.max(0, cruiseDistance) / spec.speed;
  // Constant deceleration from cruise speed to exactly zero over brakeDistance.
  return cruiseTime + (2 * spec.brakeDistance) / spec.speed;
}

export function debrisCycleDuration(spec: DebrisSpec) {
  return spec.persistent ? Number.POSITIVE_INFINITY : debrisStopTime(spec) + spec.holdDuration;
}

export function createDebrisSpecs(seed = DEBRIS_SEED): DebrisSpec[] {
  const random = createSeededRandom(seed);
  const range = (min: number, max: number) => min + (max - min) * random();
  const specs: DebrisSpec[] = [];

  for (const kind of DEBRIS_KINDS) {
    for (let index = 0; index < DEBRIS_COUNTS[kind]; index += 1) {
      const persistent = index < PERSISTENT_PIECES_PER_KIND;
      const targetZ = FLOW_BOUNDS.catchZ - range(0.09, 0.68);
      const spec: DebrisSpec = {
        kind,
        index,
        persistent,
        baseX: range(-DRAINAGE.waterXHalf + 0.34, DRAINAGE.waterXHalf - 0.34),
        catchX: range(-DRAINAGE.waterXHalf + 0.36, DRAINAGE.waterXHalf - 0.36),
        birthZ: FLOW_BOUNDS.birthZ,
        targetZ,
        drift: range(0.055, 0.19),
        driftRate: range(0.28, 0.65),
        phase: range(0, Math.PI * 2),
        heading: range(-Math.PI, Math.PI),
        scale: range(0.76, 1.21),
        shade: random(),
        speed: range(0.24, 0.43),
        brakeDistance: range(0.76, 1.42),
        ageOffset: 0,
        holdDuration: range(34, 84),
      };
      // Offsets pre-populate the whole channel without deterministic grid spacing.
      // Persistent pieces never cycle or disappear.
      if (!persistent) spec.ageOffset = range(0, debrisStopTime(spec));
      specs.push(spec);
    }
  }
  return specs;
}

/**
 * Time-sampled, deterministic instance motion. No integration, so large frame deltas
 * cannot overshoot the grate. Persistent refuse remains in its assigned catch slot.
 * Transient pieces stop, hold, then become invisible before a new upstream birth.
 */
export function sampleDebrisPose(spec: DebrisSpec, time: number): DebrisPose {
  const safeTime = Number.isFinite(time) ? Math.max(0, time) : 0;
  const waveTime = safeTime + spec.ageOffset;
  const bob = Math.sin(waveTime * 1.65 + spec.phase) * 0.006
    + Math.sin(waveTime * 0.73 + spec.phase * 1.7) * 0.003;
  const rocking = spec.kind === "bottle" ? 1.5 : spec.kind === "bag" ? 1.25 : 1;

  if (spec.persistent) {
    return {
      x: clamp(spec.catchX + Math.sin(waveTime * 0.32 + spec.phase) * 0.012, FLOW_BOUNDS.minX, FLOW_BOUNDS.maxX),
      y: DRAINAGE.waterY + WATERLINE_OFFSET[spec.kind] + bob * 0.55,
      z: spec.targetZ,
      yaw: spec.heading + Math.sin(waveTime * 0.23 + spec.phase) * 0.035,
      pitch: Math.sin(waveTime * 1.1 + spec.phase) * 0.025 * rocking,
      roll: Math.cos(waveTime * 0.91 + spec.phase) * 0.035 * rocking,
      scale: spec.scale,
      velocityZ: 0,
      caught: true,
    };
  }

  const stopTime = debrisStopTime(spec);
  const cycleDuration = debrisCycleDuration(spec);
  const age = positiveModulo(waveTime, cycleDuration);
  const cruiseDistance = Math.max(0, spec.targetZ - spec.birthZ - spec.brakeDistance);
  const cruiseTime = cruiseDistance / spec.speed;
  const brakingTime = (2 * spec.brakeDistance) / spec.speed;
  const brakingAge = clamp(age - cruiseTime, 0, brakingTime);

  let z: number;
  let velocityZ: number;
  if (age <= cruiseTime) {
    z = spec.birthZ + spec.speed * age;
    velocityZ = spec.speed;
  } else if (age < stopTime) {
    const travel = spec.speed * brakingAge
      - (spec.speed / (2 * brakingTime)) * brakingAge * brakingAge;
    z = spec.birthZ + cruiseDistance + travel;
    velocityZ = spec.speed * (1 - brakingAge / brakingTime);
  } else {
    z = spec.targetZ;
    velocityZ = 0;
  }
  z = clamp(z, spec.birthZ, spec.targetZ);

  const brakingInfluence = smoothstep(cruiseTime, stopTime, age);
  const flowX = spec.baseX + Math.sin(waveTime * spec.driftRate + spec.phase) * spec.drift;
  const targetInfluence = smoothstep(spec.targetZ - 2.1, spec.targetZ, z);
  const x = clamp(
    flowX * (1 - targetInfluence) + spec.catchX * targetInfluence,
    FLOW_BOUNDS.minX,
    FLOW_BOUNDS.maxX,
  );

  // This immersion/scale envelope hides pool recycling away from the gate crossing.
  // In particular, at the cycle boundary scale is exactly zero: no visible teleport.
  const immersion = smoothstep(stopTime + spec.holdDuration - 6, cycleDuration, age);
  const birthVisibility = smoothstep(0, 1.8, age);
  const visibility = birthVisibility * (1 - immersion);
  const caught = age >= stopTime;

  return {
    x,
    y: DRAINAGE.waterY + WATERLINE_OFFSET[spec.kind] + bob * (1 - immersion) - immersion * 0.22,
    z,
    yaw: spec.heading + Math.sin(waveTime * 0.5 + spec.phase) * 0.19 * (1 - brakingInfluence * 0.8),
    pitch: Math.sin(waveTime * 1.4 + spec.phase) * 0.047 * rocking,
    roll: Math.cos(waveTime * 1.12 + spec.phase) * 0.062 * rocking,
    scale: spec.scale * visibility,
    velocityZ: Math.max(0, velocityZ),
    caught,
  };
}
