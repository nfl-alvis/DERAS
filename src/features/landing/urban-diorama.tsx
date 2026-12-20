"use client";

import { useEffect, useMemo, useRef } from "react";
import { MeshReflectorMaterial, RoundedBox } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

type Point = [number, number, number];
const STREET = 3.76;
const palette = {
  clay: "#c4b7a1",
  ceramic: "#afc6bd",
  sand: "#d8c8a8",
  rose: "#c49b86",
  roof: "#52676f",
  roofWarm: "#8e7468",
  leaf: "#416c59",
  leafLight: "#668f68",
  steel: "#203b43",
  glass: "#78b6c7",
  water: "#137f9d",
};

function randomGenerator(seed = 71) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function useSurfaceTexture() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    const random = randomGenerator(92);
    const pixels = ctx.createImageData(256, 256);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const shade = Math.round(147 + random() * 96);
      pixels.data[i] = shade;
      pixels.data[i + 1] = shade;
      pixels.data[i + 2] = shade;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, 2);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
}

function Windows({ width = 1.25, floors = 2 }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = floors * 4;
  useEffect(() => {
    const dummy = new THREE.Object3D();
    let index = 0;
    for (let floor = 0; floor < floors; floor++) {
      for (const x of [-0.28, 0.28]) {
        for (const side of [0, 1]) {
          dummy.position.set(x * width, 0.49 + floor * 0.63, side ? -0.577 : 0.577);
          dummy.rotation.set(0, side ? Math.PI : 0, 0);
          dummy.updateMatrix();
          ref.current!.setMatrixAt(index++, dummy.matrix);
        }
      }
    }
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  }, [floors, width]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <boxGeometry args={[0.27, 0.38, 0.025]} />
      <meshStandardMaterial color="#476b7d" roughness={0.2} metalness={0.48} />
    </instancedMesh>
  );
}

function Building({ position, height, color, roof = palette.roof }: {
  position: Point; height: number; color: string; roof?: string;
}) {
  const floors = Math.max(2, Math.round(height / 0.8));
  return (
    <group position={position}>
      <RoundedBox args={[1.28, height, 1.15]} radius={0.055} smoothness={2} position={[0, height / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.77} />
      </RoundedBox>
      <mesh position={[0, height + 0.065, 0]} castShadow>
        <boxGeometry args={[1.38, 0.13, 1.25]} />
        <meshStandardMaterial color={roof} roughness={0.75} />
      </mesh>
      <group scale={[1 / 0.73, 1, 1]}>
        <Windows floors={floors} />
      </group>
      <mesh position={[0.33, height + 0.19, -0.19]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, 0.25, 12]} />
        <meshStandardMaterial color="#9aaca7" roughness={0.59} metalness={0.23} />
      </mesh>
      <mesh position={[-0.24, height + 0.18, 0.18]} castShadow>
        <boxGeometry args={[0.29, 0.2, 0.29]} />
        <meshStandardMaterial color="#83928e" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.27, 0.582]}>
        <boxGeometry args={[0.29, 0.54, 0.035]} />
        <meshStandardMaterial color="#3b5359" roughness={0.58} />
      </mesh>
      <mesh position={[0, 0.84, 0.638]} castShadow>
        <boxGeometry args={[0.92, 0.065, 0.2]} />
        <meshStandardMaterial color="#ece2c9" roughness={0.72} />
      </mesh>
    </group>
  );
}

function Tree({ x, z, size = 1, texture }: { x: number; z: number; size?: number; texture: THREE.Texture }) {
  return (
    <group position={[x, STREET, z]} scale={size}>
      <mesh position={[0, 0.37, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.065, 0.74, 8]} />
        <meshStandardMaterial color="#705c47" roughness={1} bumpMap={texture} bumpScale={0.045} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow>
        <sphereGeometry args={[0.43, 9, 7]} />
        <meshStandardMaterial color={palette.leaf} roughness={0.95} flatShading />
      </mesh>
      <mesh position={[0.2, 1.08, -0.06]} castShadow>
        <sphereGeometry args={[0.26, 7, 6]} />
        <meshStandardMaterial color={palette.leafLight} roughness={0.94} flatShading />
      </mesh>
    </group>
  );
}

