"use client";

import { useEffect, useMemo, useRef } from "react";
import { ContactShadows, Environment } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { CinematicCamera, type SceneProps } from "./scene-camera";
import { UrbanDiorama } from "./urban-diorama";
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
      depth: 11,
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
      <mesh castShadow receiveShadow position={[0, 0, -5]} geometry={profile} material={materials.wall} />
      {[-4.0, -1.8, 1.3, 4.96].map((z, i) => (
        <mesh key={z} position={[0, 0, z]} rotation={[0, 0, 0.24]} material={materials.rim} castShadow>
          <torusGeometry args={[3.37, i === 3 ? 0.125 : 0.077, 10, 72, Math.PI - 0.48]} />
        </mesh>
      ))}
      <mesh castShadow receiveShadow position={[0, -1.87, 0]} material={materials.dark}>
        <boxGeometry args={[8.7, 0.5, 15.2]} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 3.64, 0.3]} material={materials.dark}>
        <boxGeometry args={[8.7, 0.4, 11.0]} />
      </mesh>
      {[-3.1, 3.1].map((x) => (
        <group key={x}>
          <mesh castShadow receiveShadow position={[x, -0.42, 0.1]} rotation={[0, x < 0 ? 0.018 : -0.018, 0]}>
            <boxGeometry args={[0.14, 2.15, 11.0]} />
            <primitive attach="material" object={materials.wet} />
          </mesh>
          {Array.from({ length: 14 }, (_, i) => (
            <mesh key={i} position={[x + (x < 0 ? 0.082 : -0.082), -0.55 - (i % 3) * 0.14, -4.5 + i * 0.7]} material={materials.wet}>
              <boxGeometry args={[0.024, 0.12 + (i % 2) * 0.15, 0.28 + (i % 3) * 0.17]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Grate({ progress, reducedMotion }: SceneProps) {
  const steel = useMemo(() => new THREE.MeshStandardMaterial({ color: MATERIAL.steel, metalness: 0.8, roughness: 0.33 }), []);
  const hinge = useRef<THREE.Group>(null);
  useEffect(() => () => steel.dispose(), [steel]);
  useFrame((_, delta) => {
    if (!hinge.current) return;
    const raw = progress.get();
    const value = reducedMotion || !Number.isFinite(raw) ? 0 : THREE.MathUtils.clamp(raw, 0, 1);
    const opening = THREE.MathUtils.smoothstep(value, 0.23, 0.34);
    hinge.current.rotation.y = THREE.MathUtils.damp(hinge.current.rotation.y, opening * Math.PI * 0.85, reducedMotion ? 20 : 7, Math.min(delta, 0.08));
  });
  return (
    <group ref={hinge} position={[-2.55, 0, 5.12]} name="inspection-grate">
      <group position={[2.4, 0, 0]}>
        {[-1.8, -0.6, 0.6, 1.8].map((x) => (
          <mesh key={x} position={[x, -0.22, 0]} material={steel} castShadow={false}>
            <boxGeometry args={[0.055, 3.8, 0.09]} />
          </mesh>
        ))}
        {[-1.9, 2.2].map((y) => (
          <mesh key={y} position={[0.15, y, 0.03]} material={steel} castShadow={false}>
            <boxGeometry args={[4.85, 0.07, 0.1]} />
          </mesh>
        ))}
        <mesh position={[0, -2.12, -0.14]} material={steel} castShadow={false}>
          <boxGeometry args={[4.9, 0.22, 0.2]} />
        </mesh>
        {[-1.88, 1.88].map((x) => [1.91, -1.76].map((y) => (
          <mesh key={`${x}-${y}`} position={[x, y, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={steel} castShadow={false}>
            <cylinderGeometry args={[0.075, 0.075, 0.055, 16]} />
          </mesh>
        )))}
      </group>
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
      <Environment files="/hdri/spruit_sunrise_1k.hdr" background={false} resolution={256} frames={1} />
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
      <Grate progress={progress} reducedMotion={reducedMotion} />
      <ReportMarker />
      <ContactShadows position={[0, -2.91, 0]} opacity={0.42} scale={26} blur={2.2} far={4} resolution={192} color="#071d26" frames={1} />
    </>
  );
}

export function StaticCity({ titleId = "static-city" }: { titleId?: string }) {
  return (
    <svg className="landing-static-city" viewBox="0 0 900 700" role="img" aria-labelledby={`${titleId}-title ${titleId}-description`}>
      <title id={`${titleId}-title`}>Diorama kota dan saluran drainase</title>
      <desc id={`${titleId}-description`}>Ilustrasi isometrik lingkungan kota dengan saluran air, jembatan, dan titik laporan dari warga.</desc>
      <defs>
        <linearGradient id="sky-static" x2="1" y2="1"><stop stopColor="#102b37" /><stop offset="1" stopColor="#0a1d27" /></linearGradient>
        <linearGradient id="water-static" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#62d4e6" /><stop offset="1" stopColor="#137f9d" /></linearGradient>
      </defs>
      <rect width="900" height="700" fill="url(#sky-static)" />
      <path d="M132 463 438 205 792 463 470 662Z" fill="#84917b" />
      <path d="M168 463 446 224 758 463 466 640Z" fill="#c5c8ad" />
      <path d="m174 495 292 159 285-154-41-35-244 139-250-145Z" fill="#9b9c80" />
      <path d="M353 376 458 305 527 436 419 520Z" fill="url(#water-static)" />
      <path d="m380 407 107-79 21 52-111 78Z" fill="#8de6e5" opacity=".5" />
      <g stroke="#29464b" strokeWidth="10">
        <path d="m393 365 23 118m18-127 23 118m18-127 23 118m18-127 23 118" />
        <path d="m389 390 106 59m-102-23 106 59" />
      </g>
      <g>
        <path d="M459 318 522 269 595 318 532 367Z" fill="#efb391" />
        <path d="M465 307v77l70 39v-83Z" fill="#c4977e" />
        <path d="M535 335v87l57-33v-76Z" fill="#b77d70" />
        <g fill="#537685"><path d="M478 333v14l14 8v-14Zm27 16v14l14 8v-14Zm42-11v14l12-7v-14Zm0 26v14l12-7v-14Z" /></g>
      </g>
      <g>
        <path d="M610 319 659 280 708 320 659 359Z" fill="#8c9daa" />
        <path d="M612 319v81l48 31v-82Z" fill="#b9c8c6" />
        <path d="M659 358v61l44-27v-72Z" fill="#88a5a9" />
        <g fill="#507787"><path d="M626 329v14l11 7v-14Zm0 24v14l11 7v-14Zm48-13v14l11-6v-14Zm0 24v14l11-6v-14Z" /></g>
      </g>
      <g fill="#416c59">
        <path d="m278 297-20 31h14l-27 37h19v23h17v-23h21l-25-36h13Z" />
        <path d="m699 417-20 31h14l-27 37h19v23h17v-23h21l-25-36h13Z" />
        <path d="m328 264-14 23h10l-19 28h14v17h12v-17h16l-18-27h10Z" />
      </g>
      <path d="M471 460 493 452l26 14-22 11Z" fill="#6c8d8e" />
      <path d="m490 447 15-3 11 17-13 6Z" fill="#b87857" />
      <path d="m503 459 6-6m-14 17 6-6" stroke="#e6d5af" strokeWidth="3" />
      <circle cx="436" cy="435" r="14" fill="#e9ba6b" />
      <circle cx="436" cy="435" r="26" fill="none" stroke="#e9ba6b" strokeWidth="3" opacity=".65" />
    </svg>
  );
}
