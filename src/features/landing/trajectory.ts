import { MathUtils } from "three";
import { CAMERA_PHASES, type Point3 } from "./scene-contract";

export type SamplePoint = { x: number; y: number; z: number };

/** Piecewise linear stations: no spline overshooting a solid gate or a culvert wall. */
export function sampleLinearStations(
  stations: readonly Point3[],
  progress: number,
): SamplePoint {
  const value = Number.isFinite(progress) ? MathUtils.clamp(progress, 0, 1) : 0;
  for (let index = 1; index < stations.length; index += 1) {
    const start = CAMERA_PHASES[index - 1];
    const end = CAMERA_PHASES[index];
    if (value <= end || index === stations.length - 1) {
      const blend = MathUtils.clamp((value - start) / Math.max(end - start, 0.000001), 0, 1);
      return {
        x: MathUtils.lerp(stations[index - 1][0], stations[index][0], blend),
        y: MathUtils.lerp(stations[index - 1][1], stations[index][1], blend),
        z: MathUtils.lerp(stations[index - 1][2], stations[index][2], blend),
      };
    }
  }
  const last = stations[stations.length - 1];
  return { x: last[0], y: last[1], z: last[2] };
}
