"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DRAINAGE } from "./scene-contract";
import type { WibLightingPreset } from "./wib-lighting";

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Soft volumetric light shafts entering from the front grate and rear storm portal. */
function VolumetricShafts({ lighting }: { lighting: WibLightingPreset }) {
  const frontMeshRef = useRef<THREE.Mesh>(null);
  const exitMeshRef = useRef<THREE.Mesh>(null);

  const materialFront = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color("#9ec4cf") },
          uOpacity: { value: 0.085 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPosition.xyz);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            float fresnel = pow(max(abs(dot(vNormalView, vViewDir)), 0.0001), 1.65);
            float along = smoothstep(0.0, 0.25, vUv.y) * pow(max(1.0 - vUv.y, 0.0001), 1.55);
            float bands = 0.8 + 0.2 * sin(vUv.x * 25.13 + uTime * 0.15);
            float noise = 0.88 + 0.12 * sin(vUv.y * 12.0 - uTime * 0.45 + vUv.x * 6.0);
            float alpha = fresnel * along * bands * noise * uOpacity;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      }),
    [],
  );

  const materialExit = useMemo(() => materialFront.clone(), [materialFront]);

  useEffect(() => () => materialFront.dispose(), [materialFront]);
  useEffect(() => () => materialExit.dispose(), [materialExit]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const isNight = lighting.period === "malam";
    const isDusk = lighting.period === "sore";
    const frontMat = frontMeshRef.current?.material;
    if (frontMat instanceof THREE.ShaderMaterial) {
      frontMat.uniforms.uTime.value = t;
      frontMat.uniforms.uColor.value.set(isNight ? "#4f7296" : isDusk ? "#c88d7c" : "#9ec4cf");
      frontMat.uniforms.uOpacity.value = isNight ? 0.025 : isDusk ? 0.055 : 0.085;
    }
    const exitMat = exitMeshRef.current?.material;
    if (exitMat instanceof THREE.ShaderMaterial) {
      exitMat.uniforms.uTime.value = t * 0.85;
      exitMat.uniforms.uColor.value.set(isNight ? "#5d7e9e" : isDusk ? "#d8a484" : "#b8d7df");
      exitMat.uniforms.uOpacity.value = isNight ? 0.04 : isDusk ? 0.085 : 0.13;
    }
  });

  return (
    <group name="volumetric-shafts" renderOrder={4}>
      <mesh
        ref={frontMeshRef}
        position={[-0.35, 0.25, 3.6]}
        rotation={[Math.PI * 0.46, 0.08, -0.14]}
        material={materialFront}
      >
        <cylinderGeometry args={[1.55, 2.75, 7.6, 28, 1, true]} />
      </mesh>
      <mesh
        ref={exitMeshRef}
        position={[0.2, 0.42, -9.2]}
        rotation={[-Math.PI * 0.47, -0.05, 0.08]}
        material={materialExit}
      >
        <cylinderGeometry args={[1.85, 3.05, 9.2, 32, 1, true]} />
      </mesh>
    </group>
  );
}

