"use client";

import { useEffect, useMemo, useRef } from "react";
import { RoundedBox } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { ChannelWater } from "./channel-water";
import { FlowingDebris } from "./floating-debris";
import { DRAINAGE } from "./scene-contract";
import { clonePbrSet, disposePbrSet, type DrainageTextureLibrary } from "./use-pbr-textures";
import type { WibLightingPreset } from "./wib-lighting";
import * as THREE from "three";

type Point = [number, number, number];
const STREET = 3.76;

function seededRandom(seed = 71) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Organic displaced smooth boulder geometry (replaces flat dodecahedrons). */
function createBoulderGeometry(seed: number) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 =
      Math.sin(x * 3.1 + seed) *
      Math.cos(y * 2.8 - seed * 0.7) *
      Math.sin(z * 2.9 + seed * 0.3);
    const n2 = Math.cos(x * 5.7 - z * 4.3 + seed * 1.4) * 0.08;
    const scale = 0.86 + n1 * 0.16 + n2;
    pos.setXYZ(i, x * scale, y * scale * 0.72, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Canvas texture for the real-world Indonesian water-level staff gauge (Peilschaal). */
function makeStaffGaugeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e6e2d5";
  ctx.fillRect(0, 0, 128, 512);
  // Subtle grime at bottom
  const grime = ctx.createLinearGradient(0, 320, 0, 512);
  grime.addColorStop(0, "rgba(48, 58, 42, 0)");
  grime.addColorStop(1, "rgba(48, 58, 42, 0.55)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, 320, 128, 192);
  // Color danger zones: red top, yellow middle, blue bottom
  ctx.fillStyle = "#a63128";
  ctx.fillRect(0, 0, 16, 170);
  ctx.fillStyle = "#c98b1e";
  ctx.fillRect(0, 170, 16, 160);
  ctx.fillStyle = "#265c78";
  ctx.fillRect(0, 330, 16, 182);
  ctx.fillStyle = "#171d1f";
  ctx.font = "bold 28px monospace";
  ctx.textAlign = "right";
  for (let i = 0; i <= 15; i += 1) {
    const y = 490 - i * 31;
    const major = i % 2 === 0;
    ctx.fillRect(16, y - 2, major ? 42 : 24, major ? 5 : 3);
    if (major) {
      ctx.fillText(`${(i * 0.2).toFixed(1)}`, 118, y + 8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Submerged riverbed gravel floor with animated Voronoi caustic shimmer. */
function RiverBed({ textures, anisotropy, lighting }: { textures: DrainageTextureLibrary; anisotropy: number; lighting: WibLightingPreset }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const gravel = useMemo(() => clonePbrSet(textures.riverBed, 4, 18, anisotropy), [anisotropy, textures.riverBed]);
  const causticScaleRef = useRef({ value: lighting.waterCausticScale });
  const bedScaleRef = useRef({ value: lighting.waterDepthScale });

  const material = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      name: "Submerged caustic gravel bed",
      color: "#76756a",
      map: gravel.map,
      normalMap: gravel.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: gravel.roughnessMap,
      roughness: 0.72,
    });
    mat.onBeforeCompile = (shader) => {
      const uniforms = shader.uniforms;
      uniforms.uCausticTime = { value: 0 };
      uniforms.uCausticScale = causticScaleRef.current;
      uniforms.uBedScale = bedScaleRef.current;
      mat.userData.causticUniform = uniforms.uCausticTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vBedWorld;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvBedWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          varying vec3 vBedWorld;
          uniform float uCausticTime;
          uniform float uCausticScale;
          uniform float uBedScale;
          float bedPattern(vec2 p, float t) {
            float a = sin(p.x * 3.1 + sin(p.y * 2.4 - t * 1.1) * 1.2);
            float b = sin(p.y * 3.6 + cos(p.x * 2.2 + t * 0.9) * 1.1);
            float c = sin((p.x + p.y) * 2.5 - t * 1.35);
            return pow(clamp((a * b + c * 0.35 + 1.0) * 0.45, 0.0, 1.0), 3.2);
          }
          `,
        )
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          #include <color_fragment>
          float openGlow = clamp(smoothstep(-3.0, 7.0, vBedWorld.z) * 0.7 + smoothstep(-5.0, -14.0, vBedWorld.z) * 1.05 + 0.12, 0.0, 1.0);
          float bridgeShade = 1.0 - 0.58 * exp(-pow((vBedWorld.z + 24.5) / 3.4, 2.0));
          float c = bedPattern(vBedWorld.xz * 1.45 - vec2(0.0, uCausticTime * 0.45), uCausticTime);
          diffuseColor.rgb *= 0.58 * bridgeShade * mix(0.22, 1.0, uBedScale);
          diffuseColor.rgb += vec3(0.16, 0.28, 0.28) * c * openGlow * bridgeShade * 0.85 * uCausticScale;
          `,
        );
    };
    mat.customProgramCacheKey = () => "deras-riverbed-caustics-v3";
    return mat;
  }, [gravel]);

  useEffect(() => {
    causticScaleRef.current.value = lighting.waterCausticScale;
    bedScaleRef.current.value = lighting.waterDepthScale;
  }, [lighting.waterCausticScale, lighting.waterDepthScale]);

  useEffect(
    () => () => {
      material.dispose();
      disposePbrSet(gravel);
    },
    [gravel, material],
  );

  useFrame(({ clock }) => {
    const meshMat = meshRef.current?.material;
    if (meshMat instanceof THREE.MeshStandardMaterial && meshMat.userData.causticUniform) {
      meshMat.userData.causticUniform.value = clock.elapsedTime;
    }
  });

  return (
    <mesh
      ref={meshRef}
      name="submerged-riverbed"
      position={[0, DRAINAGE.floorY - 0.18, -14]}
      rotation={[-Math.PI / 2, 0, 0]}
      material={material}
      receiveShadow
    >
      <planeGeometry args={[14, 68, 12, 24]} />
    </mesh>
  );
}