function CityPlots() {
  const texture = useSurfaceTexture();
  const lampPositions: [number, number][] = [[-3.01, 3.35], [3.01, 3.35], [-3.01, -0.2], [3.01, -0.2], [-3.01, -3.1], [3.01, -3.1]];
  return (
    <group>
      <Building position={[-4.22, STREET, -4.3]} height={2.7} color={palette.clay} />
      <Building position={[-4.25, STREET, -1.5]} height={1.65} color={palette.ceramic} />
      <Building position={[-4.1, STREET, 1.2]} height={2.12} color={palette.rose} roof={palette.roofWarm} />
      <Building position={[4.2, STREET, -4.5]} height={2.2} color={palette.sand} roof={palette.roofWarm} />
      <Building position={[4.2, STREET, -1.8]} height={3.08} color="#b1bec6" />
      <Building position={[4.2, STREET, 1.1]} height={1.65} color={palette.ceramic} />
      {[[-4.95, -5.35, 0.75], [-4.92, -2.65, 0.67], [-4.95, 0.05, 0.79], [4.97, -3.2, 0.75], [4.9, -0.35, 0.68], [4.98, 2.2, 0.82], [-3.08, -5.5, 0.55], [3.05, -5.5, 0.63]].map(([x, z, size]) => <Tree key={`${x}-${z}`} x={x} z={z} size={size} texture={texture} />)}
      {lampPositions.map(([x, z]) => <StreetLight key={`${x}-${z}`} position={[x, STREET, z]} />)}
      <Car position={[1.3, STREET + 0.01, 4.1]} />
      <mesh position={[0, 3.73, -0.3]} receiveShadow>
        <boxGeometry args={[0.07, 0.028, 8.9]} />
        <meshStandardMaterial color="#d1c6ab" roughness={0.85} />
      </mesh>
      {Array.from({ length: 7 }, (_, i) => <mesh key={i} position={[-3.2 + i * 1.05, STREET + 0.005, 1.9]} receiveShadow>
        <boxGeometry args={[0.5, 0.021, 0.1]} />
        <meshStandardMaterial color="#dbd1b2" roughness={0.68} />
      </mesh>)}
    </group>
  );
}

function StreetLight({ position }: { position: Point }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.018, 0.029, 0.9, 8]} />
        <meshStandardMaterial color={palette.steel} roughness={0.51} metalness={0.65} />
      </mesh>
      <mesh position={[0.07, 0.89, 0]} rotation={[0, 0, -0.48]} castShadow>
        <boxGeometry args={[0.21, 0.027, 0.038]} />
        <meshStandardMaterial color={palette.steel} roughness={0.52} />
      </mesh>
      <mesh position={[0.165, 0.83, 0]} rotation={[0, 0, -0.08]}>
        <boxGeometry args={[0.1, 0.026, 0.075]} />
        <meshStandardMaterial color="#e7d9b2" emissive="#eebf70" emissiveIntensity={0.45} />
      </mesh>
    </group>
  );
}

