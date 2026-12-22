"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import * as THREE from "three";
import { CAMERA_STATIONS, FOCUS_STATIONS } from "./scene-contract";
import { sampleLinearStations } from "./trajectory";

export type SceneProps = {
  progress: MotionValue<number>;
  reducedMotion: boolean;
  onFirstFrame?: () => void;
};

export function CinematicCamera({ progress, reducedMotion, onFirstFrame }: SceneProps) {
  const renderedFrames = useRef(0);
  const position = useRef(new THREE.Vector3());
  const target = useRef(new THREE.Vector3(0, 2.4, 0.7));
  const desiredPosition = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const offset = useRef(-0.15);
  const lastProj = useRef({ width: 0, height: 0, fov: 0, ox: Number.NaN, oy: Number.NaN });
  const { size } = useThree();
  useFrame(({ camera }, delta) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const raw = progress.get();
    const value = reducedMotion || !Number.isFinite(raw) ? 0 : THREE.MathUtils.clamp(raw, 0, 1);
    const width = Math.max(1, size.width);
    const height = Math.max(1, size.height);
    const mobile = width < 760;
    const nextFov = mobile ? 58 : 44;
    const nextPosition = sampleLinearStations(CAMERA_STATIONS, value);
    const nextTarget = sampleLinearStations(FOCUS_STATIONS, value);
    desiredPosition.current.set(nextPosition.x, nextPosition.y, nextPosition.z);
    desiredTarget.current.set(nextTarget.x, nextTarget.y, nextTarget.z);
    const damping = reducedMotion ? 1 : 1 - Math.exp(-4.8 * Math.min(delta, 0.08));
    if (renderedFrames.current === 0) {
      position.current.copy(desiredPosition.current);
      target.current.copy(desiredTarget.current);
    } else {
      position.current.lerp(desiredPosition.current, damping);
      target.current.lerp(desiredTarget.current, damping);
    }
    offset.current = THREE.MathUtils.damp(offset.current, mobile ? 0 : value < 0.23 ? -0.12 : 0, reducedMotion ? 12 : 3.6, Math.min(delta, 0.08));
    camera.position.copy(position.current);
    camera.lookAt(target.current);

    const ox = width * offset.current;
    const oy = mobile ? -height * 0.025 : 0;
    const prev = lastProj.current;
    if (
      prev.width !== width ||
      prev.height !== height ||
      prev.fov !== nextFov ||
      Math.abs(prev.ox - ox) > 0.01 ||
      Math.abs(prev.oy - oy) > 0.01
    ) {
      camera.fov = nextFov;
      camera.setViewOffset(width, height, ox, oy, width, height);
      camera.updateProjectionMatrix();
      prev.width = width;
      prev.height = height;
      prev.fov = nextFov;
      prev.ox = ox;
      prev.oy = oy;
    }
    renderedFrames.current += 1;
    if (renderedFrames.current === 2) onFirstFrame?.();
  });
  return null;
}