/** Realistic mossy wet bank boulders seated right at the waterline and around bridge piers. */
function BankBoulders({ textures, anisotropy }: { textures: DrainageTextureLibrary; anisotropy: number }) {
  const rockTex = useMemo(() => clonePbrSet(textures.mossyRock, 1.8, 1.8, anisotropy), [anisotropy, textures.mossyRock]);
  const geoA = useMemo(() => createBoulderGeometry(1.7), []);
  const geoB = useMemo(() => createBoulderGeometry(5.3), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: "Wet mossy riverbank boulder",
        color: "#a2a997",
        map: rockTex.map,
        normalMap: rockTex.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: rockTex.roughnessMap,
        roughness: 0.56,
        envMapIntensity: 1.18,
      }),
    [rockTex],
  );

  const meshA = useRef<THREE.InstancedMesh>(null);
  const meshB = useRef<THREE.InstancedMesh>(null);

  const rocks = useMemo(() => {
    const rand = seededRandom(3321);
    const list: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; group: number }[] = [];
    // Inside channel bank stones tightly hugging walls at waterline (clear of camera)
    for (let i = 0; i < 34; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -11.4 + rand() * 16.8;
      list.push({
        x: side * (2.68 + rand() * 0.34),
        y: DRAINAGE.waterY + 0.04 + rand() * 0.14,
        z,
        sx: 0.22 + rand() * 0.26,
        sy: 0.18 + rand() * 0.24,
        sz: 0.26 + rand() * 0.34,
        ry: rand() * Math.PI * 2,
        group: i % 2,
      });
    }
    // Exit riverbank riprap & mossy boulders leading directly into the bridge abutments
    for (let i = 0; i < 58; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -12.3 - rand() * 24;
      const nearBridge = Math.abs(z + 24.5) < 3.4;
      list.push({
        x: side * (nearBridge ? 2.85 + rand() * 1.4 : 3.2 + rand() * 1.85),
        y: DRAINAGE.waterY + 0.06 + rand() * 0.42,
        z,
        sx: 0.38 + rand() * 0.62,
        sy: 0.26 + rand() * 0.44,
        sz: 0.42 + rand() * 0.64,
        ry: rand() * Math.PI * 2,
        group: (i + 1) % 2,
      });
    }
    return list;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const populate = (inst: THREE.InstancedMesh | null, items: typeof rocks) => {
      if (!inst) return;
      items.forEach((r, idx) => {
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(((idx % 3) - 1) * 0.14, r.ry, (((idx + 1) % 3) - 1) * 0.12);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        const shade = 0.72 + (idx % 5) * 0.065;
        color.setRGB(shade, shade * 1.03, shade * 0.94);
        inst.setColorAt(idx, color);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    };

    populate(meshA.current, rocks.filter((r) => r.group === 0));
    populate(meshB.current, rocks.filter((r) => r.group === 1));
  }, [rocks]);

  useEffect(
    () => () => {
      geoA.dispose();
      geoB.dispose();
      mat.dispose();
      disposePbrSet(rockTex);
    },
    [geoA, geoB, mat, rockTex],
  );

  return (
    <group name="mossy-bank-boulders">
      <instancedMesh
        ref={meshA}
        args={[geoA, mat, rocks.filter((r) => r.group === 0).length]}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={meshB}
        args={[geoB, mat, rocks.filter((r) => r.group === 1).length]}
        receiveShadow
        frustumCulled={false}
      />
    </group>
  );
}