/** GPU-animated falling rain streaks at both open portals (outside camera lens path). */
function StormRain({ lighting }: { lighting: WibLightingPreset }) {
  const rainRef = useRef<THREE.LineSegments>(null);
  const geometry = useMemo(() => {
    const rand = seededRandom(9091);
    const frontCount = 260;
    const exitCount = 520;
    const total = frontCount + exitCount;
    const positions = new Float32Array(total * 2 * 3);
    const seeds = new Float32Array(total * 2 * 3);
    const ends = new Float32Array(total * 2);

    const writeDrop = (index: number, x: number, y: number, z: number, len: number, speed: number, phase: number) => {
      const i6 = index * 6;
      const i2 = index * 2;
      positions[i6] = x;
      positions[i6 + 1] = y;
      positions[i6 + 2] = z;
      positions[i6 + 3] = x;
      positions[i6 + 4] = y;
      positions[i6 + 5] = z;

      seeds[i6] = speed;
      seeds[i6 + 1] = phase;
      seeds[i6 + 2] = len;
      seeds[i6 + 3] = speed;
      seeds[i6 + 4] = phase;
      seeds[i6 + 5] = len;

      ends[i2] = 0;
      ends[i2 + 1] = 1;
    };

    for (let i = 0; i < frontCount; i += 1) {
      let x = (rand() - 0.5) * 14;
      const z = 6.35 + rand() * 8.2;
      if (Math.abs(x) < 0.7 && z > 7.5 && z < 11.8) x += x >= 0 ? 0.85 : -0.85;
      writeDrop(i, x, -1.6 + rand() * 9.5, z, 0.36 + rand() * 0.42, 9.5 + rand() * 4.5, rand());
    }

    for (let i = 0; i < exitCount; i += 1) {
      const x = (rand() - 0.5) * 20;
      const z = -12.3 - rand() * 20;
      writeDrop(frontCount + i, x, -1.6 + rand() * 11, z, 0.4 + rand() * 0.52, 10 + rand() * 5, rand());
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
    geo.setAttribute("aEnd", new THREE.BufferAttribute(ends, 1));
    return geo;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color("#cbe0e8") },
          uAlphaScale: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          attribute vec3 aSeed;
          attribute float aEnd;
          uniform float uTime;
          uniform float uAlphaScale;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            float speed = aSeed.x;
            float phase = aSeed.y;
            float dropLen = aSeed.z;
            float span = 10.5;
            float fall = mod(phase * span + uTime * speed, span);
            p.y = 8.4 - fall;
            if (aEnd > 0.5) {
              p.y += dropLen;
              p.x += 0.055;
            }
            vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
            float distFade = smoothstep(38.0, 12.0, -mvPosition.z);
            float topFade = smoothstep(8.4, 7.0, p.y);
            float bottomFade = smoothstep(-1.55, -0.7, p.y);
            vAlpha = topFade * bottomFade * distFade * uAlphaScale * mix(0.32, 0.08, aEnd);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            gl_FragColor = vec4(uColor, vAlpha);
          }
        `,
      }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ clock }) => {
    const mat = rainRef.current?.material;
    if (mat instanceof THREE.ShaderMaterial) {
      const isNight = lighting.period === "malam";
      const isDusk = lighting.period === "sore";
      mat.uniforms.uTime.value = clock.elapsedTime;
      mat.uniforms.uColor.value.set(isNight ? "#4f6d88" : isDusk ? "#a88d8f" : "#cbe0e8");
      mat.uniforms.uAlphaScale.value = isNight ? 0.42 : isDusk ? 0.68 : 1.0;
    }
  });

  return <lineSegments ref={rainRef} name="storm-rain-streaks" geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

/** Fine suspended moisture / drizzle motes illuminated inside the tunnel. */
function TunnelMotes({ lighting }: { lighting: WibLightingPreset }) {
  const pointsRef = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const rand = seededRandom(4242);
    const count = 160;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 5.2;
      positions[i * 3 + 1] = -1.25 + rand() * 3.8;
      positions[i * 3 + 2] = DRAINAGE.backZ - 1 + rand() * (DRAINAGE.frontZ - DRAINAGE.backZ + 2);
      phases[i] = rand() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    return geo;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color("#b5d5dc") },
          uAlphaScale: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          attribute float aPhase;
          uniform float uTime;
          uniform float uAlphaScale;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            p.z = mod(p.z + 12.5 + uTime * 0.14 + aPhase * 0.3, 18.7) - 12.5;
            p.y += sin(uTime * 0.65 + aPhase) * 0.18;
            p.x += cos(uTime * 0.45 + aPhase * 1.4) * 0.12;
            vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
            float dist = max(1.0, -mvPosition.z);
            gl_PointSize = clamp(24.0 / dist, 1.5, 5.5);
            vAlpha = (0.14 + 0.1 * sin(uTime * 1.5 + aPhase)) * smoothstep(2.0, 6.0, dist) * uAlphaScale;
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            if (d > 0.5) discard;
            float glow = pow(max(1.0 - d * 2.0, 0.0001), 2.0);
            gl_FragColor = vec4(uColor, glow * vAlpha);
          }
        `,
      }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ clock }) => {
    const mat = pointsRef.current?.material;
    if (mat instanceof THREE.ShaderMaterial) {
      const isNight = lighting.period === "malam";
      const isDusk = lighting.period === "sore";
      mat.uniforms.uTime.value = clock.elapsedTime;
      mat.uniforms.uColor.value.set(isNight ? "#4b6b88" : isDusk ? "#c2948a" : "#b5d5dc");
      mat.uniforms.uAlphaScale.value = isNight ? 0.36 : isDusk ? 0.65 : 1.0;
    }
  });

  return <points ref={pointsRef} name="tunnel-moisture-motes" geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />;
}

