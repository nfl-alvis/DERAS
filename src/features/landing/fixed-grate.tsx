"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { DRAINAGE as D } from "./scene-contract";
import { mergeStaticParts, type MergePart } from "./merge-helpers";
import type { PbrTextureSet } from "./use-pbr-textures";

interface FixedGrateProps {
  rustyMetal: PbrTextureSet;
  concrete: PbrTextureSet;
}

/** Fixed heavy weathered-steel grate: batched per material with zero texture cloning. */
export function FixedGrate({ rustyMetal, concrete }: FixedGrateProps) {
  const materials = useMemo(() => {
    const steelBar = new THREE.MeshStandardMaterial({
      name: "Weathered iron grate bar",
      color: "#c5cfd1",
      map: rustyMetal.map,
      normalMap: rustyMetal.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: rustyMetal.roughnessMap,
      roughness: 0.78,
      metalnessMap: rustyMetal.metalnessMap,
      metalness: 0.88,
      envMapIntensity: 1.25,
    });
    const steelRail = new THREE.MeshStandardMaterial({
      name: "Weathered iron cross rail",
      color: "#b4c0c2",
      map: rustyMetal.map,
      normalMap: rustyMetal.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: rustyMetal.roughnessMap,
      roughness: 0.74,
      metalnessMap: rustyMetal.metalnessMap,
      metalness: 0.9,
      envMapIntensity: 1.3,
    });
    const steelRing = new THREE.MeshStandardMaterial({
      name: "Arched steel flange collar",
      color: "#b8c2c2",
      map: rustyMetal.map,
      normalMap: rustyMetal.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: rustyMetal.roughnessMap,
      roughness: 0.72,
      metalnessMap: rustyMetal.metalnessMap,
      metalness: 0.9,
      envMapIntensity: 1.28,
    });
    const boltMat = new THREE.MeshStandardMaterial({
      name: "Rusted hex fastener",
      color: "#8f7a68",
      roughness: 0.48,
      metalness: 0.86,
    });
    const wetSleeve = new THREE.MeshStandardMaterial({
      name: "Submerged dark steel sleeve",
      color: "#3f4c4d",
      roughness: 0.24,
      metalness: 0.85,
      envMapIntensity: 1.5,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      name: "Grate anchor plinth",
      color: "#8d8e84",
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.84,
    });
    return { steelBar, steelRail, steelRing, boltMat, wetSleeve, plinthMat };
  }, [concrete, rustyMetal]);

  const geometries = useMemo(() => {
    const barParts: MergePart[] = [];
    const sleeveParts: MergePart[] = [];
    const railCastParts: MergePart[] = [];
    const railPlainParts: MergePart[] = [];
    const ringCastParts: MergePart[] = [];
    const ringPlainParts: MergePart[] = [];
    const boltParts: MergePart[] = [];
    const plinthParts: MergePart[] = [];

    for (const x of D.barXs) {
      const bottom = D.floorY + 0.06;
      const top = Math.sqrt(Math.max(0.05, D.apertureRadius ** 2 - x ** 2));
      barParts.push({
        geometry: new RoundedBoxGeometry(D.barThickX, top - bottom, D.barDepth, 3, 0.011),
        position: [x, (top + bottom) / 2, D.gateZ],
        repeat: [0.4, 2.2],
      });
      sleeveParts.push({
        geometry: new THREE.BoxGeometry(D.barThickX + 0.022, 0.24, D.barDepth + 0.022),
        position: [x, D.waterY + 0.07, D.gateZ],
      });
      for (const ry of D.railYs) {
        if (top - 0.06 > ry) {
          railCastParts.push({
            geometry: new THREE.BoxGeometry(D.barThickX + 0.026, 0.115, D.barDepth + 0.068),
            position: [x, ry, D.gateZ],
            repeat: [3.2, 0.35],
          });
        }
      }
    }

    for (const y of D.railYs) {
      railCastParts.push({
        geometry: new RoundedBoxGeometry(6.36, 0.08, 0.155, 2, 0.01),
        position: [0, y, D.gateZ],
        repeat: [3.2, 0.35],
      });
      ringPlainParts.push({
        geometry: new THREE.BoxGeometry(6.36, 0.016, 0.032),
        position: [0, y + 0.044, D.gateZ + 0.068],
        repeat: [4.5, 0.5],
      });
      ringPlainParts.push({
        geometry: new THREE.BoxGeometry(6.36, 0.016, 0.032),
        position: [0, y - 0.044, D.gateZ + 0.068],
        repeat: [4.5, 0.5],
      });
      for (const bx of D.barXs) {
        boltParts.push({
          geometry: new THREE.CylinderGeometry(0.014, 0.014, 0.024, 6),
          position: [bx, y, D.gateZ + 0.084],
          rotation: [Math.PI / 2, 0, 0],
        });
      }
    }

    for (const x of [-3.16, 3.16]) {
      railCastParts.push({
        geometry: new RoundedBoxGeometry(0.16, 1.72, 0.18, 2, 0.018),
        position: [x, -0.76, D.gateZ],
        repeat: [3.2, 0.35],
      });
      ringCastParts.push({
        geometry: new RoundedBoxGeometry(0.3, 0.34, 0.05, 2, 0.008),
        position: [x, -1.36, D.gateZ + 0.095],
        repeat: [4.5, 0.5],
      });
      for (const dx of [-0.08, 0.08]) {
        for (const dy of [-0.1, 0.1]) {
          boltParts.push({
            geometry: new THREE.CylinderGeometry(0.024, 0.024, 0.038, 6),
            position: [x + dx, -1.36 + dy, D.gateZ + 0.131],
            rotation: [Math.PI / 2, 0, 0],
          });
        }
      }
      for (const ry of D.railYs) {
        railPlainParts.push({
          geometry: new THREE.BoxGeometry(0.18, 0.05, 0.045),
          position: [x + (x < 0 ? 0.14 : -0.14), ry + (ry < 0 ? 0.09 : -0.09), D.gateZ],
          rotation: [0, 0, x < 0 ? Math.PI / 4 : -Math.PI / 4],
          repeat: [3.2, 0.35],
        });
      }
      plinthParts.push({
        geometry: new THREE.BoxGeometry(0.34, 0.32, 0.38),
        position: [x + (x < 0 ? -0.02 : 0.02), -1.52, D.gateZ + 0.04],
        repeat: [0.8, 0.6],
      });
    }

    ringCastParts.push({
      geometry: new THREE.TorusGeometry(3.185, 0.095, 16, 84, Math.PI),
      position: [0, 0, D.gateZ],
      repeat: [4.5, 0.5],
    });
    railPlainParts.push({
      geometry: new THREE.TorusGeometry(3.13, 0.038, 10, 72, Math.PI),
      position: [0, 0, D.gateZ + 0.04],
      repeat: [3.2, 0.35],
    });

    for (let idx = 0; idx < 13; idx += 1) {
      const angle = 0.2 + (idx / 12) * (Math.PI - 0.4);
      boltParts.push({
        geometry: new THREE.CylinderGeometry(0.021, 0.021, 0.035, 6),
        position: [Math.cos(angle) * 3.19, Math.sin(angle) * 3.19, D.gateZ + 0.088],
        rotation: [Math.PI / 2, 0, angle],
      });
    }

    return {
      bar: mergeStaticParts(barParts, "grate-bars"),
      sleeve: mergeStaticParts(sleeveParts, "grate-sleeves"),
      railCast: mergeStaticParts(railCastParts, "grate-rails-cast"),
      railPlain: mergeStaticParts(railPlainParts, "grate-rails-plain"),
      ringCast: mergeStaticParts(ringCastParts, "grate-ring-cast"),
      ringPlain: mergeStaticParts(ringPlainParts, "grate-ring-plain"),
      bolts: mergeStaticParts(boltParts, "grate-bolts"),
      plinths: mergeStaticParts(plinthParts, "grate-plinths"),
    };
  }, []);

  useEffect(() => () => Object.values(geometries).forEach((g) => g.dispose()), [geometries]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  return (
    <group name="fixed-drainage-grate">
      <mesh geometry={geometries.bar} material={materials.steelBar} castShadow receiveShadow />
      <mesh geometry={geometries.sleeve} material={materials.wetSleeve} receiveShadow />
      <mesh geometry={geometries.railCast} material={materials.steelRail} castShadow receiveShadow />
      <mesh geometry={geometries.railPlain} material={materials.steelRail} />
      <mesh geometry={geometries.ringCast} material={materials.steelRing} castShadow receiveShadow />
      <mesh geometry={geometries.ringPlain} material={materials.steelRing} />
      <mesh geometry={geometries.bolts} material={materials.boltMat} />
      <mesh geometry={geometries.plinths} material={materials.plinthMat} receiveShadow />
    </group>
  );
}
