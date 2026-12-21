"use client";

import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Environment, Lightformer } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CinematicCamera, type SceneProps } from "./scene-camera";
import { UrbanDiorama } from "./urban-diorama";
import { FixedGrate } from "./fixed-grate";
import { DrainageAtmosphere } from "./atmosphere";
import { DRAINAGE } from "./scene-contract";
import { clonePbrSet, disposePbrSet, useDrainageTextures, type DrainageTextureLibrary } from "./use-pbr-textures";
import { getWibLightingPreset, type WibLightingPreset } from "./wib-lighting";

const MATERIAL = {
  ember: "#f2b85c",
};

/** Multi-layer civil-engineering concrete culvert with formwork vault, collar ribs, wet waterline, and wing walls. */
function ConcreteCulvert({ textures, anisotropy }: { textures: DrainageTextureLibrary; anisotropy: number }) {
  const texSets = useMemo(
    () => ({
      vault: clonePbrSet(textures.concrete, 0.36, 0.36, anisotropy),
      rib: clonePbrSet(textures.concrete, 1.8, 0.45, anisotropy),
      headwall: clonePbrSet(textures.concrete, 0.28, 0.28, anisotropy),
      wetPlaster: clonePbrSet(textures.mossyPlaster, 5.2, 1.15, anisotropy),
      wingStone: clonePbrSet(textures.mossyStone, 2.2, 1.8, anisotropy),
      rustPipe: clonePbrSet(textures.rustyMetal, 1.2, 1.2, anisotropy),
    }),
    [anisotropy, textures],
  );

  const materials = useMemo(() => {
    const vault = new THREE.MeshStandardMaterial({
      name: "Formwork concrete culvert barrel",
      color: "#a8aba1",
      map: texSets.vault.map,
      normalMap: texSets.vault.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: texSets.vault.roughnessMap,
      roughness: 0.82,
      aoMap: texSets.vault.aoMap,
      aoMapIntensity: 0.65,
      side: THREE.DoubleSide,
    });
    const rib = new THREE.MeshStandardMaterial({
      name: "Reinforced concrete collar rib",
      color: "#8e9389",
      map: texSets.rib.map,
      normalMap: texSets.rib.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: texSets.rib.roughnessMap,
      roughness: 0.78,
    });
    const headwall = new THREE.MeshStandardMaterial({
      name: "Concrete portal headwall",
      color: "#989d92",
      map: texSets.headwall.map,
      normalMap: texSets.headwall.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: texSets.headwall.roughnessMap,
      roughness: 0.8,
      aoMap: texSets.headwall.aoMap,
      aoMapIntensity: 0.55,
    });
    const wetWall = new THREE.MeshStandardMaterial({
      name: "Wet mossy lower drainage wall",
      color: "#8c9385",
      map: texSets.wetPlaster.map,
      normalMap: texSets.wetPlaster.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: texSets.wetPlaster.roughnessMap,
      roughness: 0.56,
      metalness: 0.04,
      envMapIntensity: 1.2,
    });
    // Height-based glistening waterline shader darkening concrete just above waterY!
    wetWall.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterY = { value: DRAINAGE.waterY };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWetWorld;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvWetWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWetWorld;\nuniform float uWaterY;")
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          #include <color_fragment>
          float wetBand = 1.0 - smoothstep(uWaterY + 0.08, uWaterY + 1.05, vWetWorld.y);
          float algaeBand = smoothstep(uWaterY - 0.05, uWaterY + 0.14, vWetWorld.y)
            * (1.0 - smoothstep(uWaterY + 0.18, uWaterY + 0.62, vWetWorld.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.42, wetBand * 0.82);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.18, 0.10), algaeBand * 0.58);
          `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          /* glsl */ `
          #include <roughnessmap_fragment>
          float wetGloss = 1.0 - smoothstep(uWaterY + 0.05, uWaterY + 0.92, vWetWorld.y);
          roughnessFactor = mix(roughnessFactor, 0.16, wetGloss * 0.9);
          `,
        );
    };
    wetWall.customProgramCacheKey = () => "deras-wet-wall-v2";

    const wingStone = new THREE.MeshStandardMaterial({
      name: "Flared mossy stone wing wall",
      color: "#9aa092",
      map: texSets.wingStone.map,
      normalMap: texSets.wingStone.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: texSets.wingStone.roughnessMap,
      roughness: 0.72,
    });
    const rustPipe = new THREE.MeshStandardMaterial({
      name: "Cast iron side outfall pipe",
      color: "#b0bbb9",
      map: texSets.rustPipe.map,
      normalMap: texSets.rustPipe.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: texSets.rustPipe.roughnessMap,
      roughness: 0.68,
      metalnessMap: texSets.rustPipe.metalnessMap,
      metalness: 0.86,
    });
    const darkHole = new THREE.MeshStandardMaterial({
      name: "Recessed pipe cavity",
      color: "#090f12",
      roughness: 0.98,
    });
    const hazardYellow = new THREE.MeshStandardMaterial({
      name: "Weathered safety marker",
      color: "#c9a342",
      roughness: 0.62,
    });
    const hazardBlack = new THREE.MeshStandardMaterial({
      name: "Hazard black stripe",
      color: "#1c2224",
      roughness: 0.68,
    });
    return { vault, rib, headwall, wetWall, wingStone, rustPipe, darkHole, hazardYellow, hazardBlack };
  }, [texSets]);

  // Extruded thick concrete arch barrel vault (open front & back!)
  const archProfile = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(3.55, -0.05);
    shape.absarc(0, 0, 3.55, 0, Math.PI, false);
    shape.lineTo(-3.2, -0.05);
    shape.absarc(0, 0, 3.2, Math.PI, 0, true);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {
      depth: DRAINAGE.frontZ - DRAINAGE.backZ,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.045,
      bevelThickness: 0.045,
      curveSegments: 72,
    });
  }, []);

  // Architectural portal headwall spandrels surrounding the arch opening (both z=6 and z=-12!)
  const headwallGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-5.8, -1.75);
    shape.lineTo(5.8, -1.75);
    shape.lineTo(5.8, 3.82);
    shape.lineTo(-5.8, 3.82);
    shape.closePath();

    const opening = new THREE.Path();
    opening.moveTo(-3.18, -1.75);
    opening.lineTo(-3.18, 0);
    opening.absarc(0, 0, 3.22, Math.PI, 0, true);
    opening.lineTo(3.18, -1.75);
    opening.closePath();
    shape.holes.push(opening);

    return new THREE.ExtrudeGeometry(shape, {
      depth: 0.56,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      curveSegments: 64,
    });
  }, []);

  useEffect(
    () => () => {
      archProfile.dispose();
      headwallGeo.dispose();
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(texSets).forEach(disposePbrSet);
    },
    [archProfile, headwallGeo, materials, texSets],
  );

  // Structural collar ribs every 3 metres inside the culvert barrel
  const ribZs = [-11.82, -8.8, -5.8, -2.8, 0.2, 3.2, 5.75];

  return (
    <group name="concrete-culvert-structure">
      {/* Main formwork arch vault */}
      <mesh
        castShadow
        receiveShadow
        position={[0, 0, DRAINAGE.backZ]}
        geometry={archProfile}
        material={materials.vault}
      />

      {/* Structural arch collar ribs */}
      {ribZs.map((z) => (
        <mesh key={z} position={[0, 0, z]} material={materials.rib} castShadow receiveShadow>
          <torusGeometry args={[3.36, 0.095, 14, 72, Math.PI]} />
        </mesh>
      ))}

      {/* Front entrance & rear exit concrete portal headwalls with keystone arch rings */}
      <mesh position={[0, 0, DRAINAGE.frontZ - 0.16]} geometry={headwallGeo} material={materials.headwall} castShadow receiveShadow />
      <mesh position={[0, 0, DRAINAGE.backZ - 0.42]} geometry={headwallGeo} material={materials.headwall} castShadow receiveShadow />
      <mesh position={[0, 0, DRAINAGE.frontZ + 0.43]} material={materials.rib} castShadow receiveShadow>
        <torusGeometry args={[3.4, 0.16, 16, 80, Math.PI]} />
      </mesh>
      <mesh position={[0, 0, DRAINAGE.backZ - 0.46]} material={materials.rib} castShadow receiveShadow>
        <torusGeometry args={[3.4, 0.15, 16, 80, Math.PI]} />
      </mesh>

      {/* Flared retaining wing walls at front entrance & exit portal */}
      {[-1, 1].map((side) => (
        <group key={side}>
          {/* Front wing wall */}
          <mesh
            position={[side * 4.45, 0.45, 7.65]}
            rotation={[0, side * -0.44, 0]}
            material={materials.wingStone}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.72, 4.6, 3.8]} />
          </mesh>
          {/* Wing coping cap */}
          <mesh
            position={[side * 4.45, 2.84, 7.65]}
            rotation={[0, side * -0.44, 0]}
            material={materials.rib}
          >
            <boxGeometry args={[0.88, 0.22, 3.92]} />
          </mesh>
          {/* Rear exit wing wall */}
          <mesh
            position={[side * 4.5, 0.45, -13.75]}
            rotation={[0, side * 0.42, 0]}
            material={materials.wingStone}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.72, 4.6, 3.8]} />
          </mesh>
          <mesh
            position={[side * 4.5, 2.84, -13.75]}
            rotation={[0, side * 0.42, 0]}
            material={materials.rib}
          >
            <boxGeometry args={[0.88, 0.22, 3.92]} />
          </mesh>
        </group>
      ))}

      {/* Subtle hazard chevron clearance plate centered on front portal headwall */}
      <group position={[0, 3.55, DRAINAGE.frontZ + 0.45]}>
        <mesh material={materials.hazardBlack}>
          <boxGeometry args={[1.6, 0.24, 0.05]} />
        </mesh>
        {[-0.56, -0.28, 0, 0.28, 0.56].map((hx, idx) => (
          <mesh key={idx} position={[hx, 0, 0.032]} rotation={[0, 0, 0.35]} material={materials.hazardYellow}>
            <boxGeometry args={[0.14, 0.2, 0.02]} />
          </mesh>
        ))}
      </group>

      {/* Wet lower vertical drainage walls + structural walkway ledges (replaces floating square tiles!) */}
      {[-3.14, 3.14].map((x) => (
        <group key={x}>
          <mesh castShadow receiveShadow position={[x, -0.68, -3]} material={materials.wetWall}>
            <boxGeometry args={[0.26, 2.25, 18.2]} />
          </mesh>
          {/* Upper ledge / haunch lip along interior wall */}
          <mesh position={[x + (x < 0 ? 0.14 : -0.14), 0.38, -3]} material={materials.rib} receiveShadow>
            <boxGeometry args={[0.18, 0.14, 18.0]} />
          </mesh>
        </group>
      ))}

      {/* Recessed concrete drainage weep-holes with wet vertical dark drip stains */}
      {[-3.0, 3.0].map((x) =>
        [-9.8, -7.2, -4.4, -1.8, 0.8, 3.6].map((z) => (
          <group key={`${x}-${z}`} position={[x, -0.78, z]}>
            <mesh rotation={[0, 0, Math.PI / 2]} material={materials.darkHole}>
              <cylinderGeometry args={[0.075, 0.075, 0.08, 12]} />
            </mesh>
            <mesh position={[x < 0 ? 0.025 : -0.025, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.rustPipe}>
              <torusGeometry args={[0.082, 0.018, 8, 18]} />
            </mesh>
          </group>
        )),
      )}

      {/* Side cast-iron storm outfall pipes seated flush into inner concrete walls */}
      {[
        { x: -3.14, y: -0.58, z: 1.4, r: 0.24, dir: 1 },
        { x: 3.14, y: -0.62, z: -4.6, r: 0.26, dir: -1 },
      ].map((pipe, idx) => (
        <group key={idx} position={[pipe.x, pipe.y, pipe.z]}>
          {/* Outer steel barrel projecting from wall face */}
          <mesh rotation={[0, 0, Math.PI / 2]} material={materials.rustPipe} castShadow>
            <cylinderGeometry args={[pipe.r + 0.032, pipe.r + 0.032, 0.44, 24]} />
          </mesh>
          {/* Flush mounting collar ring hugging wall face at x = ±3.01 */}
          <mesh position={[pipe.dir * 0.13, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.rustPipe}>
            <torusGeometry args={[pipe.r + 0.048, 0.034, 10, 28]} />
          </mesh>
          {/* Open-mouth rim flange */}
          <mesh position={[pipe.dir * 0.22, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={materials.rustPipe}>
            <torusGeometry args={[pipe.r + 0.025, 0.024, 10, 28]} />
          </mesh>
          {/* Dark recessed bore facing inward */}
          <mesh position={[pipe.dir * 0.215, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.darkHole}>
            <cylinderGeometry args={[pipe.r - 0.006, pipe.r - 0.006, 0.03, 24]} />
          </mesh>
        </group>
      ))}

      {/* Service inspection steel ladder recessed against right interior wall */}
      <group position={[2.93, -0.35, 2.8]}>
        {[-0.22, 0.22].map((dz) => (
          <mesh key={dz} position={[0, 0.25, dz]} material={materials.rustPipe}>
            <cylinderGeometry args={[0.022, 0.022, 1.9, 10]} />
          </mesh>
        ))}
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} position={[0, -0.52 + i * 0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.rustPipe}>
            <cylinderGeometry args={[0.018, 0.018, 0.44, 10]} />
          </mesh>
        ))}
      </group>

      {/* Top culvert slab under street deck (normalized [0,1] UVs -> use rib repeat instead of world-meter headwall) */}
      <mesh castShadow receiveShadow position={[0, 3.6, 0.3]} material={materials.rib}>
        <boxGeometry args={[11.6, 0.34, 11.4]} />
      </mesh>
    </group>
  );
}

/** Subtle floating ultrasonic/citizen-report beacon marker anchored gently near the waterline. */
function ReportMarker() {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ring.current) {
      const pulse = 1 + ((t * 0.55) % 1) * 0.85;
      ring.current.scale.set(pulse, pulse, 1);
      const mat = ring.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - ((t * 0.55) % 1)) * 0.55;
    }
  });
  return (
    <group position={[-1.45, DRAINAGE.waterY + 0.06, 3.4]}>
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.14, 0.16, 0.1, 20]} />
        <meshStandardMaterial color="#1f2d30" metalness={0.78} roughness={0.34} />
      </mesh>
      <mesh position={[0, 0.14, 0]}>
        <sphereGeometry args={[0.085, 20, 16]} />
        <meshStandardMaterial
          color={MATERIAL.ember}
          emissive={MATERIAL.ember}
          emissiveIntensity={1.6}
          roughness={0.22}
        />
      </mesh>
      <mesh ref={ring} position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <ringGeometry args={[0.2, 0.24, 48]} />
        <meshBasicMaterial color={MATERIAL.ember} transparent opacity={0.45} depthWrite={false} />
      </mesh>
    </group>
  );
}

class EnvironmentBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.warn("[DERAS 3D] HDRI environment fallback:", error.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function ExposureSync({ exposure, period }: { exposure: number; period: string }) {
  const lastPeriodRef = useRef(period);
  useFrame((state) => {
    if (Math.abs(state.gl.toneMappingExposure - exposure) > 0.001) {
      state.gl.toneMappingExposure = exposure;
    }
    if (lastPeriodRef.current !== period) {
      lastPeriodRef.current = period;
      state.gl.shadowMap.needsUpdate = true;
    }
  });
  return null;
}

export function CinematicModel({ progress, reducedMotion, onFirstFrame }: SceneProps) {
  const { library, anisotropy } = useDrainageTextures();
  const [lighting, setLighting] = useState<WibLightingPreset>(() => getWibLightingPreset());

  useEffect(() => {
    const sync = () => setLighting(getWibLightingPreset());
    const interval = window.setInterval(sync, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <>
      <ExposureSync exposure={lighting.exposure} period={lighting.period} />
      <CinematicCamera progress={progress} reducedMotion={reducedMotion} onFirstFrame={onFirstFrame} />
      <color attach="background" args={[lighting.skyColor]} />
      <fogExp2 attach="fog" args={[lighting.fogColor, lighting.fogDensity]} />
      <EnvironmentBoundary>
        <Suspense fallback={null}>
          {lighting.period === "malam" ? (
            <Environment environmentIntensity={lighting.envIntensity} resolution={64} frames={1}>
              <Lightformer intensity={1.1} color="#4d739c" position={[0, 8, -10]} scale={[18, 6, 1]} />
              <Lightformer intensity={0.7} color="#e5a94c" position={[0, 2, -16]} scale={[8, 4, 1]} />
              <Lightformer intensity={0.45} color="#284158" position={[0, 5, 12]} scale={[14, 6, 1]} />
            </Environment>
          ) : (
            <Environment
              files="/hdri/approaching_storm_1k.hdr"
              background={lighting.showHdriBackground}
              backgroundBlurriness={lighting.showHdriBackground ? 0.035 : 0}
              environmentIntensity={lighting.envIntensity}
              resolution={256}
              frames={1}
            />
          )}
        </Suspense>
      </EnvironmentBoundary>

      {/* Time-of-day WIB (Asia/Jakarta) storm lighting */}
      <hemisphereLight args={[lighting.hemiSky, lighting.hemiGround, lighting.hemiIntensity]} />
      <directionalLight
        castShadow
        color={lighting.keyColor}
        intensity={lighting.keyIntensity}
        position={lighting.keyPosition}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-radius={3}
        shadow-bias={-0.0004}
        shadow-camera-near={1}
        shadow-camera-far={42}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
      />
      {/* Directional rim spilling in from the exit mouth */}
      <directionalLight
        color={lighting.exitRimColor}
        intensity={lighting.exitRimIntensity}
        position={[3, 6, -18]}
      />
      {/* Wet culvert bounce + warm sodium glow at dusk/night */}
      <pointLight position={[0, -0.2, 4.4]} color={lighting.waterBounceColor} intensity={lighting.waterBounceIntensity} distance={12} decay={2} />
      <pointLight position={[-0.2, 0.6, -10.8]} color={lighting.exitBounceColor} intensity={lighting.exitBounceIntensity} distance={16} decay={2} />

      <ConcreteCulvert textures={library} anisotropy={anisotropy} />
      <UrbanDiorama textures={library} anisotropy={anisotropy} lighting={lighting} />
      <FixedGrate rustyMetal={library.rustyMetal} concrete={library.concrete} anisotropy={anisotropy} />
      <DrainageAtmosphere lighting={lighting} />
      <ReportMarker />
    </>
  );
}

export { StaticCity } from "./static-city";