/** Soft low-lying mist sheets drifting over the water near the exit mouth. */
function RiverMist({ lighting }: { lighting: WibLightingPreset }) {
  const texture = useMemo(() => {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(195,216,222,0.42)");
    grad.addColorStop(0.45, "rgba(162,190,198,0.18)");
    grad.addColorStop(1, "rgba(130,160,170,0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const specs = useMemo(
    () => [
      { x: -1.4, y: -0.92, z: -13.2, sx: 8.5, sy: 2.3, speed: 0.18, phase: 0 },
      { x: 1.5, y: -0.78, z: -16.8, sx: 11.5, sy: 2.8, speed: 0.14, phase: 1.7 },
      { x: -0.4, y: -0.65, z: -21.5, sx: 15.0, sy: 3.4, speed: 0.11, phase: 3.1 },
      { x: 0.8, y: -0.5, z: -27.2, sx: 19.0, sy: 4.1, speed: 0.09, phase: 4.6 },
    ],
    [],
  );

  const mistMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: texture,
        color: "#dce8ec",
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    [texture],
  );

  useEffect(() => {
    const first = refs.current[0];
    if (first?.material instanceof THREE.MeshBasicMaterial) {
      first.material.color.set(lighting.mistColor);
      first.material.opacity = lighting.mistOpacity;
    }
  }, [lighting.mistColor, lighting.mistOpacity]);

  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => mistMaterial.dispose(), [mistMaterial]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    specs.forEach((s, i) => {
      const mesh = refs.current[i];
      if (!mesh) return;
      mesh.position.x = s.x + Math.sin(t * s.speed + s.phase) * 0.9;
      mesh.position.y = s.y + Math.cos(t * s.speed * 0.7 + s.phase) * 0.12;
    });
  });

  return (
    <group name="river-mist-layers" renderOrder={3}>
      {specs.map((s, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          position={[s.x, s.y, s.z]}
          material={mistMaterial}
        >
          <planeGeometry args={[s.sx, s.sy]} />
        </mesh>
      ))}
    </group>
  );
}

/** Subtle vertical water trickle ribbons dripping from side outfall pipes. */
function OutfallTrickles({ lighting }: { lighting: WibLightingPreset }) {
  const groupRef = useRef<THREE.Group>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color("#c2dde6") },
          uAlphaScale: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColor;
          uniform float uAlphaScale;
          varying vec2 vUv;
          void main() {
            float flow = sin(vUv.y * 28.0 + uTime * 9.5) * 0.5 + 0.5;
            float flow2 = sin(vUv.y * 46.0 + uTime * 14.0 + vUv.x * 12.0) * 0.5 + 0.5;
            float edge = sin(vUv.x * 3.14159);
            float alpha = edge * (0.28 + 0.34 * flow * flow2) * smoothstep(0.0, 0.12, vUv.y) * uAlphaScale;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      }),
    [],
  );

  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ clock }) => {
    const first = groupRef.current?.children[0];
    if (first instanceof THREE.Mesh && first.material instanceof THREE.ShaderMaterial) {
      const isNight = lighting.period === "malam";
      const isDusk = lighting.period === "sore";
      first.material.uniforms.uTime.value = clock.elapsedTime;
      first.material.uniforms.uColor.value.set(isNight ? "#2a4152" : isDusk ? "#8c7d7c" : "#c2dde6");
      first.material.uniforms.uAlphaScale.value = isNight ? 0.34 : isDusk ? 0.62 : 1.0;
    }
  });

  const pipes: [number, number, number, number][] = [
    [-2.94, -1.14, 1.4, 0.2],
    [2.94, -1.18, -4.6, 0.22],
  ];

  return (
    <group ref={groupRef} name="outfall-trickles" renderOrder={3}>
      {pipes.map(([x, y, z, width], idx) => (
        <mesh
          key={idx}
          position={[x, y, z]}
          rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
          material={mat}
        >
          <planeGeometry args={[width, 1.04]} />
        </mesh>
      ))}
    </group>
  );
}

export function DrainageAtmosphere({ lighting }: { lighting: WibLightingPreset }) {
  return (
    <>
      <VolumetricShafts lighting={lighting} />
      <StormRain lighting={lighting} />
      <TunnelMotes lighting={lighting} />
      <RiverMist lighting={lighting} />
      <OutfallTrickles lighting={lighting} />
    </>
  );
}
