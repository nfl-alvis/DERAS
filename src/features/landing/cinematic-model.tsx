"use client";

import { useEffect, useMemo, useRef } from "react";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import * as THREE from "three";

type SceneProps = {
  progress: MotionValue<number>;
  reducedMotion: boolean;
  onFirstFrame?: () => void;
};

const MATERIAL = {
  night: "#102a32",
  concrete: "#a09e92",
  concreteDark: "#586061",
  wetRoad: "#303d3d",
  water: "#15768a",
  steel: "#3d4a4c",
  mud: "#6f7863",
  leaf: "#768763",
  ember: "#edaf55",
};

const CAMERA_VIEWS = [
  { position: new THREE.Vector3(5.6, 4.3, 13.8), target: new THREE.Vector3(-0.4, -0.85, 3.2) },
  { position: new THREE.Vector3(3.1, 0.6, 9.4), target: new THREE.Vector3(-0.05, -0.65, 0.5) },
  { position: new THREE.Vector3(1.1, -0.1, 3.8), target: new THREE.Vector3(0, -0.55, -4.5) },
  { position: new THREE.Vector3(6.8, 4.8, 11), target: new THREE.Vector3(0, -0.6, 1.6) },
];

function useConcreteTexture() {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d")!;
    const image = context.createImageData(256, 256);
    let seed = 17;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let index = 0; index < image.data.length; index += 4) {
      const shade = Math.round(153 + random() * 81);
      image.data[index] = shade;
      image.data[index + 1] = shade;
      image.data[index + 2] = shade;
      image.data[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    context.globalAlpha = 0.17;
    context.strokeStyle = "#52615d";
    context.lineWidth = 1.2;
    for (let i = 0; i < 22; i++) {
      const x = random() * 256;
      const y = random() * 256;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + random() * 17 - 8, y + random() * 23 - 11);
      context.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(5, 3);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
}

function Concrete({ texture }: { texture: THREE.Texture }) {
  const materials = useMemo(() => ({
    wall: new THREE.MeshStandardMaterial({ color: MATERIAL.concrete, map: texture, roughness: 0.82, bumpMap: texture, bumpScale: 0.035, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: "#aaa99a", roughness: 0.76, bumpMap: texture, bumpScale: 0.04 }),
    dark: new THREE.MeshStandardMaterial({ color: MATERIAL.concreteDark, roughness: 0.92, bumpMap: texture, bumpScale: 0.065 }),
  }), [texture]);
  useEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials]);
  const profile = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(3.45, 0);
    shape.absarc(0, 0, 3.45, 0.24, Math.PI, false);
    shape.lineTo(-3.2, -0.04);
    shape.absarc(0, 0, 3.2, Math.PI, 0.24, true);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, { depth: 10, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.025, bevelThickness: 0.025, curveSegments: 48 });
  }, []);
  useEffect(() => () => profile.dispose(), [profile]);
  return (
    <group>
      <mesh castShadow receiveShadow position={[0, 0, -5]} geometry={profile} material={materials.wall} />
      {[-4.94, -2.4, 0.4, 3.2, 4.96].map((z, index) => (
        <mesh key={z} position={[0, 0, z]} rotation={[0, 0, 0.24]} material={materials.rim} castShadow>
          <torusGeometry args={[3.37, index === 4 ? 0.12 : 0.065, 8, 64, Math.PI - 0.48]} />
        </mesh>
      ))}
      <mesh castShadow receiveShadow position={[0, -1.87, 0]} material={materials.dark}>
        <boxGeometry args={[8.5, 0.5, 10.25]} />
      </mesh>
      <mesh castShadow receiveShadow position={[0, 3.65, -0.1]} material={materials.dark}>
        <boxGeometry args={[8.5, 0.42, 10.35]} />
      </mesh>
      {[-3.95, 3.95].map((x) => (
        <group key={x} position={[x, 0.7, -0.1]}>
          <mesh castShadow receiveShadow material={materials.dark}>
            <boxGeometry args={[0.8, 5.65, 10.35]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function RoadAndSoil({ texture }: { texture: THREE.Texture }) {
  return (
    <group>
      <mesh receiveShadow position={[0, 3.735, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[9.1, 10.6]} />
        <meshStandardMaterial color={MATERIAL.wetRoad} roughness={0.76} bumpMap={texture} bumpScale={0.028} />
      </mesh>
      {[-3.4, 3.4].map((x) => (
        <mesh key={x} castShadow position={[x, 3.76, 0]}>
          <boxGeometry args={[0.09, 0.016, 9.2]} />
          <meshStandardMaterial color="#aab2a0" roughness={0.8} />
        </mesh>
      ))}
      {[-3.95, 3.95].map((x) => (
        <group key={x} position={[x, 3.76, 0]}>
          {Array.from({ length: 11 }, (_, i) => (
            <mesh key={i} position={[0, 0, -4.65 + i * 0.88]} castShadow>
              <boxGeometry args={[0.13, 0.012, 0.42]} />
              <meshStandardMaterial color="#c1c7af" roughness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[-5.4, 0, 0.2]} receiveShadow>
        <boxGeometry args={[1.6, 0.25, 10.5]} />
        <meshStandardMaterial color={MATERIAL.mud} roughness={1} bumpMap={texture} bumpScale={0.13} />
      </mesh>
      <mesh position={[5.4, 0, 0.2]} receiveShadow>
        <boxGeometry args={[1.6, 0.25, 10.5]} />
        <meshStandardMaterial color={MATERIAL.mud} roughness={1} bumpMap={texture} bumpScale={0.13} />
      </mesh>
      <mesh position={[-2.65, 0.03, 4.85]} castShadow>
        <boxGeometry args={[1.5, 0.22, 0.4]} />
        <meshStandardMaterial color="#829174" roughness={0.96} bumpMap={texture} bumpScale={0.1} />
      </mesh>
    </group>
  );
}

function Grate() {
  const metal = useMemo(() => new THREE.MeshStandardMaterial({
    color: MATERIAL.steel,
    metalness: 0.75,
    roughness: 0.38,
  }), []);
  useEffect(() => () => metal.dispose(), [metal]);
  return (
    <group position={[-0.15, 0, 5.12]}>
      {[-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8].map((x) => (
        <mesh key={x} position={[x, -0.22, 0]} material={metal} castShadow>
          <boxGeometry args={[0.11, 3.8, 0.14]} />
        </mesh>
      ))}
      {[-1.9, 0.65, 2.2].map((y) => (
        <mesh key={y} position={[0.15, y, 0.03]} material={metal} castShadow>
          <boxGeometry args={[4.85, 0.11, 0.18]} />
        </mesh>
      ))}
      <mesh position={[0, -2.12, -0.14]} material={metal}>
        <boxGeometry args={[4.9, 0.22, 0.2]} />
      </mesh>
    </group>
  );
}

function Current({ reducedMotion }: { reducedMotion: boolean }) {
  const shader = useRef<THREE.ShaderMaterial>(null);
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWater: { value: new THREE.Color(MATERIAL.water) },
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vPoint;
      void main() {
        vec3 p = position;
        float wave = sin(p.y * 3.4 + uTime * 1.2) * 0.028 + sin(p.x * 6.0 + uTime * 0.72) * 0.015;
        p.z += wave;
        vPoint = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uWater;
      varying vec3 vPoint;
      void main() {
        float ripple = sin(vPoint.y * 7.5 + uTime * 2.2 + sin(vPoint.x * 4.0)) * 0.045;
        float littleWave = sin(vPoint.x * 12.0 + vPoint.y * 8.0 + uTime * 2.9) * 0.025;
        vec3 deep = uWater * vec3(0.68, 0.79, 0.85);
        vec3 bright = vec3(0.42, 0.8, 0.86);
        float highlight = smoothstep(0.018, 0.065, ripple + littleWave) * 0.19;
        gl_FragColor = vec4(mix(deep + ripple * 0.8, bright, highlight), 1.0);
      }
    `,
  }), []);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    if (!reducedMotion && shader.current) shader.current.uniforms.uTime.value = clock.elapsedTime;
  });
  return (
    <mesh position={[0, -1.55, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[5.7, 10.1, 80, 180]} />
      <primitive object={material} ref={shader} attach="material" />
    </mesh>
  );
}

function Debris({ reducedMotion }: { reducedMotion: boolean }) {
  const stream = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pieces = useMemo(() => Array.from({ length: 26 }, (_, index) => ({
    x: Math.sin(index * 73.4) * 2.15,
    y: -1.47 + (index % 3) * 0.03,
    z: -5.1 + (index * 1.9) % 10.2,
    speed: 0.22 + (index % 5) * 0.055,
    scale: 0.35 + (index % 4) * 0.22,
    rotation: index * 0.62,
  })), []);

  useFrame((_, delta) => {
    if (reducedMotion || !stream.current) return;
    pieces.forEach((piece, index) => {
      piece.z += delta * piece.speed;
      if (piece.z > 5.1) piece.z = -5.1;
      dummy.position.set(piece.x + Math.sin(piece.z + index) * 0.06, piece.y, piece.z);
      dummy.rotation.set(0, piece.rotation + Math.sin(piece.z * 0.6) * 0.16, 0);
      dummy.scale.set(piece.scale, piece.scale, piece.scale);
      dummy.updateMatrix();
      stream.current!.setMatrixAt(index, dummy.matrix);
    });
    stream.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={stream} args={[undefined, undefined, pieces.length]} castShadow>
        <boxGeometry args={[0.18, 0.025, 0.4]} />
        <meshStandardMaterial color="#9a9f85" roughness={0.88} />
      </instancedMesh>
      <mesh position={[-3, -0.25, 3.85]} rotation={[0.04, -0.15, -0.2]} castShadow>
        <boxGeometry args={[0.54, 0.05, 0.95]} />
        <meshStandardMaterial color={MATERIAL.leaf} roughness={1} />
      </mesh>
      <mesh position={[3.6, 0.28, 4.7]} castShadow>
        <boxGeometry args={[0.3, 0.08, 1.8]} />
        <meshStandardMaterial color="#655c46" roughness={1} />
      </mesh>
    </group>
  );
}

function ReportMarker({ reducedMotion }: { reducedMotion: boolean }) {
  const light = useRef<THREE.PointLight>(null);
  const marker = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (reducedMotion || !marker.current || !light.current) return;
    marker.current.rotation.y = Math.sin(clock.elapsedTime * 0.8) * 0.1;
    light.current.intensity = 3 + Math.sin(clock.elapsedTime * 2.1) * 1.2;
  });
  return (
    <group position={[-1.2, 0.08, 4.55]} ref={marker}>
      <pointLight ref={light} color={MATERIAL.ember} intensity={3} distance={3.5} />
      <mesh castShadow position={[0, 0.35, 0]}>
        <sphereGeometry args={[0.2, 24, 24]} />
        <meshStandardMaterial color={MATERIAL.ember} roughness={0.36} />
      </mesh>
      <mesh position={[0, 0.13, 0]} rotation={[Math.PI, 0, 0]}>
        <coneGeometry args={[0.13, 0.29, 24]} />
        <meshStandardMaterial color={MATERIAL.ember} roughness={0.36} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <torusGeometry args={[0.45, 0.035, 8, 64]} />
        <meshBasicMaterial color={MATERIAL.ember} transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

function CameraFlight({ progress, reducedMotion, onFirstFrame }: SceneProps) {
  const target = useRef(new THREE.Vector3(-0.4, -0.85, 3.2));
  const renderedFrames = useRef(0);
  const position = useMemo(() => new THREE.Vector3(), []);
  const lookAt = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, delta) => {
    const rawProgress = progress.get();
    const value = reducedMotion || !Number.isFinite(rawProgress) ? 0 : THREE.MathUtils.clamp(rawProgress, 0, 1);
    const segment = Math.min(CAMERA_VIEWS.length - 2, Math.floor(value * 3));
    const local = value * 3 - segment;
    const eased = local * local * (3 - 2 * local);
    position.lerpVectors(CAMERA_VIEWS[segment].position, CAMERA_VIEWS[segment + 1].position, eased);
    lookAt.lerpVectors(CAMERA_VIEWS[segment].target, CAMERA_VIEWS[segment + 1].target, eased);
    const damping = reducedMotion ? 1 : Math.min(delta * 2.8, 1);
    if (renderedFrames.current === 0) {
      camera.position.copy(position);
      target.current.copy(lookAt);
    } else {
      camera.position.lerp(position, damping);
      target.current.lerp(lookAt, damping);
    }
    camera.lookAt(target.current);
    if (onFirstFrame && renderedFrames.current < 2) {
      renderedFrames.current += 1;
      if (renderedFrames.current === 2) onFirstFrame();
    }
  });
  return null;
}

export function CinematicModel({ progress, reducedMotion, onFirstFrame }: SceneProps) {
  const texture = useConcreteTexture();
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <>
      <CameraFlight progress={progress} reducedMotion={reducedMotion} onFirstFrame={onFirstFrame} />
      <color attach="background" args={[MATERIAL.night]} />
      <fog attach="fog" args={[MATERIAL.night, 17, 39]} />
      <ambientLight intensity={0.72} color="#b5d8e2" />
      <hemisphereLight args={["#bee6ef", "#354b3c", 1.25]} />
      <directionalLight
        castShadow
        color="#ffe8c2"
        intensity={3.2}
        position={[-5, 10, 7]}
        shadow-mapSize-width={512}
        shadow-mapSize-height={512}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
      />
      <Environment resolution={96} frames={1}>
        <Lightformer form="rect" color="#d0f3fb" intensity={4.5} position={[2, 7, 2]} scale={[7, 7, 1]} target={[0, 0, 0]} />
        <Lightformer form="rect" color="#74bbcb" intensity={2} position={[-5, 1.5, 5]} scale={[4, 2.5, 1]} target={[0, 0, 0]} />
      </Environment>
      <Concrete texture={texture} />
      <RoadAndSoil texture={texture} />
      <Grate />
      <Current reducedMotion={reducedMotion} />
      <Debris reducedMotion={reducedMotion} />
      <ReportMarker reducedMotion={reducedMotion} />
      <ContactShadows position={[0, -3.75, 0]} opacity={0.42} scale={26} blur={2.2} far={5} resolution={192} color="#081f28" frames={1} />
    </>
  );
}

export function StaticCity({ titleId = "static-city" }: { titleId?: string }) {
  return (
    <svg className="landing-static-city" viewBox="0 0 800 800" role="img" aria-labelledby={`${titleId}-title ${titleId}-description`}>
      <title id={`${titleId}-title`}>Potongan saluran air Kota Malang</title>
      <desc id={`${titleId}-description`}>Ilustrasi culvert beton dengan gril logam, jalan basah, aliran biru, dan pelaporan hambatan dari warga.</desc>
      <rect width="800" height="800" fill="#102f39" />
      <path d="M0 445 320 112 800 423v377H0Z" fill="#60726e" />
      <path d="M147 474a250 250 0 0 1 504 0v181H147Z" fill="#a5aca7" />
      <path d="M188 478a207 207 0 0 1 411 0v177H188Z" fill="#263e46" />
      <path d="M0 655 388 461l235 133-219 206H0Z" fill="#179abd" />
      <path d="m299 668 234-146 53 28-229 142Z" fill="#44aecd" opacity=".8" />
      <path d="M169 407v226m66-226v226m66-226v226m66-226v226m66-226v226m66-226v226" stroke="#435b60" strokeWidth="15" />
      <path d="M133 475h423M133 513h423" stroke="#435b60" strokeWidth="12" />
      <path d="M0 232 332 26l468 311v86L332 171 0 331Z" fill="#354b4d" />
      <path d="m182 229 41-65 52 18-13 91" fill="#747f5e" />
      <path d="m529 577 68-20-15 18-62 36-31-12Z" fill="#9a9f85" />
      <circle cx="299" cy="518" r="23" fill="#f1b855" />
      <circle cx="299" cy="518" r="37" fill="none" stroke="#f1b855" opacity=".55" strokeWidth="5" />
    </svg>
  );
}