/** Swaying tropical ferns/reeds draping over embankments, exit wing walls, and bridge approach. */
function OverhangingFerns() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    const geo = new THREE.PlaneGeometry(0.17, 1.15, 1, 6);
    geo.translate(0, 0.575, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const taper = 1.0 - Math.pow(y / 1.15, 1.7);
      pos.setX(i, x * taper);
      pos.setZ(i, Math.pow(y, 1.9) * 0.45);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: "Wet tropical bank fern",
        color: "#3f6343",
        roughness: 0.44,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const blades = useMemo(() => {
    const rand = seededRandom(8181);
    const items: { x: number; y: number; z: number; rx: number; ry: number; s: number; phase: number }[] = [];
    // Draping over upper front entrance parapet edges
    for (let i = 0; i < 48; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      items.push({
        x: side * (2.6 + rand() * 2.8),
        y: 3.45 + rand() * 0.32,
        z: 6.18 + rand() * 0.25,
        rx: 2.0 + rand() * 0.45,
        ry: side * (0.2 + rand() * 0.5),
        s: 0.65 + rand() * 0.65,
        phase: rand() * Math.PI * 2,
      });
    }
    // Exit portal top & wing wall edges
    for (let i = 0; i < 44; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      items.push({
        x: side * (2.5 + rand() * 2.8),
        y: 3.42 + rand() * 0.26,
        z: -12.65 - rand() * 0.25,
        rx: -2.0 - rand() * 0.4,
        ry: side * (0.2 + rand() * 0.5),
        s: 0.72 + rand() * 0.6,
        phase: rand() * Math.PI * 2,
      });
    }
    // Thick lush ferns anchored cleanly along upper coping crest & waterline boulders (zero wall clipping!)
    for (let i = 0; i < 120; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -12.8 - rand() * 24;
      items.push({
        x: side * (5.95 + rand() * 1.45),
        y: 2.68 + rand() * 0.2,
        z,
        rx: 0.45 + rand() * 0.55,
        ry: (side < 0 ? Math.PI / 2 : -Math.PI / 2) + (rand() - 0.5) * 1.1,
        s: 0.85 + rand() * 0.9,
        phase: rand() * Math.PI * 2,
      });
    }
    for (let i = 0; i < 72; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -12.6 - rand() * 22;
      items.push({
        x: side * (3.15 + rand() * 0.55),
        y: DRAINAGE.waterY + 0.04 + rand() * 0.08,
        z,
        rx: 0.28 + rand() * 0.42,
        ry: (side < 0 ? Math.PI / 2 : -Math.PI / 2) + (rand() - 0.5) * 1.3,
        s: 0.55 + rand() * 0.48,
        phase: rand() * Math.PI * 2,
      });
    }
    return items;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const frameCountRef = useRef(0);
  useEffect(() => {
    const inst = meshRef.current;
    if (!inst) return;
    const color = new THREE.Color();
    blades.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(b.rx, b.ry, 0);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      color.set(i % 4 === 0 ? "#24442b" : i % 4 === 1 ? "#355a37" : i % 4 === 2 ? "#466838" : "#2d4c31");
      inst.setColorAt(i, color);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  }, [blades, dummy]);

  useFrame(({ clock }) => {
    const inst = meshRef.current;
    if (!inst) return;
    frameCountRef.current += 1;
    if (frameCountRef.current % 2 !== 0) return;
    const t = clock.elapsedTime;
    blades.forEach((b, i) => {
      const sway = Math.sin(t * 1.15 + b.phase) * 0.08;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(b.rx + sway, b.ry, sway * 0.5);
      dummy.scale.setScalar(b.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
  });

  useEffect(
    () => () => {
      geometry.dispose();
      mat.dispose();
    },
    [geometry, mat],
  );

  return <instancedMesh ref={meshRef} args={[geometry, mat, blades.length]} frustumCulled={false} />;
}

/** Procedural alpha-cutout tropical leaf cluster texture for crisp jagged canopies. */
function makeFoliageCardTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);
  const rand = seededRandom(4711);
  // Central dark twig stems
  ctx.strokeStyle = "#2b221a";
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    ctx.lineTo(size / 2 + Math.cos(a) * 86, size / 2 + Math.sin(a) * 86);
    ctx.stroke();
  }
  // Layered individual leaf ellipses radiating organically
  const shades = ["#1f3b26", "#2a4c2f", "#345934", "#1b3322", "#3e6238"];
  for (let i = 0; i < 88; i += 1) {
    const angle = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * 92;
    const x = size / 2 + Math.cos(angle) * dist;
    const y = size / 2 + Math.sin(angle) * dist * 0.88;
    const rx = 14 + rand() * 18;
    const ry = 7 + rand() * 9;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle + (rand() - 0.5) * 0.9);
    ctx.fillStyle = shades[Math.floor(rand() * shades.length)];
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic multi-part riverside tree with tapered trunk, branching limbs, and alpha-cutout leaf cards. */
function TropicalTree({
  position,
  scale = 1,
  seed = 1,
  barkMat,
  foliageMat,
}: {
  position: Point;
  scale?: number;
  seed?: number;
  barkMat: THREE.Material;
  foliageMat: THREE.Material;
}) {
  const cards = useMemo(() => {
    const rand = seededRandom(Math.floor(seed * 997));
    const list: { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number }[] = [];
    const centers: Point[] = [
      [0, 4.4, 0],
      [-1.05, 3.85, 0.42],
      [1.0, 4.0, -0.4],
      [0.25, 5.0, 0.35],
      [-0.45, 4.15, -0.85],
    ];
    for (const [cx, cy, cz] of centers) {
      for (let k = 0; k < 4; k += 1) {
        list.push({
          x: cx + (rand() - 0.5) * 0.75,
          y: cy + (rand() - 0.5) * 0.65,
          z: cz + (rand() - 0.5) * 0.75,
          rx: (rand() - 0.5) * 0.85,
          ry: (k / 4) * Math.PI + rand() * 0.6,
          rz: (rand() - 0.5) * 0.65,
          s: 2.15 + rand() * 0.95,
        });
      }
    }
    return list;
  }, [seed]);

  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 1.85, 0]} rotation={[0.04, seed * 0.8, 0.05]} material={barkMat} castShadow>
        <cylinderGeometry args={[0.14, 0.28, 3.8, 10]} />
      </mesh>
      <mesh position={[-0.48, 3.25, 0.22]} rotation={[0.25, 0, 0.62]} material={barkMat}>
        <cylinderGeometry args={[0.06, 0.12, 1.9, 8]} />
      </mesh>
      <mesh position={[0.52, 3.35, -0.18]} rotation={[-0.2, 0, -0.58]} material={barkMat}>
        <cylinderGeometry args={[0.06, 0.12, 1.8, 8]} />
      </mesh>
      {cards.map((c, idx) => (
        <mesh
          key={idx}
          position={[c.x, c.y, c.z]}
          rotation={[c.rx, c.ry, c.rz]}
          material={foliageMat}
        >
          <planeGeometry args={[c.s, c.s * 0.88]} />
        </mesh>
      ))}
    </group>
  );
}

