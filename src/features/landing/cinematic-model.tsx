"use client";

import { useEffect, useMemo, useRef } from "react";
import { ContactShadows } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import * as THREE from "three";

type CinematicModelProps = {
  progress: MotionValue<number>;
  reducedMotion: boolean;
};

const CLAY_BUILDINGS = ["#e9c6a4", "#dfe6e9", "#c6d6c4", "#ecd9b0", "#d6c9da", "#e1b9ac"];
const CLAY_ROOFS = ["#718290", "#876e58", "#56736a", "#b08363", "#736879"];
const CAMERA_VIEWS = [
  { position: new THREE.Vector3(10.5, 9.5, 11.5), target: new THREE.Vector3(0, -0.1, 0) },
  { position: new THREE.Vector3(-1.6, 2.8, 5.8), target: new THREE.Vector3(0.1, 0.1, 1.7) },
  { position: new THREE.Vector3(-6.2, 8.8, 7.4), target: new THREE.Vector3(0, -0.2, 0.2) },
  { position: new THREE.Vector3(9.3, 7, -9.2), target: new THREE.Vector3(0.2, 0, 0.4) },
];

function ClayHouse({ x, z, index }: { x: number; z: number; index: number }) {
  const height = 0.65 + ((index * 7) % 10) * 0.12;
  return (
    <group position={[x, 0, z]}>
      <mesh castShadow receiveShadow position={[0, height / 2, 0]}>
        <boxGeometry args={[1.15, height, 1.16]} />
        <meshStandardMaterial color={CLAY_BUILDINGS[index % CLAY_BUILDINGS.length]} roughness={0.88} />
      </mesh>
      <mesh castShadow position={[0, height + 0.1, 0]}>
        <boxGeometry args={[1.3, 0.2, 1.34]} />
        <meshStandardMaterial color={CLAY_ROOFS[index % CLAY_ROOFS.length]} roughness={0.82} />
      </mesh>
      <mesh position={[0, Math.min(0.25, height * 0.4), 0.59]}>
        <planeGeometry args={[0.24, 0.32]} />
        <meshStandardMaterial color="#52666b" roughness={0.75} />
      </mesh>
      {index % 3 === 0 && (
        <mesh position={[0.32, height + 0.26, 0]} castShadow>
          <boxGeometry args={[0.24, 0.32, 0.24]} />
          <meshStandardMaterial color="#d4c4aa" roughness={0.92} />
        </mesh>
      )}
    </group>
  );
}

