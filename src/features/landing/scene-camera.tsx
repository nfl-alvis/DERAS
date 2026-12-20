"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import * as THREE from "three";

export type SceneProps = {
  progress: MotionValue<number>;
  reducedMotion: boolean;
  onFirstFrame?: () => void;
};

// Continuous inspection route: city -> orbit -> grate -> channel -> emergence -> city.
export const CAMERA_STATIONS: [number, number, number][] = [
  [11, 10.4, 17.2],
  [9.2, 6.6, 13.5],
  [3.2, 2.6, 9.1],
  [0.15, 0.55, 4.0],
  [0.55, -0.25, -3.4],
  [0.8, 8.2, 12.0],
  [12.5, 13.2, -9.0],
  [8.5, 11.0, 17.5],
];
export const FOCUS_STATIONS: [number, number, number][] = [
  [0, 2.4, 0.7],
  [0, 2.0, 0.9],
  [-0.2, 0.1, 4.4],
  [-1.15, -0.1, 4.5],
  [0, 0.1, -5.1],
  [0, 3.0, 3.8],
  [0, 3.4, 0.5],
  [0, 1.5, 1.0],
];

export function CinematicCamera({ progress, reducedMotion, onFirstFrame }: SceneProps) {
  const renderedFrames = useRef(0);
  const position = useRef(new THREE.Vector3());
  const target = useRef(new THREE.Vector3(0, 2.4, 0.7));
  const desiredPosition = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const offset = useRef(-0.15);
  const { size } = useThree();
  const curves = useMemo(() => ({
    camera: new THREE.CatmullRomCurve3(CAMERA_STATIONS.map((point) => new THREE.Vector3(...point)), false, "centripetal"),
    focus: new THREE.CatmullRomCurve3(FOCUS_STATIONS.map((point) => new THREE.Vector3(...point)), false, "centripetal"),
  }), []);
  useFrame(({ camera }, delta) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const raw = progress.get();
    const value = reducedMotion || !Number.isFinite(raw) ? 0 : THREE.MathUtils.clamp(raw, 0, 1);
    const width = Math.max(1, size.width);
    const height = Math.max(1, size.height);
    const mobile = width < 760;
    camera.fov = mobile ? 54 : 39;
    const copyOnRight = value > 0.56 && value < 0.78;
    desiredPosition.current.set(...curves.camera.getPoint(value).toArray());
    desiredTarget.current.copy(curves.focus.getPoint(Math.min(value + 0.045, 1), desiredTarget.current));
    if (value > 0.4 && value < 0.69) {
      desiredTarget.current.x *= 0.2;
      desiredTarget.current.y = -0.55;
    }
    if (mobile) desiredPosition.current.multiplyScalar(1.12);
    const damping = reducedMotion ? 1 : 1 - Math.exp(-6 * Math.min(delta, 0.08));
    if (renderedFrames.current === 0) {
      position.current.copy(desiredPosition.current);
      target.current.copy(desiredTarget.current);
    } else {
      position.current.lerp(desiredPosition.current, damping);
      target.current.lerp(desiredTarget.current, damping);
    }
    offset.current = THREE.MathUtils.damp(offset.current, mobile ? 0 : copyOnRight ? 0.14 : -0.16, reducedMotion ? 12 : 3.6, Math.min(delta, 0.08));
    camera.position.copy(position.current);
    camera.lookAt(target.current);

    camera.setViewOffset(width, height, width * offset.current, mobile ? -height * 0.025 : 0, width, height);
    camera.updateProjectionMatrix();
    renderedFrames.current += 1;
    if (renderedFrames.current === 2) onFirstFrame?.();
  });
  return null;
}