function Car({ position }: { position: Point }) {
  return (
    <group position={position}>
      <RoundedBox args={[0.68, 0.23, 1.17]} position={[0, 0.24, 0]} radius={0.08} smoothness={3} castShadow>
        <meshStandardMaterial color="#b87857" metalness={0.28} roughness={0.35} />
      </RoundedBox>
      <RoundedBox args={[0.52, 0.23, 0.61]} position={[0, 0.46, -0.06]} radius={0.06} smoothness={2} castShadow>
        <meshStandardMaterial color="#7caeb6" roughness={0.18} metalness={0.42} />
      </RoundedBox>
      {[-0.33, 0.33].flatMap((x) => [-0.36, 0.36].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.17, z]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.145, 0.145, 0.09, 12]} />
        <meshStandardMaterial color="#283c41" roughness={0.82} />
      </mesh>))}
      {[-0.22, 0.22].map((x) => <mesh key={x} position={[x, 0.28, 0.59]}>
        <boxGeometry args={[0.11, 0.07, 0.014]} />
        <meshStandardMaterial color="#e7dab5" emissive="#e8d3a0" emissiveIntensity={0.16} />
      </mesh>)}
    </group>
  );
}

function Ground() {
  const texture = useSurfaceTexture();
  return (
    <group>
      <mesh position={[0, -2.2, 0]} receiveShadow castShadow>
        <boxGeometry args={[11.8, 1.25, 12.4]} />
        <meshStandardMaterial color="#475850" roughness={0.95} bumpMap={texture} bumpScale={0.08} />
      </mesh>
      {["#a29577", "#766f59"].map((tone, i) => <mesh key={tone} position={[0, -1.34 - i * 0.4, 6.22]} receiveShadow>
        <boxGeometry args={[11.83, 0.4, 0.085]} />
        <meshStandardMaterial color={tone} roughness={0.97} bumpMap={texture} bumpScale={0.075} />
      </mesh>)}
      {[-5.1, 5.1].map((x) => <mesh key={x} position={[x, 0.94, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.4, 5.3, 12.25]} />
        <meshStandardMaterial color="#7e8068" roughness={0.98} bumpMap={texture} bumpScale={0.09} />
      </mesh>)}
      <mesh position={[0, 3.76, -0.12]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[9.35, 0.18]} />
        <meshStandardMaterial color="#cfc8b4" roughness={0.74} />
      </mesh>
      <mesh position={[0, 3.755, 2.2]} receiveShadow>
        <boxGeometry args={[9.2, 0.07, 3.9]} />
        <meshStandardMaterial color="#58686a" roughness={0.74} />
      </mesh>
      {[-3.02, 3.02].map((x) => <mesh key={x} position={[x, 3.78, -0.3]} receiveShadow>
        <boxGeometry args={[0.17, 0.075, 8.2]} />
        <meshStandardMaterial color="#d5c6a8" roughness={0.79} />
      </mesh>)}
    </group>
  );
}

function useRippleTexture() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#8080ff";
    ctx.fillRect(0, 0, 256, 256);
    const random = randomGenerator(52);
    for (let i = 0; i < 110; i++) {
      const x = random() * 256;
      const y = random() * 256;
      ctx.beginPath();
      ctx.ellipse(x, y, 4 + random() * 23, 0.6 + random() * 2, random() * Math.PI, 0, Math.PI * 2);
      const rgb = Math.round(118 + random() * 25);
      ctx.strokeStyle = `rgb(${rgb},${rgb},255)`;
      ctx.lineWidth = 1 + random();
      ctx.stroke();
    }
    const result = new THREE.CanvasTexture(canvas);
    result.wrapS = result.wrapT = THREE.RepeatWrapping;
    result.repeat.set(3, 7);
    return result;
  }, []);
  const offset = useRef(texture.offset);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ clock }) => {
    offset.current.y = clock.elapsedTime * 0.038;
    offset.current.x = Math.sin(clock.elapsedTime * 0.16) * 0.035;
  });
  return texture;
}

export function ReflectiveChannel() {
  const normal = useRippleTexture();
  return (
    <mesh position={[0, -1.55, -0.85]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[5.65, 15.6]} />
      <MeshReflectorMaterial
        color={palette.water}
        mirror={0.45}
        mixStrength={0.9}
        mixBlur={0.72}
        blur={[64, 32]}
        resolution={192}
        roughness={0.21}
        metalness={0.25}
        normalMap={normal}
        distortionMap={normal}
        distortion={0.28}
        depthScale={0.45}
        minDepthThreshold={0.2}
        maxDepthThreshold={1.3}
      />
    </mesh>
  );
}