function Trees() {
  const locations = useMemo(() => [
    [-5.8, -1.7], [-3.7, 4.8], [-1.2, -4.9], [0.8, 4.9], [4.7, 1.8], [5.7, -2.4], [3.7, 5.5],
  ] as const, []);
  return (
    <group>
      {locations.map(([x, z], index) => (
        <group key={`${x}-${z}`} position={[x, 0, z]}>
          <mesh castShadow position={[0, 0.35, 0]}>
            <cylinderGeometry args={[0.065, 0.085, 0.7, 8]} />
            <meshStandardMaterial color="#8a755c" roughness={1} />
          </mesh>
          <mesh castShadow position={[0, 0.92 + (index % 2) * 0.09, 0]} scale={[0.8, 1.05, 0.8]}>
            <icosahedronGeometry args={[0.49 + (index % 3) * 0.04, 1]} />
            <meshStandardMaterial color={index % 2 ? "#83a78c" : "#6f987f"} roughness={0.98} flatShading />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Drainage({ reducedMotion }: { reducedMotion: boolean }) {
  const shader = useRef<THREE.ShaderMaterial>(null);
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color("#52bad6") },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(p.y * 1.6 + uTime * 1.1) * 0.036 + cos(p.x * 2.4 + uTime * 0.7) * 0.026;
        p.z += wave;
        vWave = wave;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        float stream = sin((vUv.y + vWave * 0.6) * 125.0) * 0.075;
        vec3 color = uColor + vec3(stream * 0.24 + vWave * 0.7);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  }), []);

  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    if (!reducedMotion && shader.current) shader.current.uniforms.uTime.value = clock.elapsedTime;
  });

  return (
    <group>
      <mesh position={[2.55, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.95, 16, 24, 128]} />
        <primitive object={material} ref={shader} attach="material" />
      </mesh>
      <mesh position={[2.5, 0.19, 1.6]} castShadow receiveShadow>
        <boxGeometry args={[3.25, 0.22, 0.95]} />
        <meshStandardMaterial color="#c3ae92" roughness={0.84} />
      </mesh>
      <mesh position={[1.55, 0.065, -1.4]}>
        <boxGeometry args={[0.88, 0.025, 0.58]} />
        <meshStandardMaterial color="#344e5b" roughness={0.5} />
      </mesh>
      {Array.from({ length: 5 }, (_, index) => (
        <mesh key={index} position={[1.55, 0.087, -1.6 + index * 0.1]}>
          <boxGeometry args={[0.72, 0.015, 0.025]} />
          <meshStandardMaterial color="#99b3ba" metalness={0.35} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Streets() {
  const paths = [-4.45, -1.6, 1.25, 4.1];
  return (
    <group>
      {paths.map((z) => (
        <mesh key={z} position={[0, 0.004, z]} receiveShadow>
          <boxGeometry args={[15, 0.025, 0.58]} />
          <meshStandardMaterial color="#b6bfba" roughness={1} />
        </mesh>
      ))}
      {[-3.7, 0.2, 5.2].map((x) => (
        <mesh key={x} position={[x, 0.004, 0]} receiveShadow>
          <boxGeometry args={[0.52, 0.025, 15]} />
          <meshStandardMaterial color="#bac3be" roughness={1} />
        </mesh>
      ))}
      {paths.map((z) => Array.from({ length: 11 }, (_, index) => (
        <mesh key={`${z}-${index}`} position={[-6 + index * 1.15, 0.021, z]}>
          <boxGeometry args={[0.46, 0.008, 0.035]} />
          <meshStandardMaterial color="#ece9d9" roughness={1} />
        </mesh>
      )))}
    </group>
  );
}

function ReportBeacon({ reducedMotion }: { reducedMotion: boolean }) {
  const marker = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (reducedMotion || !marker.current || !ring.current) return;
    marker.current.position.y = 0.67 + Math.sin(clock.elapsedTime * 1.7) * 0.065;
    const scale = 1 + (Math.sin(clock.elapsedTime * 2) + 1) * 0.12;
    ring.current.scale.setScalar(scale);
  });
  return (
    <group position={[1.5, 0.67, -1.4]} ref={marker}>
      <mesh castShadow>
        <sphereGeometry args={[0.23, 24, 24]} />
        <meshStandardMaterial color="#f2a540" roughness={0.32} />
      </mesh>
      <mesh position={[0, -0.2, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.12, 0.3, 24]} />
        <meshStandardMaterial color="#f2a540" roughness={0.32} />
      </mesh>
      <mesh ref={ring} position={[0, -0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.027, 8, 48]} />
        <meshBasicMaterial color="#e7983f" transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

function Rain({ reducedMotion }: { reducedMotion: boolean }) {
  const geometry = useRef<THREE.BufferGeometry>(null);
  const points = useMemo(() => {
    const positions = new Float32Array(320 * 3);
    let seed = 91;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let index = 0; index < 320; index++) {
      positions[index * 3] = random() * 18 - 9;
      positions[index * 3 + 1] = random() * 9 + 1;
      positions[index * 3 + 2] = random() * 18 - 9;
    }
    return positions;
  }, []);

  useFrame((_, delta) => {
    if (reducedMotion || !geometry.current) return;
    const values = geometry.current.attributes.position.array as Float32Array;
    for (let index = 1; index < values.length; index += 3) {
      values[index] -= delta * 1.7;
      if (values[index] < 0.3) values[index] = 9;
    }
    geometry.current.attributes.position.needsUpdate = true;
  });

  return (
    <points>
      <bufferGeometry ref={geometry}>
        <bufferAttribute attach="attributes-position" args={[points, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#4a8aa8" size={0.045} transparent opacity={0.34} sizeAttenuation />
    </points>
  );
}

function CameraFlight({ progress, reducedMotion }: CinematicModelProps) {
  const currentTarget = useRef(new THREE.Vector3());
  const goalPosition = useMemo(() => new THREE.Vector3(), []);
  const goalTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }, delta) => {
    const progressValue = reducedMotion ? 0 : progress.get();
    const segment = Math.min(CAMERA_VIEWS.length - 2, Math.floor(progressValue * (CAMERA_VIEWS.length - 1)));
    const local = progressValue * (CAMERA_VIEWS.length - 1) - segment;
    const eased = local * local * (3 - 2 * local);
    goalPosition.lerpVectors(CAMERA_VIEWS[segment].position, CAMERA_VIEWS[segment + 1].position, eased);
    goalTarget.lerpVectors(CAMERA_VIEWS[segment].target, CAMERA_VIEWS[segment + 1].target, eased);
    const damping = reducedMotion ? 1 : Math.min(1, delta * 3);
    camera.position.lerp(goalPosition, damping);
    currentTarget.current.lerp(goalTarget, damping);
    camera.lookAt(currentTarget.current);
  });
  return null;
}

export function CinematicModel({ progress, reducedMotion }: CinematicModelProps) {
  const houses = useMemo(() => {
    const positions: Array<{ x: number; z: number }> = [];
    [-5.4, -2.4, -0.45, 5.2].forEach((x) => {
      [-5.5, -2.9, -0.1, 2.6, 5.2].forEach((z) => positions.push({ x, z }));
    });
    return positions;
  }, []);

  return (
    <>
      <CameraFlight progress={progress} reducedMotion={reducedMotion} />
      <color attach="background" args={["#e9f1f0"]} />
      <fog attach="fog" args={["#e9f1f0", 16, 38]} />
      <ambientLight intensity={1.3} />
      <hemisphereLight args={["#e9f7fa", "#b5ba94", 1.7]} />
      <directionalLight
        castShadow
        color="#fff2dc"
        position={[-4, 9, 6]}
        intensity={2.8}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-camera-far={35}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
      />
      <group position={[0, -0.15, 0]}>
        <mesh receiveShadow position={[0, -0.13, 0]}>
          <boxGeometry args={[15, 0.3, 15]} />
          <meshStandardMaterial color="#c4d6c5" roughness={1} />
        </mesh>
        <Streets />
        <Drainage reducedMotion={reducedMotion} />
        {houses.map((position, index) => <ClayHouse key={index} {...position} index={index} />)}
        <Trees />
        <ReportBeacon reducedMotion={reducedMotion} />
      </group>
      <Rain reducedMotion={reducedMotion} />
      <ContactShadows position={[0, -0.315, 0]} opacity={0.32} scale={25} blur={2.2} far={6} resolution={256} color="#34545a" frames={1} />
    </>
  );
}

export function StaticCity() {
  return (
    <svg className="landing-static-city" viewBox="0 0 800 800" role="img" aria-labelledby="static-city-title static-city-description">
      <title id="static-city-title">Miniatur kota dan saluran air DERAS</title>
      <desc id="static-city-description">Ilustrasi isometrik bangunan, pepohonan, jalan, jembatan, dan sebuah saluran biru yang mengalir melalui Kota Malang.</desc>
      <rect width="800" height="800" fill="#e9f1f0" />
      <path d="M90 425 393 235 710 420 407 660Z" fill="#c4d6c5" />
      <path d="m452 290 82 47-205 239-87-45Z" fill="#5fbcd5" />
      <path d="m370 365 120 67-19 20-119-68Z" fill="#c3ae92" />
      <g fill="#bac3be">
        <path d="m164 358 288 157 12-15-288-157Z" />
        <path d="m223 464 288-169 13 11-289 169Z" />
        <path d="m335 611 289-170 13 10-290 169Z" />
      </g>
      <g stroke="#728290" strokeWidth="12" strokeLinejoin="round">
        <path d="m221 335 45-25 46 26v74l-46 27-45-26Z" fill="#e9c6a4" />
        <path d="m265 310 52-26v73l-51 28Z" fill="#d6c9da" />
        <path d="m471 346 43-23 43 24v65l-43 24-43-24Z" fill="#ecd9b0" />
        <path d="m552 472 45-25 44 26v72l-44 27-45-26Z" fill="#dfe6e9" />
        <path d="m389 490 42-24 44 25v70l-44 25-42-25Z" fill="#c6d6c4" />
      </g>
      <g fill="#6f987f">
        <circle cx="190" cy="430" r="26" /><circle cx="346" cy="327" r="24" /><circle cx="511" cy="527" r="28" /><circle cx="643" cy="405" r="25" />
      </g>
      <path d="m230 463 193 109" stroke="#ece9d9" strokeWidth="3" strokeDasharray="16 12" />
      <circle cx="427" cy="394" r="21" fill="#f2a540" /><circle cx="427" cy="394" r="34" fill="none" stroke="#f2a540" strokeWidth="3" opacity=".55" />
    </svg>
  );
}
