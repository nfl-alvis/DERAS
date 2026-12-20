"use client";

import { useEffect, useMemo, useRef } from "react";
import { ContactShadows, Environment } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { CinematicCamera, type SceneProps } from "./scene-camera";
import { UrbanDiorama } from "./urban-diorama";
import { FixedGrate } from "./fixed-grate";
import { DRAINAGE } from "./scene-contract";
import * as THREE from "three";

const MATERIAL = {
  night: "#0c2631",
  concrete: "#aaa99a",
  concreteDark: "#66736b",
  masonry: "#536c65",
  steel: "#29464b",
  ember: "#e9ba6b",
};

function useConcreteTexture() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(256, 256);
    let seed = 17;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < pixels.data.length; i += 4) {
      const shade = Math.round(151 + random() * 82);
      pixels.data[i] = shade;
      pixels.data[i + 1] = shade;
      pixels.data[i + 2] = shade;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = "#53635e";
    for (let i = 0; i < 19; i++) {
      const x = random() * 256;
      const y = random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 21 - 9, y + random() * 31 - 14);
      ctx.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 3);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
}

function Concrete({ texture }: { texture: THREE.Texture }) {
  const materials = useMemo(() => ({
    wall: new THREE.MeshStandardMaterial({ color: MATERIAL.concrete, map: texture, roughness: 0.8, bumpMap: texture, bumpScale: 0.045, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: "#c4c0ac", roughness: 0.76, bumpMap: texture, bumpScale: 0.04 }),
    dark: new THREE.MeshStandardMaterial({ color: MATERIAL.concreteDark, roughness: 0.91, bumpMap: texture, bumpScale: 0.055 }),
    wet: new THREE.MeshStandardMaterial({ color: MATERIAL.masonry, roughness: 0.4, metalness: 0.05, bumpMap: texture, bumpScale: 0.028 }),
  }), [texture]);
  useEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials]);
  const profile = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(3.45, 0);
    shape.absarc(0, 0, 3.45, 0.24, Math.PI, false);
    shape.lineTo(-3.2, -0.04);
    shape.absarc(0, 0, 3.2, Math.PI, 0.24, true);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {
      depth: DRAINAGE.frontZ - DRAINAGE.backZ,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.04,
      bevelThickness: 0.04,
      curveSegments: 48,
    });
  }, []);
  useEffect(() => () => profile.dispose(), [profile]);
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0, DRAINAGE.backZ]} geometry={profile} material={materials.wall} />
      {[-11.96, -8, -4, 0, 5.96].map((z, i) => (
        <mesh key={z} position={[0, 0, z]} rotation={[0, 0, 0.24]} material={materials.rim} castShadow>
          <torusGeometry args={[3.37, i === 3 ? 0.125 : 0.077, 10, 72, Math.PI - 0.48]} />
        </mesh>
      ))}
      <mesh castShadow receiveShadow position={[0, -1.87, 0]} material={materials.dark}>
        <boxGeometry args={[8.7, 0.5, 28]} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 3.64, 0.3]} material={materials.dark}>
        <boxGeometry args={[8.7, 0.4, 11.0]} />
      </mesh>
      {[-3.1, 3.1].map((x) => (
        <group key={x}>
          <mesh castShadow receiveShadow position={[x, -0.42, -3]} rotation={[0, x < 0 ? 0.018 : -0.018, 0]}>
            <boxGeometry args={[0.14, 2.15, 18.0]} />
            <primitive attach="material" object={materials.wet} />
          </mesh>
          {Array.from({ length: 30 }, (_, i) => (
            <mesh key={i} position={[x + (x < 0 ? 0.082 : -0.082), -0.55 - (i % 3) * 0.14, -11.4 + i * 0.58]} material={materials.wet}>
              <boxGeometry args={[0.024, 0.12 + (i % 2) * 0.15, 0.28 + (i % 3) * 0.17]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function StreetCap({ texture }: { texture: THREE.Texture }) {
  return (
    <group>
      <mesh position={[0, 3.742, 2.15]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[8.5, 5.6]} />
        <meshStandardMaterial color="#617375" roughness={0.66} bumpMap={texture} bumpScale={0.023} />
      </mesh>
      {[-3.66, 3.66].map((x) => (
        <mesh key={x} position={[x, 3.79, 1]} receiveShadow castShadow>
          <boxGeometry args={[0.12, 0.18, 8]} />
          <meshStandardMaterial color="#dad0b7" roughness={0.8} />
        </mesh>
      ))}
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[0, 3.75, -0.1 + i * 1.05]} receiveShadow>
          <boxGeometry args={[0.08, 0.017, 0.52]} />
          <meshStandardMaterial color="#ddd6bd" roughness={0.73} />
        </mesh>
      ))}
    </group>
  );
}

function ReportMarker() {
  const light = useRef<THREE.PointLight>(null);
  const halo = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!light.current || !halo.current) return;
    light.current.intensity = 1.6 + Math.sin(clock.elapsedTime * 1.6) * 0.28;
    halo.current.rotation.z = Math.sin(clock.elapsedTime * 0.42) * 0.13;
  });
  return (
    <group position={[-1.15, 0.06, 4.55]} ref={halo}>
      <pointLight ref={light} color={MATERIAL.ember} intensity={1.6} distance={3.4} />
      <mesh position={[0, 0.32, 0]} castShadow>
        <sphereGeometry args={[0.16, 24, 16]} />
        <meshStandardMaterial color={MATERIAL.ember} emissive={MATERIAL.ember} emissiveIntensity={0.38} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.12, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.1, 0.24, 20]} />
        <meshStandardMaterial color={MATERIAL.ember} roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.34, 0.026, 8, 64]} />
        <meshStandardMaterial color={MATERIAL.ember} transparent opacity={0.72} />
      </mesh>
    </group>
  );
}

export function CinematicModel({ progress, reducedMotion, onFirstFrame }: SceneProps) {
  const texture = useConcreteTexture();
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <>
      <CinematicCamera progress={progress} reducedMotion={reducedMotion} onFirstFrame={onFirstFrame} />
      <color attach="background" args={[MATERIAL.night]} />
      <fog attach="fog" args={[MATERIAL.night, 22, 54]} />
      <Environment files="/hdri/spruit_sunrise_1k.hdr" background resolution={256} frames={1} />
      <ambientLight intensity={0.4} color="#b5c9d0" />
      <hemisphereLight args={["#d8e4df", "#384b3d", 0.65]} />
      <directionalLight
        castShadow
        color="#ffe1ae"
        intensity={2.7}
        position={[-6, 12, 7]}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-camera-near={1}
        shadow-camera-far={35}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
      />
      <pointLight position={[0.7, 0.2, 4.6]} color="#8acbdc" intensity={1.5} distance={7} />
      <pointLight position={[-1.4, -0.05, -1.8]} color="#77baca" intensity={0.9} distance={6} />
      <Concrete texture={texture} />
      <StreetCap texture={texture} />
      <UrbanDiorama />
      <FixedGrate />
      <ReportMarker />
      <ContactShadows position={[0, -2.91, 0]} opacity={0.42} scale={26} blur={2.2} far={4} resolution={192} color="#071d26" frames={1} />
    </>
  );
}

export { StaticCity } from "./static-city";
