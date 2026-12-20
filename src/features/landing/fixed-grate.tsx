"use client";

import { useEffect, useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { DRAINAGE as D } from "./scene-contract";
import { clonePbrSet, disposePbrSet, type PbrTextureSet } from "./use-pbr-textures";

interface FixedGrateProps {
  rustyMetal: PbrTextureSet;
  concrete: PbrTextureSet;
  anisotropy: number;
}

/** Fixed heavy weathered-steel grate: the inspection camera passes through a true physical gap. */
export function FixedGrate({ rustyMetal, concrete, anisotropy }: FixedGrateProps) {
  const textures = useMemo(() => {
    return {
      bar: clonePbrSet(rustyMetal, 0.4, 2.2, anisotropy),
      rail: clonePbrSet(rustyMetal, 3.2, 0.35, anisotropy),
      ring: clonePbrSet(rustyMetal, 4.5, 0.5, anisotropy),
      plinth: clonePbrSet(concrete, 0.8, 0.6, anisotropy),
    };
  }, [anisotropy, concrete, rustyMetal]);

  const materials = useMemo(() => {
    const steelBar = new THREE.MeshStandardMaterial({
      name: "Weathered iron grate bar",
      color: "#c5cfd1",
      map: textures.bar.map,
      normalMap: textures.bar.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.bar.roughnessMap,
      roughness: 0.78,
      metalnessMap: textures.bar.metalnessMap,
      metalness: 0.88,
      envMapIntensity: 1.25,
    });
    const steelRail = new THREE.MeshStandardMaterial({
      name: "Weathered iron cross rail",
      color: "#b4c0c2",
      map: textures.rail.map,
      normalMap: textures.rail.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: textures.rail.roughnessMap,
      roughness: 0.74,
      metalnessMap: textures.rail.metalnessMap,
      metalness: 0.9,
      envMapIntensity: 1.3,
    });
    const steelRing = new THREE.MeshStandardMaterial({
      name: "Arched steel flange collar",
      color: "#b8c2c2",
      map: textures.ring.map,
      normalMap: textures.ring.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: textures.ring.roughnessMap,
      roughness: 0.72,
      metalnessMap: textures.ring.metalnessMap,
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
      map: textures.plinth.map,
      normalMap: textures.plinth.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.plinth.roughnessMap,
      roughness: 0.84,
    });
    return { steelBar, steelRail, steelRing, boltMat, wetSleeve, plinthMat };
  }, [textures]);

  useEffect(
    () => () => {
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(textures).forEach(disposePbrSet);
    },
    [materials, textures],
  );

  // Arch bolt angles along the steel flange ring
  const ringBolts = useMemo(
    () =>
      Array.from({ length: 13 }, (_, idx) => {
        const angle = 0.2 + (idx / 12) * (Math.PI - 0.4);
        return {
          x: Math.cos(angle) * 3.19,
          y: Math.sin(angle) * 3.19,
          rotZ: angle,
        };
      }),
    [],
  );

  return (
    <group name="fixed-drainage-grate">
      {/* Vertical steel bars: exact dimensions and positions from DRAINAGE contract */}
      {D.barXs.map((x) => {
        const bottom = D.floorY + 0.06;
        const top = Math.sqrt(Math.max(0.05, D.apertureRadius ** 2 - x ** 2));
        return (
          <group key={x}>
            <RoundedBox
              args={[D.barThickX, top - bottom, D.barDepth]}
              radius={0.011}
              smoothness={3}
              position={[x, (top + bottom) / 2, D.gateZ]}
              material={materials.steelBar}
              castShadow
              receiveShadow
            />
            {/* Welded wet base collar just above waterline */}
            <mesh
              position={[x, D.waterY + 0.07, D.gateZ]}
              material={materials.wetSleeve}
              receiveShadow
            >
              <boxGeometry args={[D.barThickX + 0.022, 0.24, D.barDepth + 0.022]} />
            </mesh>
            {/* Welded bracket collars at both cross rails */}
            {D.railYs.map((ry) => (
              <group key={ry}>
                {top - 0.06 > ry && (
                  <mesh position={[x, ry, D.gateZ]} material={materials.steelRail} castShadow>
                    <boxGeometry args={[D.barThickX + 0.026, 0.115, D.barDepth + 0.068]} />
                  </mesh>
                )}
              </group>
            ))}
          </group>
        );
      })}

      {/* Horizontal heavy I-channel cross rails with rivets */}
      {D.railYs.map((y) => (
        <group key={y} position={[0, y, D.gateZ]}>
          <RoundedBox
            args={[6.36, 0.08, 0.155]}
            radius={0.01}
            smoothness={2}
            material={materials.steelRail}
            castShadow
            receiveShadow
          />
          <mesh position={[0, 0.044, 0.068]} material={materials.steelRing}>
            <boxGeometry args={[6.36, 0.016, 0.032]} />
          </mesh>
          <mesh position={[0, -0.044, 0.068]} material={materials.steelRing}>
            <boxGeometry args={[6.36, 0.016, 0.032]} />
          </mesh>
          {D.barXs.map((bx) => (
            <mesh
              key={bx}
              position={[bx, 0, 0.084]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.boltMat}
            >
              <cylinderGeometry args={[0.014, 0.014, 0.024, 6]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Vertical side jambs & concrete anchor plinths */}
      {[-3.16, 3.16].map((x) => (
        <group key={x}>
          <RoundedBox
            args={[0.16, 1.72, 0.18]}
            radius={0.018}
            smoothness={2}
            position={[x, -0.76, D.gateZ]}
            material={materials.steelRail}
            castShadow
            receiveShadow
          />
          {/* Anchor bracket plate & 4 hex bolts */}
          <group position={[x, -1.36, D.gateZ + 0.095]}>
            <RoundedBox args={[0.3, 0.34, 0.05]} radius={0.008} smoothness={2} material={materials.steelRing} castShadow />
            {[-0.08, 0.08].flatMap((dx) =>
              [-0.1, 0.1].map((dy) => (
                <mesh
                  key={`${dx}-${dy}`}
                  position={[dx, dy, 0.036]}
                  rotation={[Math.PI / 2, 0, 0]}
                  material={materials.boltMat}
                >
                  <cylinderGeometry args={[0.024, 0.024, 0.038, 6]} />
                </mesh>
              )),
            )}
          </group>
          {/* Corner gusset plates linking side jamb to upper & lower cross rails */}
          {D.railYs.map((ry) => (
            <mesh
              key={ry}
              position={[x + (x < 0 ? 0.14 : -0.14), ry + (ry < 0 ? 0.09 : -0.09), D.gateZ]}
              rotation={[0, 0, x < 0 ? Math.PI / 4 : -Math.PI / 4]}
              material={materials.steelRail}
            >
              <boxGeometry args={[0.18, 0.05, 0.045]} />
            </mesh>
          ))}
          {/* Submerged concrete anchor pier */}
          <mesh position={[x + (x < 0 ? -0.02 : 0.02), -1.52, D.gateZ + 0.04]} material={materials.plinthMat} receiveShadow>
            <boxGeometry args={[0.34, 0.32, 0.38]} />
          </mesh>
        </group>
      ))}

      {/* Heavy arched steel flange collar + perimeter hex bolts */}
      <mesh position={[0, 0, D.gateZ]} material={materials.steelRing} castShadow receiveShadow>
        <torusGeometry args={[3.185, 0.095, 16, 84, Math.PI]} />
      </mesh>
      <mesh position={[0, 0, D.gateZ + 0.04]} material={materials.steelRail}>
        <torusGeometry args={[3.13, 0.038, 10, 72, Math.PI]} />
      </mesh>
      {ringBolts.map((b, i) => (
        <mesh
          key={i}
          position={[b.x, b.y, D.gateZ + 0.088]}
          rotation={[Math.PI / 2, 0, b.rotZ]}
          material={materials.boltMat}
        >
          <cylinderGeometry args={[0.021, 0.021, 0.035, 6]} />
        </mesh>
      ))}
    </group>
  );
}