function useLeafGeometry() {
  return useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.08, 0.01, 0.24, 0.2, 0.12, 0.32);
    shape.bezierCurveTo(0, 0.43, -0.14, 0.3, -0.1, 0.17);
    shape.bezierCurveTo(-0.06, 0.08, -0.02, 0.03, 0, 0);
    return new THREE.ShapeGeometry(shape, 4);
  }, []);
}

function FloatingDebris() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const helper = useMemo(() => new THREE.Object3D(), []);
  const geometry = useLeafGeometry();
  const pieces = useMemo(() => Array.from({ length: 22 }, (_, i) => ({
    x: Math.sin(i * 12.3) * 2.2,
    z: -5.8 + (i * 1.53) % 11,
    size: 0.7 + (i % 4) * 0.22,
    angle: i * 0.76,
  })), []);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const time = clock.elapsedTime;
    pieces.forEach((piece, i) => {
      const z = ((piece.z + time * (0.21 + (i % 3) * 0.07) + 5.8) % 11) - 5.8;
      helper.position.set(piece.x + Math.sin(time * 0.27 + i) * 0.11, -1.47 + Math.sin(time + i) * 0.012, z);
      helper.rotation.set(-Math.PI / 2 + Math.sin(time * 0.3 + i) * 0.06, 0, piece.angle + z * 0.21);
      helper.scale.setScalar(piece.size);
      helper.updateMatrix();
      mesh.current!.setMatrixAt(i, helper.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      <instancedMesh ref={mesh} args={[geometry, undefined, pieces.length]} castShadow>
        <meshStandardMaterial color="#9ba47a" roughness={0.76} side={THREE.DoubleSide} />
      </instancedMesh>
      {[[-1.9, 3.6], [-1.73, 3.86], [1.83, 3.54]].map(([x, z], i) => <mesh key={i} position={[x, -1.4, z]} rotation={[0.1, 0, Math.PI / 2 + i * 0.28]} castShadow>
        <cylinderGeometry args={[0.105, 0.09, 0.36, 10]} />
        <meshStandardMaterial color={i === 1 ? "#a49b78" : "#92b3b3"} roughness={0.47} />
      </mesh>)}
    </group>
  );
}

function Sediment() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const stones = useMemo(() => {
    const random = randomGenerator(332);
    return Array.from({ length: 45 }, () => ({
      x: (random() < 0.5 ? -1 : 1) * (2.58 + random() * 0.38),
      y: -1.17 + random() * 0.15,
      z: -4.8 + random() * 10,
      size: 0.07 + random() * 0.11,
      rotation: random() * Math.PI,
    }));
  }, []);
  useEffect(() => {
    const object = new THREE.Object3D();
    const color = new THREE.Color();
    stones.forEach((stone, i) => {
      object.position.set(stone.x, stone.y, stone.z);
      object.rotation.set(stone.rotation * 0.22, stone.rotation, 0);
      object.scale.set(stone.size * 1.6, stone.size * 0.75, stone.size);
      object.updateMatrix();
      mesh.current!.setMatrixAt(i, object.matrix);
      color.set(i % 3 === 0 ? "#a9a491" : i % 3 === 1 ? "#7f8b74" : "#a2b0a2");
      mesh.current!.setColorAt(i, color);
    });
    if (!mesh.current) return;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [stones]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, stones.length]} castShadow>
      <dodecahedronGeometry args={[1, 0]} />
      <meshStandardMaterial roughness={0.86} />
    </instancedMesh>
  );
}

export function UrbanDiorama() {
  return (
    <group>
      <Ground />
      <CityPlots />
      <ReflectiveChannel />
      <FloatingDebris />
      <Sediment />
    </group>
  );
}