/** Detailed civil-engineering steel Warren-truss pedestrian & utility bridge over the exit canal. */
function ExitTrussBridge({
  textures,
  anisotropy,
  lighting,
}: {
  textures: DrainageTextureLibrary;
  anisotropy: number;
  lighting: WibLightingPreset;
}) {
  const concrete = useMemo(() => clonePbrSet(textures.concrete, 2.6, 1.8, anisotropy), [anisotropy, textures.concrete]);
  const rusty = useMemo(() => clonePbrSet(textures.rustyMetal, 2.4, 0.8, anisotropy), [anisotropy, textures.rustyMetal]);
  const wetPlaster = useMemo(() => clonePbrSet(textures.mossyPlaster, 2.2, 1.4, anisotropy), [anisotropy, textures.mossyPlaster]);

  const mats = useMemo(() => {
    const pier = new THREE.MeshStandardMaterial({
      name: "Concrete bridge abutment pier",
      color: "#888c82",
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.74,
    });
    // Height-based damp rain-streak & waterline moss shading matching culvert walls
    pier.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterY = { value: DRAINAGE.waterY };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPierWorld;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPierWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPierWorld;\nuniform float uWaterY;")
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          #include <color_fragment>
          float pierWet = 1.0 - smoothstep(uWaterY + 0.1, uWaterY + 1.85, vPierWorld.y);
          float streak = smoothstep(0.35, 0.9, 0.5 + 0.5 * sin(vPierWorld.z * 7.5 + sin(vPierWorld.x * 5.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.44, pierWet * 0.78);
          diffuseColor.rgb *= mix(1.0, 0.74, streak * 0.42);
          `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          /* glsl */ `
          #include <roughnessmap_fragment>
          float pierGloss = 1.0 - smoothstep(uWaterY + 0.05, uWaterY + 1.4, vPierWorld.y);
          roughnessFactor = mix(roughnessFactor, 0.22, pierGloss * 0.85);
          `,
        );
    };
    pier.customProgramCacheKey = () => "deras-bridge-pier-wet-v1";
    return {
      steel: new THREE.MeshStandardMaterial({
        name: "Bridge weathered steel truss",
        color: "#889799",
        map: rusty.map,
        normalMap: rusty.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: rusty.roughnessMap,
        roughness: 0.64,
        metalnessMap: rusty.metalnessMap,
        metalness: 0.86,
        envMapIntensity: 1.25,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        name: "Bridge dark I-beam girder",
        color: "#2b3639",
        roughness: 0.42,
        metalness: 0.82,
      }),
      pier,
      pierBase: new THREE.MeshStandardMaterial({
        name: "Wet bridge pier footing",
        color: "#697164",
        map: wetPlaster.map,
        normalMap: wetPlaster.normalMap,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughnessMap: wetPlaster.roughnessMap,
        roughness: 0.26,
        metalness: 0.05,
      }),
      deck: new THREE.MeshStandardMaterial({
        name: "Wet concrete bridge deck",
        color: "#626965",
        map: concrete.map,
        normalMap: concrete.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: concrete.roughnessMap,
        roughness: 0.45,
      }),
      pipe: new THREE.MeshStandardMaterial({
        name: "Suspended utility water main",
        color: "#4d5e63",
        roughness: 0.4,
        metalness: 0.76,
      }),
      lampBulb: new THREE.MeshStandardMaterial({
        name: "Sodium bridge lamp",
        color: "#ffe4b5",
        emissive: "#f0a943",
        emissiveIntensity: lighting.lampEmissive,
        roughness: 0.15,
      }),
    };
  }, [concrete, lighting.lampEmissive, rusty, wetPlaster]);

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats],
  );

  useEffect(
    () => () => {
      disposePbrSet(concrete);
      disposePbrSet(rusty);
      disposePbrSet(wetPlaster);
    },
    [concrete, rusty, wetPlaster],
  );

  const bayCount = 6;
  const span = 10.8;
  const bayWidth = span / bayCount;
  const deckY = 1.65;
  const trussH = 1.85;

  return (
    <group name="exit-truss-bridge" position={[0, 0, -24.5]}>
      {/* Massive concrete abutments seated firmly into both sloped stone banks & riverbed */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 4.7, 0, 0]}>
          {/* Lower wet footing pier reaching deeply beneath riverbed */}
          <mesh position={[side * 0.15, -1.05, 0]} material={mats.pierBase} castShadow receiveShadow>
            <boxGeometry args={[2.8, 1.9, 3.3]} />
          </mesh>
          {/* Upper structural concrete abutment wall embedding fully into sloped bank */}
          <mesh position={[side * 0.45, 0.78, 0]} material={mats.pier} castShadow receiveShadow>
            <boxGeometry args={[3.1, 2.7, 3.0]} />
          </mesh>
          {/* Chamfered pier seat cap */}
          <mesh position={[side * 0.2, 1.5, 0]} material={mats.deck} receiveShadow>
            <boxGeometry args={[3.2, 0.26, 3.35]} />
          </mesh>
          {/* Stepped concrete approach wing curbing */}
          <mesh position={[side * 0.85, 2.48, 0]} material={mats.pier} receiveShadow>
            <boxGeometry args={[1.9, 1.3, 2.7]} />
          </mesh>
          {/* Steel bearing pads under girders */}
          {[-0.85, 0.85].map((dz) => (
            <mesh key={dz} position={[side * -0.45, 1.64, dz]} material={mats.darkSteel}>
              <boxGeometry args={[0.42, 0.16, 0.36]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Main bridge deck slab & raised side curbs fully embedded into both banks */}
      <mesh position={[0, deckY + 0.14, 0]} material={mats.deck} castShadow receiveShadow>
        <boxGeometry args={[14.8, 0.28, 2.35]} />
      </mesh>
      {[-1.12, 1.12].map((dz) => (
        <mesh key={dz} position={[0, deckY + 0.36, dz]} material={mats.pier} receiveShadow>
          <boxGeometry args={[14.8, 0.2, 0.2]} />
        </mesh>
      ))}

      {/* Dual heavy steel underside I-beam girders spanning pier-to-pier into walls */}
      {[-0.88, 0.88].map((dz) => (
        <group key={dz} position={[0, deckY - 0.22, dz]}>
          <mesh material={mats.darkSteel} castShadow>
            <boxGeometry args={[14.4, 0.44, 0.12]} />
          </mesh>
          <mesh position={[0, -0.22, 0]} material={mats.darkSteel}>
            <boxGeometry args={[14.4, 0.08, 0.3]} />
          </mesh>
          {Array.from({ length: 13 }, (_, i) => (
            <mesh key={i} position={[-6 + i * 1.0, 0, 0]} material={mats.steel}>
              <boxGeometry args={[0.06, 0.42, 0.26]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Underside cross-beams connecting girders */}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[-span / 2 + i * bayWidth, deckY - 0.24, 0]} material={mats.darkSteel}>
          <boxGeometry args={[0.14, 0.3, 1.9]} />
        </mesh>
      ))}

      {/* Suspended municipal utility water main pipe anchored deep into both stone walls */}
      <group position={[0, deckY - 0.68, 0.35]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={mats.pipe} castShadow>
          <cylinderGeometry args={[0.21, 0.21, 14.8, 20]} />
        </mesh>
        <mesh position={[0, -0.06, -0.42]} rotation={[0, 0, Math.PI / 2]} material={mats.darkSteel}>
          <cylinderGeometry args={[0.11, 0.11, 14.8, 14]} />
        </mesh>
        {[-4.2, -1.8, 0.6, 3.0].map((px) => (
          <group key={px} position={[px, 0, 0]}>
            <mesh rotation={[0, 0, Math.PI / 2]} material={mats.steel}>
              <cylinderGeometry args={[0.26, 0.26, 0.1, 20]} />
            </mesh>
            {/* Hanger bracket tying pipe up into bridge girder */}
            <mesh position={[0, 0.36, 0]} material={mats.darkSteel}>
              <boxGeometry args={[0.06, 0.6, 0.48]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Triangulated Warren steel truss superstructure on both front & rear sides */}
      {[-1.08, 1.08].map((dz) => (
        <group key={dz} position={[0, deckY + 0.3, dz]}>
          {/* Top & bottom chords */}
          <mesh position={[0, trussH, 0]} material={mats.steel} castShadow>
            <boxGeometry args={[span + 0.3, 0.14, 0.16]} />
          </mesh>
          <mesh position={[0, 0, 0]} material={mats.steel}>
            <boxGeometry args={[span + 0.3, 0.12, 0.16]} />
          </mesh>
          {/* Mid pedestrian safety rail */}
          <mesh position={[0, 0.92, 0]} material={mats.darkSteel}>
            <boxGeometry args={[span + 0.2, 0.06, 0.08]} />
          </mesh>
          {/* Vertical stanchions & gusset nodes */}
          {Array.from({ length: bayCount + 1 }, (_, i) => {
            const x = -span / 2 + i * bayWidth;
            return (
              <group key={i} position={[x, 0, 0]}>
                <mesh position={[0, trussH / 2, 0]} material={mats.steel} castShadow>
                  <boxGeometry args={[0.11, trussH, 0.13]} />
                </mesh>
                <mesh position={[0, trussH, 0]} material={mats.darkSteel}>
                  <boxGeometry args={[0.26, 0.24, 0.19]} />
                </mesh>
              </group>
            );
          })}
          {/* Diagonal Warren truss struts */}
          {Array.from({ length: bayCount }, (_, i) => {
            const xCenter = -span / 2 + (i + 0.5) * bayWidth;
            const diagLen = Math.hypot(bayWidth, trussH);
            const angle = Math.atan2(trussH, bayWidth) * (i % 2 === 0 ? 1 : -1);
            return (
              <mesh
                key={i}
                position={[xCenter, trussH / 2, 0]}
                rotation={[0, 0, angle]}
                material={mats.steel}
                castShadow
              >
                <boxGeometry args={[diagLen, 0.095, 0.1]} />
              </mesh>
            );
          })}
        </group>
      ))}

      {/* Overhead cross-portal braces tying the two trusses together */}
      {[-3.6, -1.8, 0, 1.8, 3.6].map((x) => (
        <mesh key={x} position={[x, deckY + 0.3 + trussH, 0]} material={mats.darkSteel}>
          <boxGeometry args={[0.11, 0.11, 2.28]} />
        </mesh>
      ))}

      {/* Industrial hooded street lamps illuminating the foggy canal below */}
      {[-2.8, 2.8].map((lx) => (
        <group key={lx} position={[lx, deckY + 0.3 + trussH, 1.08]}>
          <mesh position={[0, 0.65, 0]} material={mats.darkSteel}>
            <cylinderGeometry args={[0.032, 0.045, 1.3, 10]} />
          </mesh>
          <mesh position={[0, 1.28, 0.28]} rotation={[0.18, 0, 0]} material={mats.darkSteel}>
            <boxGeometry args={[0.08, 0.06, 0.62]} />
          </mesh>
          <mesh position={[0, 1.21, 0.54]} material={mats.lampBulb}>
            <boxGeometry args={[0.24, 0.055, 0.18]} />
          </mesh>
          <mesh position={[0, 1.15, 0.54]}>
            <sphereGeometry args={[0.48, 12, 10]} />
            <meshBasicMaterial color="#f5bd60" transparent opacity={lighting.lampGlowOpacity} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Exit riverbank stone revetments, stepped maintenance stairs, flood staff gauge, real trees & city skyline. */
function ExitEnvironment({ textures, anisotropy, lighting }: { textures: DrainageTextureLibrary; anisotropy: number; lighting: WibLightingPreset }) {
  const stoneBank = useMemo(() => clonePbrSet(textures.mossyStone, 6, 2.4, anisotropy), [anisotropy, textures.mossyStone]);
  const concrete = useMemo(() => clonePbrSet(textures.concrete, 2.8, 1.2, anisotropy), [anisotropy, textures.concrete]);
  const gaugeTex = useMemo(() => makeStaffGaugeTexture(), []);
  const foliageTex = useMemo(() => makeFoliageCardTexture(), []);

  const mats = useMemo(
    () => ({
      bank: new THREE.MeshStandardMaterial({
        name: "Wet mossy stone riverbank wall",
        color: "#989e90",
        map: stoneBank.map,
        normalMap: stoneBank.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: stoneBank.roughnessMap,
        roughness: 0.64,
      }),
      concrete: new THREE.MeshStandardMaterial({
        name: "Embankment walkway concrete",
        color: "#767b74",
        map: concrete.map,
        normalMap: concrete.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: concrete.roughnessMap,
        roughness: 0.72,
      }),
      steel: new THREE.MeshStandardMaterial({
        name: "Wet railing steel",
        color: "#2b373a",
        roughness: 0.42,
        metalness: 0.8,
      }),
      bark: new THREE.MeshStandardMaterial({
        name: "Wet tropical tree bark",
        color: "#362b22",
        roughness: 0.94,
      }),
      leafDark: new THREE.MeshStandardMaterial({
        name: "Deep rainforest foliage",
        color: "#1b3324",
        roughness: 0.82,
      }),
      foliageCard: new THREE.MeshStandardMaterial({
        name: "Tropical leaf cluster cutout",
        map: foliageTex,
        alphaTest: 0.42,
        roughness: 0.68,
        side: THREE.DoubleSide,
      }),
      gauge: new THREE.MeshStandardMaterial({
        name: "Peilschaal flood staff gauge",
        map: gaugeTex,
        roughness: 0.45,
        metalness: 0.08,
      }),
      horizonCity: new THREE.MeshStandardMaterial({
        name: "Distant stormy urban block",
        color: "#1c272b",
        roughness: 0.92,
      }),
      litWindow: new THREE.MeshStandardMaterial({
        name: "Warm distant apartment window",
        color: "#f2cd8c",
        emissive: "#e3a54c",
        emissiveIntensity: lighting.windowEmissive,
        roughness: 0.3,
      }),
      dischargeFoam: new THREE.MeshBasicMaterial({
        color: lighting.period === "malam" ? "#1d2c34" : lighting.period === "sore" ? "#7e6f6b" : "#cfdcd9",
        transparent: true,
        opacity: lighting.period === "malam" ? 0.14 : lighting.period === "sore" ? 0.22 : 0.32,
        depthWrite: false,
      }),
    }),
    [concrete, foliageTex, gaugeTex, lighting.period, lighting.windowEmissive, stoneBank],
  );

  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats],
  );

  useEffect(
    () => () => {
      gaugeTex.dispose();
      foliageTex.dispose();
      disposePbrSet(stoneBank);
      disposePbrSet(concrete);
    },
    [concrete, foliageTex, gaugeTex, stoneBank],
  );

  return (
    <group name="exit-river-environment">
      {/* Sloped stone revetment banks extending from exit portal out past the bridge */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh
            position={[side * 5.35, 0.35, -26.5]}
            rotation={[0, side * 0.04, side * -0.32]}
            material={mats.bank}
            receiveShadow
          >
            <boxGeometry args={[2.3, 5.1, 32]} />
          </mesh>
          {/* Solidly grounded concrete inspection walkway shelf + masonry footing down into water */}
          <mesh position={[side * 4.55, -0.82, -18.2]} material={mats.concrete} receiveShadow>
            <boxGeometry args={[2.2, 0.34, 13.0]} />
          </mesh>
          <mesh position={[side * 4.35, -1.35, -18.2]} material={mats.bank} receiveShadow>
            <boxGeometry args={[1.8, 0.85, 13.0]} />
          </mesh>
          {/* Concrete upper bank coping cap */}
          <mesh position={[side * 6.25, 2.58, -26.5]} material={mats.concrete} receiveShadow>
            <boxGeometry args={[1.8, 0.36, 32]} />
          </mesh>
          {/* Continuous riverside steel guardrail */}
          {Array.from({ length: 10 }, (_, idx) => (
            <mesh key={idx} position={[side * 5.55, 3.1, -13.5 - idx * 2.8]} material={mats.steel}>
              <boxGeometry args={[0.075, 0.92, 0.075]} />
            </mesh>
          ))}
          <mesh position={[side * 5.55, 3.52, -26.1]} material={mats.steel}>
            <boxGeometry args={[0.07, 0.065, 26]} />
          </mesh>
          <mesh position={[side * 5.55, 3.08, -26.1]} material={mats.steel}>
            <boxGeometry args={[0.055, 0.05, 26]} />
          </mesh>
          {/* Recessed embankment secondary drainage pipe outlet */}
          <group position={[side * 4.35, -0.35, -18.8]} rotation={[0, 0, Math.PI / 2]}>
            <mesh material={mats.steel}>
              <cylinderGeometry args={[0.26, 0.26, 0.65, 18]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* Concrete maintenance steps descending right bank from bridge level down to water shelf */}
      <group position={[4.85, 0, -17.5]}>
        {Array.from({ length: 10 }, (_, i) => (
          <mesh
            key={i}
            position={[0.35 - i * 0.04, 1.3 - i * 0.22, -i * 0.42]}
            material={mats.concrete}
            receiveShadow
          >
            <boxGeometry args={[0.92, 0.24, 0.44]} />
          </mesh>
        ))}
      </group>

      {/* Authentic Indonesian Peilschaal water-level staff gauge mounted on left exit wing wall */}
      <group position={[-3.38, -0.35, -12.68]} rotation={[0, 0.36, 0]}>
        <mesh material={mats.steel}>
          <boxGeometry args={[0.36, 2.55, 0.06]} />
        </mesh>
        <mesh position={[0, 0, 0.036]} material={mats.gauge}>
          <planeGeometry args={[0.28, 2.42]} />
        </mesh>
      </group>

      {/* Subtle turbulent foam discharge ribbon right outside culvert exit mouth */}
      <mesh position={[0, DRAINAGE.waterY + 0.015, -13.1]} rotation={[-Math.PI / 2, 0, 0]} material={mats.dischargeFoam}>
        <planeGeometry args={[5.8, 1.8]} />
      </mesh>

      {/* Detailed Steel Warren-Truss Pedestrian & Utility Bridge */}
      <ExitTrussBridge textures={textures} anisotropy={anisotropy} lighting={lighting} />

      {/* Grounded multi-cluster tropical riverside trees framing the bridge & distant channel */}
      {[
        { pos: [-7.4, 2.35, -17.2] as Point, scale: 0.96, seed: 11 },
        { pos: [7.6, 2.35, -16.8] as Point, scale: 1.05, seed: 23 },
        { pos: [-8.2, 2.45, -22.2] as Point, scale: 1.22, seed: 37 },
        { pos: [8.1, 2.45, -29.0] as Point, scale: 1.28, seed: 41 },
        { pos: [-6.8, 2.4, -30.5] as Point, scale: 1.32, seed: 53 },
        { pos: [-2.8, 2.2, -37.2] as Point, scale: 1.45, seed: 67 },
        { pos: [4.2, 2.25, -36.5] as Point, scale: 1.4, seed: 79 },
      ].map((t, idx) => (
        <TropicalTree
          key={idx}
          position={t.pos}
          scale={t.scale}
          seed={t.seed}
          barkMat={mats.bark}
          foliageMat={mats.foliageCard}
        />
      ))}

      {/* Distant dark embankment berm closing the horizon to waterline (no HDRI grass peeking through!) */}
      <mesh position={[0, -0.85, -39.2]} material={mats.bank}>
        <boxGeometry args={[48, 4.4, 2.2]} />
      </mesh>
      <mesh position={[0, 1.55, -40.2]} material={mats.leafDark}>
        <boxGeometry args={[52, 2.4, 3.0]} />
      </mesh>

      {/* Hazy distant riverside urban skyline beyond the bridge (grounds the city context in fog) */}
      <group position={[0, -0.5, -44]}>
        {[
          { x: -12, w: 6.5, h: 9.5 },
          { x: -5.2, w: 5.5, h: 11.2 },
          { x: 1.4, w: 6.8, h: 8.8 },
          { x: 8.6, w: 5.8, h: 10.6 },
          { x: 14.5, w: 6.2, h: 9.0 },
        ].map((b, i) => (
          <group key={i} position={[b.x, b.h / 2 - 2.2, -(i % 2) * 3.5]}>
            <mesh material={mats.horizonCity}>
              <boxGeometry args={[b.w, b.h, 4.5]} />
            </mesh>
            {[0.6, 1.9, 3.2].map((wy, wi) => (
              <mesh key={wi} position={[(wi - 1) * 1.4, wy - 0.2, 2.28]} material={mats.litWindow}>
                <planeGeometry args={[0.42, 0.34]} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

/** Refined street-level shophouse blocks framing the wet overpass road. */
function Windows({ width = 1.25, floors = 2, emissiveIntensity = 0.28 }: { width?: number; floors?: number; emissiveIntensity?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = floors * 4;
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let index = 0;
    for (let floor = 0; floor < floors; floor += 1) {
      for (const x of [-0.28, 0.28]) {
        for (const side of [0, 1]) {
          dummy.position.set(x * width, 0.56 + floor * 0.66, side ? -0.585 : 0.585);
          dummy.rotation.set(0, side ? Math.PI : 0, 0);
          dummy.updateMatrix();
          ref.current!.setMatrixAt(index, dummy.matrix);
          const lit = (index + floor) % 3 === 0;
          color.set(lit ? "#f2cc8f" : "#3a5562");
          ref.current!.setColorAt(index, color);
          index += 1;
        }
      }
    }
    if (ref.current) {
      ref.current.instanceMatrix.needsUpdate = true;
      if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    }
  }, [floors, width]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
      <boxGeometry args={[0.29, 0.4, 0.025]} />
      <meshStandardMaterial color="#f5e6c8" emissive="#e5a94e" emissiveIntensity={emissiveIntensity} roughness={0.18} metalness={0.55} />
    </instancedMesh>
  );
}

function Building({ position, height, color, roof, windowEmissive }: {
  position: Point; height: number; color: string; roof: string; windowEmissive: number;
}) {
  const floors = Math.max(2, Math.round(height / 0.8));
  return (
    <group position={position}>
      <RoundedBox args={[1.34, height, 1.18]} radius={0.04} smoothness={2} position={[0, height / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.78} />
      </RoundedBox>
      <mesh position={[0, height + 0.09, 0]} castShadow>
        <boxGeometry args={[1.46, 0.16, 1.3]} />
        <meshStandardMaterial color={roof} roughness={0.72} />
      </mesh>
      <group scale={[1 / 0.72, 1, 1]}>
        <Windows floors={floors} emissiveIntensity={windowEmissive} />
      </group>
      <mesh position={[0.33, height + 0.25, -0.19]} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.28, 16]} />
        <meshStandardMaterial color="#707d7d" roughness={0.45} metalness={0.42} />
      </mesh>
      <mesh position={[0, 0.28, 0.598]}>
        <boxGeometry args={[0.34, 0.56, 0.035]} />
        <meshStandardMaterial color="#27383e" roughness={0.5} />
      </mesh>
    </group>
  );
}

function StreetLamp({ position, emissiveIntensity }: { position: Point; emissiveIntensity: number }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.04, 1.44, 10]} />
        <meshStandardMaterial color="#233338" roughness={0.42} metalness={0.78} />
      </mesh>
      <mesh position={[0.14, 1.41, 0]} rotation={[0, 0, -0.25]} castShadow>
        <boxGeometry args={[0.34, 0.038, 0.05]} />
        <meshStandardMaterial color="#233338" roughness={0.42} metalness={0.78} />
      </mesh>
      <mesh position={[0.29, 1.35, 0]}>
        <boxGeometry args={[0.16, 0.04, 0.09]} />
        <meshStandardMaterial color="#ffe4aa" emissive="#f4b350" emissiveIntensity={emissiveIntensity} roughness={0.18} />
      </mesh>
    </group>
  );
}

const ASPHALT_NORMAL_SCALE = new THREE.Vector2(1.15, 1.15);

function CityStreet({ textures, anisotropy, lighting }: { textures: DrainageTextureLibrary; anisotropy: number; lighting: WibLightingPreset }) {
  const asphalt = useMemo(() => clonePbrSet(textures.asphalt, 3.2, 2.4, anisotropy), [anisotropy, textures.asphalt]);
  useEffect(() => () => disposePbrSet(asphalt), [asphalt]);

  const lamps: [number, number][] = [
    [-3.18, 3.8],
    [3.18, 3.8],
    [-3.18, -0.2],
    [3.18, -0.2],
    [-3.18, -4.1],
    [3.18, -4.1],
  ];

  return (
    <group name="wet-street-overpass">
      <mesh position={[0, 3.748, 0.5]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[8.8, 10.6]} />
        <meshStandardMaterial
          color="#7d8485"
          map={asphalt.map}
          normalMap={asphalt.normalMap}
          normalScale={ASPHALT_NORMAL_SCALE}
          roughnessMap={asphalt.roughnessMap}
          roughness={0.34}
          metalness={0.08}
          envMapIntensity={1.35}
        />
      </mesh>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[0, 3.758, -3.5 + i * 1.45]} receiveShadow>
          <boxGeometry args={[0.1, 0.015, 0.65]} />
          <meshStandardMaterial color="#c9c6b4" roughness={0.62} />
        </mesh>
      ))}
      <mesh position={[0, 3.92, 5.78]} castShadow receiveShadow>
        <boxGeometry args={[9.2, 0.34, 0.28]} />
        <meshStandardMaterial color="#737b74" roughness={0.78} />
      </mesh>
      <mesh position={[0, 4.35, 5.78]} castShadow>
        <boxGeometry args={[9.2, 0.08, 0.09]} />
        <meshStandardMaterial color="#46565a" roughness={0.42} metalness={0.75} />
      </mesh>
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} position={[-4.1 + i * 0.91, 4.18, 5.78]} castShadow>
          <boxGeometry args={[0.075, 0.42, 0.075]} />
          <meshStandardMaterial color="#3c4b4f" roughness={0.44} metalness={0.76} />
        </mesh>
      ))}
      <Building position={[-4.65, STREET, -3.8]} height={2.85} color="#7c7c71" roof="#4f433c" windowEmissive={lighting.windowEmissive * 0.5} />
      <Building position={[-4.65, STREET, -0.9]} height={1.9} color="#6d7c77" roof="#39494c" windowEmissive={lighting.windowEmissive * 0.5} />
      <Building position={[-4.65, STREET, 1.9]} height={2.35} color="#827167" roof="#5a453c" windowEmissive={lighting.windowEmissive * 0.5} />
      <Building position={[4.65, STREET, -4.0]} height={2.5} color="#77796e" roof="#56433b" windowEmissive={lighting.windowEmissive * 0.5} />
      <Building position={[4.65, STREET, -1.1]} height={3.25} color="#64747d" roof="#36464e" windowEmissive={lighting.windowEmissive * 0.5} />
      <Building position={[4.65, STREET, 1.8]} height={1.85} color="#737c75" roof="#485350" windowEmissive={lighting.windowEmissive * 0.5} />
      {lamps.map(([x, z]) => (
        <StreetLamp key={`${x}-${z}`} position={[x, STREET, z]} emissiveIntensity={lighting.lampEmissive} />
      ))}
    </group>
  );
}

export function UrbanDiorama({ textures, anisotropy, lighting }: { textures: DrainageTextureLibrary; anisotropy: number; lighting: WibLightingPreset }) {
  return (
    <group>
      <RiverBed textures={textures} anisotropy={anisotropy} lighting={lighting} />
      <BankBoulders textures={textures} anisotropy={anisotropy} />
      <OverhangingFerns />
      <ExitEnvironment textures={textures} anisotropy={anisotropy} lighting={lighting} />
      <CityStreet textures={textures} anisotropy={anisotropy} lighting={lighting} />
      <ChannelWater lighting={lighting} />
      <FlowingDebris />
    </group>
  );
}
