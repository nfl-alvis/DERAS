"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ChannelWater } from "./channel-water";
import { FlowingDebris } from "./floating-debris";
import { DRAINAGE } from "./scene-contract";
import { mergeStaticParts, scaleGeometryUvs, type MergePart } from "./merge-helpers";
import type { DrainageTextureLibrary } from "./use-pbr-textures";
import type { WibLightingPreset } from "./wib-lighting";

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
  return scaleGeometryUvs(geo, 1.8, 1.8);
}

/** Canvas texture for the real-world Indonesian water-level staff gauge (Peilschaal). */
function makeStaffGaugeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e6e2d5";
  ctx.fillRect(0, 0, 128, 512);
  const grime = ctx.createLinearGradient(0, 320, 0, 512);
  grime.addColorStop(0, "rgba(48, 58, 42, 0)");
  grime.addColorStop(1, "rgba(48, 58, 42, 0.55)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, 320, 128, 192);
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
function RiverBed({ textures, lighting }: { textures: DrainageTextureLibrary; lighting: WibLightingPreset }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const causticScaleRef = useRef({ value: lighting.waterCausticScale });
  const bedScaleRef = useRef({ value: lighting.waterDepthScale });

  const geometry = useMemo(
    () => scaleGeometryUvs(new THREE.PlaneGeometry(14, 68, 12, 24), 4, 18),
    [],
  );

  const material = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      name: "Submerged caustic gravel bed",
      color: "#76756a",
      map: textures.riverBed.map,
      normalMap: textures.riverBed.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: textures.riverBed.roughnessMap,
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
            return pow(max(clamp((a * b + c * 0.35 + 1.0) * 0.45, 0.0, 1.0), 0.0001), 3.2);
          }
          `,
        )
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
          #include <color_fragment>
          float openGlow = clamp(smoothstep(-3.0, 7.0, vBedWorld.z) * 0.7 + smoothstep(-5.0, -14.0, vBedWorld.z) * 1.05 + 0.12, 0.0, 1.0);
          float bridgeShade = 1.0 - 0.58 * exp(-pow((vBedWorld.z + 24.5) / 3.4, 2.0));
          diffuseColor.rgb *= 0.58 * bridgeShade * mix(0.22, 1.0, uBedScale);
          if (uCausticScale > 0.05) {
            float c = bedPattern(vBedWorld.xz * 1.45 - vec2(0.0, uCausticTime * 0.45), uCausticTime);
            diffuseColor.rgb += vec3(0.16, 0.28, 0.28) * c * openGlow * bridgeShade * 0.85 * uCausticScale;
          }
          `,
        );
    };
    mat.customProgramCacheKey = () => "deras-riverbed-caustics-v4";
    return mat;
  }, [textures.riverBed]);

  useEffect(() => {
    causticScaleRef.current.value = lighting.waterCausticScale;
    bedScaleRef.current.value = lighting.waterDepthScale;
  }, [lighting.waterCausticScale, lighting.waterDepthScale]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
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
      geometry={geometry}
      material={material}
      receiveShadow
    />
  );
}

/** Realistic mossy wet bank boulders seated right at the waterline and around bridge piers. */
function BankBoulders({ textures }: { textures: DrainageTextureLibrary }) {
  const geoA = useMemo(() => createBoulderGeometry(1.7), []);
  const geoB = useMemo(() => createBoulderGeometry(5.3), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: "Wet mossy riverbank boulder",
        color: "#a2a997",
        map: textures.mossyRock.map,
        normalMap: textures.mossyRock.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: textures.mossyRock.roughnessMap,
        roughness: 0.56,
        envMapIntensity: 1.18,
      }),
    [textures.mossyRock],
  );

  const meshA = useRef<THREE.InstancedMesh>(null);
  const meshB = useRef<THREE.InstancedMesh>(null);

  const rocks = useMemo(() => {
    const rand = seededRandom(3321);
    const list: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; group: number }[] = [];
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

  const { rocksA, rocksB } = useMemo(
    () => ({
      rocksA: rocks.filter((r) => r.group === 0),
      rocksB: rocks.filter((r) => r.group === 1),
    }),
    [rocks],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const instA = meshA.current;
    if (instA) {
      for (let idx = 0; idx < rocksA.length; idx += 1) {
        const r = rocksA[idx];
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(((idx % 3) - 1) * 0.14, r.ry, (((idx + 1) % 3) - 1) * 0.12);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        instA.setMatrixAt(idx, dummy.matrix);
        const shade = 0.72 + (idx % 5) * 0.065;
        color.setRGB(shade, shade * 1.03, shade * 0.94);
        instA.setColorAt(idx, color);
      }
      instA.instanceMatrix.needsUpdate = true;
      if (instA.instanceColor) instA.instanceColor.needsUpdate = true;
      instA.computeBoundingSphere();
    }
    const instB = meshB.current;
    if (instB) {
      for (let idx = 0; idx < rocksB.length; idx += 1) {
        const r = rocksB[idx];
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(((idx % 3) - 1) * 0.14, r.ry, (((idx + 1) % 3) - 1) * 0.12);
        dummy.scale.set(r.sx, r.sy, r.sz);
        dummy.updateMatrix();
        instB.setMatrixAt(idx, dummy.matrix);
        const shade = 0.72 + (idx % 5) * 0.065;
        color.setRGB(shade, shade * 1.03, shade * 0.94);
        instB.setColorAt(idx, color);
      }
      instB.instanceMatrix.needsUpdate = true;
      if (instB.instanceColor) instB.instanceColor.needsUpdate = true;
      instB.computeBoundingSphere();
    }
  }, [rocksA, rocksB]);

  useEffect(
    () => () => {
      geoA.dispose();
      geoB.dispose();
      mat.dispose();
    },
    [geoA, geoB, mat],
  );

  return (
    <group name="mossy-bank-boulders">
      <instancedMesh
        ref={meshA}
        args={[geoA, mat, rocksA.length]}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={meshB}
        args={[geoB, mat, rocksB.length]}
        receiveShadow
        frustumCulled={false}
      />
    </group>
  );
}

/** GPU vertex-animated swaying tropical ferns/reeds (zero CPU loop or matrix upload per frame). */
function OverhangingFerns() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const timeUniform = useRef({ value: 0 });

  const blades = useMemo(() => {
    const rand = seededRandom(8181);
    const items: { x: number; y: number; z: number; rx: number; ry: number; s: number; phase: number }[] = [];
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
    const phases = new Float32Array(blades.length);
    const rys = new Float32Array(blades.length);
    for (let i = 0; i < blades.length; i += 1) {
      phases[i] = blades[i].phase;
      rys[i] = blades[i].ry;
    }
    geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 1));
    geo.setAttribute("aRy", new THREE.InstancedBufferAttribute(rys, 1));
    return geo;
  }, [blades]);

  const mat = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      name: "Wet tropical bank fern",
      color: "#3f6343",
      roughness: 0.44,
      side: THREE.DoubleSide,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFernTime = timeUniform.current;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          attribute float aPhase;
          attribute float aRy;
          uniform float uFernTime;
          vec3 deresFernSwayVec(vec3 v, float sway, float ry) {
            float cy = cos(ry); float sy = sin(ry);
            float cx = cos(sway); float sx = sin(sway);
            float cz = cos(sway * 0.5); float sz = sin(sway * 0.5);
            vec3 r = vec3(v.x * cz - v.y * sz, v.x * sz + v.y * cz, v.z);
            vec3 a = vec3(r.x * cy + r.z * sy, r.y, -r.x * sy + r.z * cy);
            vec3 b = vec3(a.x, a.y * cx - a.z * sx, a.y * sx + a.z * cx);
            return vec3(b.x * cy - b.z * sy, b.y, b.x * sy + b.z * cy);
          }
          `,
        )
        .replace(
          "#include <beginnormal_vertex>",
          /* glsl */ `
          #include <beginnormal_vertex>
          objectNormal = deresFernSwayVec(objectNormal, sin(uFernTime * 1.15 + aPhase) * 0.08, aRy);
          `,
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>
          transformed = deresFernSwayVec(transformed, sin(uFernTime * 1.15 + aPhase) * 0.08, aRy);
          `,
        );
    };
    material.customProgramCacheKey = () => "deras-fern-sway-gpu-v2";
    return material;
  }, []);

  useEffect(() => {
    const inst = meshRef.current;
    if (!inst) return;
    const dummy = new THREE.Object3D();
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
  }, [blades]);

  useFrame(({ clock }) => {
    timeUniform.current.value = clock.elapsedTime;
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
  ctx.strokeStyle = "#2b221a";
  ctx.lineWidth = 4;
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(size / 2, size / 2);
    ctx.lineTo(size / 2 + Math.cos(a) * 86, size / 2 + Math.sin(a) * 86);
    ctx.stroke();
  }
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

const TREE_SPECS: { pos: Point; scale: number; seed: number }[] = [
  { pos: [-7.4, 2.35, -17.2], scale: 0.96, seed: 11 },
  { pos: [7.6, 2.35, -16.8], scale: 1.05, seed: 23 },
  { pos: [-8.2, 2.45, -22.2], scale: 1.22, seed: 37 },
  { pos: [8.1, 2.45, -29.0], scale: 1.28, seed: 41 },
  { pos: [-6.8, 2.4, -30.5], scale: 1.32, seed: 53 },
  { pos: [-2.8, 2.2, -37.2], scale: 1.45, seed: 67 },
  { pos: [4.2, 2.25, -36.5], scale: 1.4, seed: 79 },
];

/** Builds merged trunk+limb and foliage-card geometries across all 7 trees (161 -> 2 draw calls). */
function buildMergedTrees() {
  const barkParts: MergePart[] = [];
  const leafParts: MergePart[] = [];
  const centers: Point[] = [
    [0, 4.4, 0],
    [-1.05, 3.85, 0.42],
    [1.0, 4.0, -0.4],
    [0.25, 5.0, 0.35],
    [-0.45, 4.15, -0.85],
  ];

  for (const tree of TREE_SPECS) {
    const [tx, ty, tz] = tree.pos;
    const sc = tree.scale;
    barkParts.push(
      {
        geometry: new THREE.CylinderGeometry(0.14, 0.28, 3.8, 10),
        position: [tx, ty + 1.85 * sc, tz],
        rotation: [0.04, tree.seed * 0.8, 0.05],
        scale: [sc, sc, sc],
      },
      {
        geometry: new THREE.CylinderGeometry(0.06, 0.12, 1.9, 8),
        position: [tx - 0.48 * sc, ty + 3.25 * sc, tz + 0.22 * sc],
        rotation: [0.25, 0, 0.62],
        scale: [sc, sc, sc],
      },
      {
        geometry: new THREE.CylinderGeometry(0.06, 0.12, 1.8, 8),
        position: [tx + 0.52 * sc, ty + 3.35 * sc, tz - 0.18 * sc],
        rotation: [-0.2, 0, -0.58],
        scale: [sc, sc, sc],
      },
    );

    const rand = seededRandom(Math.floor(tree.seed * 997));
    for (const [cx, cy, cz] of centers) {
      for (let k = 0; k < 4; k += 1) {
        const lx = cx + (rand() - 0.5) * 0.75;
        const ly = cy + (rand() - 0.5) * 0.65;
        const lz = cz + (rand() - 0.5) * 0.75;
        const rx = (rand() - 0.5) * 0.85;
        const ry = (k / 4) * Math.PI + rand() * 0.6;
        const rz = (rand() - 0.5) * 0.65;
        const cardScale = 2.15 + rand() * 0.95;
        leafParts.push({
          geometry: new THREE.PlaneGeometry(cardScale, cardScale * 0.88),
          position: [tx + lx * sc, ty + ly * sc, tz + lz * sc],
          rotation: [rx, ry, rz],
          scale: [sc, sc, sc],
        });
      }
    }
  }

  return {
    bark: mergeStaticParts(barkParts, "riverside-trees-bark"),
    foliage: mergeStaticParts(leafParts, "riverside-trees-foliage"),
  };
}

/** Detailed civil-engineering steel Warren-truss bridge batched per material (zero texture clones). */
function ExitTrussBridge({
  textures,
  lighting,
}: {
  textures: DrainageTextureLibrary;
  lighting: WibLightingPreset;
}) {
  const lampBulbRef = useRef<THREE.Mesh>(null);
  const lampGlowRef = useRef<THREE.Mesh>(null);
  const mats = useMemo(() => {
    const pier = new THREE.MeshStandardMaterial({
      name: "Concrete bridge abutment pier",
      color: "#888c82",
      map: textures.concrete.map,
      normalMap: textures.concrete.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: textures.concrete.roughnessMap,
      roughness: 0.74,
    });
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
        map: textures.rustyMetal.map,
        normalMap: textures.rustyMetal.normalMap,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: textures.rustyMetal.roughnessMap,
        roughness: 0.64,
        metalnessMap: textures.rustyMetal.metalnessMap,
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
        map: textures.mossyPlaster.map,
        normalMap: textures.mossyPlaster.normalMap,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughnessMap: textures.mossyPlaster.roughnessMap,
        roughness: 0.26,
        metalness: 0.05,
      }),
      deck: new THREE.MeshStandardMaterial({
        name: "Wet concrete bridge deck",
        color: "#626965",
        map: textures.concrete.map,
        normalMap: textures.concrete.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: textures.concrete.roughnessMap,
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
        emissiveIntensity: 0.1,
        roughness: 0.15,
      }),
      lampGlow: new THREE.MeshBasicMaterial({
        color: "#f5bd60",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    };
  }, [textures]);

  useEffect(() => {
    if (lampBulbRef.current?.material instanceof THREE.MeshStandardMaterial) {
      lampBulbRef.current.material.emissiveIntensity = lighting.lampEmissive;
    }
    if (lampGlowRef.current?.material instanceof THREE.MeshBasicMaterial) {
      lampGlowRef.current.material.opacity = lighting.lampGlowOpacity;
    }
  }, [lighting.lampEmissive, lighting.lampGlowOpacity]);

  const geometries = useMemo(() => {
    const bayCount = 6;
    const span = 10.8;
    const bayWidth = span / bayCount;
    const deckY = 1.65;
    const trussH = 1.85;

    const pierBaseParts: MergePart[] = [];
    const pierCastParts: MergePart[] = [];
    const pierPlainParts: MergePart[] = [];
    const deckCastParts: MergePart[] = [];
    const deckPlainParts: MergePart[] = [];
    const darkSteelParts: MergePart[] = [];
    const steelParts: MergePart[] = [];
    const lampBulbParts: MergePart[] = [];
    const lampGlowParts: MergePart[] = [];

    for (const side of [-1, 1]) {
      const bx = side * 4.7;
      pierBaseParts.push({
        geometry: new THREE.BoxGeometry(2.8, 1.9, 3.3),
        position: [bx + side * 0.15, -1.05, 0],
        repeat: [2.2, 1.4],
      });
      pierCastParts.push({
        geometry: new THREE.BoxGeometry(3.1, 2.7, 3.0),
        position: [bx + side * 0.45, 0.78, 0],
        repeat: [2.6, 1.8],
      });
      deckPlainParts.push({
        geometry: new THREE.BoxGeometry(3.2, 0.26, 3.35),
        position: [bx + side * 0.2, 1.5, 0],
        repeat: [2.6, 1.8],
      });
      pierPlainParts.push({
        geometry: new THREE.BoxGeometry(1.9, 1.3, 2.7),
        position: [bx + side * 0.85, 2.48, 0],
        repeat: [2.6, 1.8],
      });
      for (const dz of [-0.85, 0.85]) {
        darkSteelParts.push({
          geometry: new THREE.BoxGeometry(0.42, 0.16, 0.36),
          position: [bx + side * -0.45, 1.64, dz],
        });
      }
    }

    deckCastParts.push({
      geometry: new THREE.BoxGeometry(14.8, 0.28, 2.35),
      position: [0, deckY + 0.14, 0],
      repeat: [2.6, 1.8],
    });
    for (const dz of [-1.12, 1.12]) {
      pierPlainParts.push({
        geometry: new THREE.BoxGeometry(14.8, 0.2, 0.2),
        position: [0, deckY + 0.36, dz],
        repeat: [2.6, 1.8],
      });
    }

    for (const dz of [-0.88, 0.88]) {
      const gy = deckY - 0.22;
      darkSteelParts.push(
        { geometry: new THREE.BoxGeometry(14.4, 0.44, 0.12), position: [0, gy, dz] },
        { geometry: new THREE.BoxGeometry(14.4, 0.08, 0.3), position: [0, gy - 0.22, dz] },
      );
      for (let i = 0; i < 13; i += 1) {
        steelParts.push({
          geometry: new THREE.BoxGeometry(0.06, 0.42, 0.26),
          position: [-6 + i * 1.0, gy, dz],
          repeat: [2.4, 0.8],
        });
      }
    }

    for (let i = 0; i < 7; i += 1) {
      darkSteelParts.push({
        geometry: new THREE.BoxGeometry(0.14, 0.3, 1.9),
        position: [-span / 2 + i * bayWidth, deckY - 0.24, 0],
      });
    }

    const pipeY = deckY - 0.68;
    darkSteelParts.push({
      geometry: new THREE.CylinderGeometry(0.11, 0.11, 14.8, 14),
      position: [0, pipeY - 0.06, -0.07],
      rotation: [0, 0, Math.PI / 2],
    });
    for (const px of [-4.2, -1.8, 0.6, 3.0]) {
      steelParts.push({
        geometry: new THREE.CylinderGeometry(0.26, 0.26, 0.1, 20),
        position: [px, pipeY, 0.35],
        rotation: [0, 0, Math.PI / 2],
        repeat: [2.4, 0.8],
      });
      darkSteelParts.push({
        geometry: new THREE.BoxGeometry(0.06, 0.6, 0.48),
        position: [px, pipeY + 0.36, 0.35],
      });
    }

    for (const dz of [-1.08, 1.08]) {
      const ty = deckY + 0.3;
      steelParts.push(
        { geometry: new THREE.BoxGeometry(span + 0.3, 0.14, 0.16), position: [0, ty + trussH, dz], repeat: [2.4, 0.8] },
        { geometry: new THREE.BoxGeometry(span + 0.3, 0.12, 0.16), position: [0, ty, dz], repeat: [2.4, 0.8] },
      );
      darkSteelParts.push({
        geometry: new THREE.BoxGeometry(span + 0.2, 0.06, 0.08),
        position: [0, ty + 0.92, dz],
      });
      for (let i = 0; i <= bayCount; i += 1) {
        const x = -span / 2 + i * bayWidth;
        steelParts.push({
          geometry: new THREE.BoxGeometry(0.11, trussH, 0.13),
          position: [x, ty + trussH / 2, dz],
          repeat: [2.4, 0.8],
        });
        darkSteelParts.push({
          geometry: new THREE.BoxGeometry(0.26, 0.24, 0.19),
          position: [x, ty + trussH, dz],
        });
      }
      const diagLen = Math.hypot(bayWidth, trussH);
      for (let i = 0; i < bayCount; i += 1) {
        const xCenter = -span / 2 + (i + 0.5) * bayWidth;
        const angle = Math.atan2(trussH, bayWidth) * (i % 2 === 0 ? 1 : -1);
        steelParts.push({
          geometry: new THREE.BoxGeometry(diagLen, 0.095, 0.1),
          position: [xCenter, ty + trussH / 2, dz],
          rotation: [0, 0, angle],
          repeat: [2.4, 0.8],
        });
      }
    }

    for (const x of [-3.6, -1.8, 0, 1.8, 3.6]) {
      darkSteelParts.push({
        geometry: new THREE.BoxGeometry(0.11, 0.11, 2.28),
        position: [x, deckY + 0.3 + trussH, 0],
      });
    }

    const lampBaseY = deckY + 0.3 + trussH;
    for (const lx of [-2.8, 2.8]) {
      darkSteelParts.push(
        { geometry: new THREE.CylinderGeometry(0.032, 0.045, 1.3, 10), position: [lx, lampBaseY + 0.65, 1.08] },
        { geometry: new THREE.BoxGeometry(0.08, 0.06, 0.62), position: [lx, lampBaseY + 1.28, 1.36], rotation: [0.18, 0, 0] },
      );
      lampBulbParts.push({
        geometry: new THREE.BoxGeometry(0.24, 0.055, 0.18),
        position: [lx, lampBaseY + 1.21, 1.62],
      });
      lampGlowParts.push({
        geometry: new THREE.SphereGeometry(0.48, 12, 10),
        position: [lx, lampBaseY + 1.15, 1.62],
      });
    }

    const pipe = new THREE.CylinderGeometry(0.21, 0.21, 14.8, 20);
    pipe.rotateZ(Math.PI / 2);
    pipe.translate(0, pipeY, 0.35);

    return {
      pierBase: mergeStaticParts(pierBaseParts, "bridge-pier-base"),
      pierCast: mergeStaticParts(pierCastParts, "bridge-pier-cast"),
      pierPlain: mergeStaticParts(pierPlainParts, "bridge-pier-plain"),
      deckCast: mergeStaticParts(deckCastParts, "bridge-deck-cast"),
      deckPlain: mergeStaticParts(deckPlainParts, "bridge-deck-plain"),
      darkSteel: mergeStaticParts(darkSteelParts, "bridge-dark-steel"),
      steel: mergeStaticParts(steelParts, "bridge-steel"),
      pipe,
      lampBulb: mergeStaticParts(lampBulbParts, "bridge-lamp-bulbs"),
      lampGlow: mergeStaticParts(lampGlowParts, "bridge-lamp-glows"),
    };
  }, []);

  useEffect(() => () => Object.values(geometries).forEach((g) => g.dispose()), [geometries]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  return (
    <group name="exit-truss-bridge" position={[0, 0, -24.5]}>
      <mesh geometry={geometries.pierBase} material={mats.pierBase} castShadow receiveShadow />
      <mesh geometry={geometries.pierCast} material={mats.pier} castShadow receiveShadow />
      <mesh geometry={geometries.pierPlain} material={mats.pier} receiveShadow />
      <mesh geometry={geometries.deckCast} material={mats.deck} castShadow receiveShadow />
      <mesh geometry={geometries.deckPlain} material={mats.deck} receiveShadow />
      <mesh geometry={geometries.darkSteel} material={mats.darkSteel} />
      <mesh geometry={geometries.steel} material={mats.steel} />
      <mesh geometry={geometries.pipe} material={mats.pipe} />
      <mesh ref={lampBulbRef} geometry={geometries.lampBulb} material={mats.lampBulb} />
      <mesh ref={lampGlowRef} geometry={geometries.lampGlow} material={mats.lampGlow} visible={lighting.lampGlowOpacity > 0} />
    </group>
  );
}

/** Exit riverbank stone revetments, maintenance stairs, staff gauge, batched trees & skyline. */
function ExitEnvironment({
  textures,
  lighting,
}: {
  textures: DrainageTextureLibrary;
  lighting: WibLightingPreset;
}) {
  const litWindowRef = useRef<THREE.Mesh>(null);
  const foamRef = useRef<THREE.Mesh>(null);
  const gaugeTex = useMemo(() => makeStaffGaugeTexture(), []);
  const foliageTex = useMemo(() => makeFoliageCardTexture(), []);

  const mats = useMemo(
    () => ({
      bank: new THREE.MeshStandardMaterial({
        name: "Wet mossy stone riverbank wall",
        color: "#989e90",
        map: textures.mossyStone.map,
        normalMap: textures.mossyStone.normalMap,
        normalScale: new THREE.Vector2(1.45, 1.45),
        roughnessMap: textures.mossyStone.roughnessMap,
        roughness: 0.64,
      }),
      concrete: new THREE.MeshStandardMaterial({
        name: "Embankment walkway concrete",
        color: "#767b74",
        map: textures.concrete.map,
        normalMap: textures.concrete.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: textures.concrete.roughnessMap,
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
        emissiveIntensity: 0.06,
        roughness: 0.3,
      }),
      dischargeFoam: new THREE.MeshBasicMaterial({
        color: "#cfdcd9",
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    }),
    [foliageTex, gaugeTex, textures],
  );

  useEffect(() => {
    if (litWindowRef.current?.material instanceof THREE.MeshStandardMaterial) {
      litWindowRef.current.material.emissiveIntensity = lighting.windowEmissive;
    }
    if (foamRef.current?.material instanceof THREE.MeshBasicMaterial) {
      foamRef.current.material.color.set(
        lighting.period === "malam" ? "#1d2c34" : lighting.period === "sore" ? "#7e6f6b" : "#cfdcd9",
      );
      foamRef.current.material.opacity =
        lighting.period === "malam" ? 0.14 : lighting.period === "sore" ? 0.22 : 0.32;
    }
  }, [lighting.period, lighting.windowEmissive]);

  const geometries = useMemo(() => {
    const bankReceiveParts: MergePart[] = [];
    const concreteParts: MergePart[] = [];
    const steelParts: MergePart[] = [];
    const skylineParts: MergePart[] = [];
    const windowParts: MergePart[] = [];

    for (const side of [-1, 1]) {
      bankReceiveParts.push(
        {
          geometry: new THREE.BoxGeometry(2.3, 5.1, 32),
          position: [side * 5.35, 0.35, -26.5],
          rotation: [0, side * 0.04, side * -0.32],
          repeat: [6, 2.4],
        },
        {
          geometry: new THREE.BoxGeometry(1.8, 0.85, 13.0),
          position: [side * 4.35, -1.35, -18.2],
          repeat: [6, 2.4],
        },
      );
      concreteParts.push(
        {
          geometry: new THREE.BoxGeometry(2.2, 0.34, 13.0),
          position: [side * 4.55, -0.82, -18.2],
          repeat: [2.8, 1.2],
        },
        {
          geometry: new THREE.BoxGeometry(1.8, 0.36, 32),
          position: [side * 6.25, 2.58, -26.5],
          repeat: [2.8, 1.2],
        },
      );
      for (let idx = 0; idx < 10; idx += 1) {
        steelParts.push({
          geometry: new THREE.BoxGeometry(0.075, 0.92, 0.075),
          position: [side * 5.55, 3.1, -13.5 - idx * 2.8],
        });
      }
      steelParts.push(
        { geometry: new THREE.BoxGeometry(0.07, 0.065, 26), position: [side * 5.55, 3.52, -26.1] },
        { geometry: new THREE.BoxGeometry(0.055, 0.05, 26), position: [side * 5.55, 3.08, -26.1] },
        {
          geometry: new THREE.CylinderGeometry(0.26, 0.26, 0.65, 18),
          position: [side * 4.35, -0.35, -18.8],
          rotation: [0, 0, Math.PI / 2],
        },
      );
    }

    for (let i = 0; i < 10; i += 1) {
      concreteParts.push({
        geometry: new THREE.BoxGeometry(0.92, 0.24, 0.44),
        position: [4.85 + 0.35 - i * 0.04, 1.3 - i * 0.22, -17.5 - i * 0.42],
        repeat: [2.8, 1.2],
      });
    }

    steelParts.push({
      geometry: new THREE.BoxGeometry(0.36, 2.55, 0.06),
      position: [-3.38, -0.35, -12.68],
      rotation: [0, 0.36, 0],
    });

    const buildings = [
      { x: -12, w: 6.5, h: 9.5 },
      { x: -5.2, w: 5.5, h: 11.2 },
      { x: 1.4, w: 6.8, h: 8.8 },
      { x: 8.6, w: 5.8, h: 10.6 },
      { x: 14.5, w: 6.2, h: 9.0 },
    ];
    buildings.forEach((b, i) => {
      const cy = -0.5 + b.h / 2 - 2.2;
      const cz = -44 - (i % 2) * 3.5;
      skylineParts.push({
        geometry: new THREE.BoxGeometry(b.w, b.h, 4.5),
        position: [b.x, cy, cz],
      });
      [0.6, 1.9, 3.2].forEach((wy, wi) => {
        windowParts.push({
          geometry: new THREE.PlaneGeometry(0.42, 0.34),
          position: [b.x + (wi - 1) * 1.4, cy + wy - 0.2, cz + 2.28],
        });
      });
    });

    const berm = scaleGeometryUvs(new THREE.BoxGeometry(48, 4.4, 2.2), 6, 2.4);
    const trees = buildMergedTrees();

    return {
      bankReceive: mergeStaticParts(bankReceiveParts, "exit-bank-receive"),
      bankBerm: berm,
      concrete: mergeStaticParts(concreteParts, "exit-concrete"),
      steel: mergeStaticParts(steelParts, "exit-steel"),
      treesBark: trees.bark,
      treesFoliage: trees.foliage,
      skyline: mergeStaticParts(skylineParts, "exit-skyline"),
      windows: mergeStaticParts(windowParts, "exit-skyline-windows"),
    };
  }, []);

  useEffect(() => () => Object.values(geometries).forEach((g) => g.dispose()), [geometries]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useEffect(() => () => gaugeTex.dispose(), [gaugeTex]);
  useEffect(() => () => foliageTex.dispose(), [foliageTex]);

  return (
    <group name="exit-river-environment">
      <mesh geometry={geometries.bankReceive} material={mats.bank} receiveShadow />
      <mesh geometry={geometries.concrete} material={mats.concrete} receiveShadow />
      <mesh geometry={geometries.steel} material={mats.steel} />

      {/* Authentic Indonesian Peilschaal water-level staff gauge mounted on left exit wing wall */}
      <group position={[-3.38, -0.35, -12.68]} rotation={[0, 0.36, 0]}>
        <mesh position={[0, 0, 0.036]} material={mats.gauge}>
          <planeGeometry args={[0.28, 2.42]} />
        </mesh>
      </group>

      {/* Subtle turbulent foam discharge ribbon right outside culvert exit mouth */}
      <mesh ref={foamRef} position={[0, DRAINAGE.waterY + 0.015, -13.1]} rotation={[-Math.PI / 2, 0, 0]} material={mats.dischargeFoam} renderOrder={2}>
        <planeGeometry args={[5.8, 1.8]} />
      </mesh>

      <ExitTrussBridge textures={textures} lighting={lighting} />

      <mesh geometry={geometries.treesBark} material={mats.bark} castShadow />
      <mesh geometry={geometries.treesFoliage} material={mats.foliageCard} />

      <mesh position={[0, -0.85, -39.2]} geometry={geometries.bankBerm} material={mats.bank} />
      <mesh position={[0, 1.55, -40.2]} material={mats.leafDark}>
        <boxGeometry args={[52, 2.4, 3.0]} />
      </mesh>
      <mesh geometry={geometries.skyline} material={mats.horizonCity} />
      <mesh ref={litWindowRef} geometry={geometries.windows} material={mats.litWindow} />
    </group>
  );
}

const STREET_BUILDINGS: { position: Point; height: number; color: string; roof: string }[] = [
  { position: [-4.65, STREET, -3.8], height: 2.85, color: "#7c7c71", roof: "#4f433c" },
  { position: [-4.65, STREET, -0.9], height: 1.9, color: "#6d7c77", roof: "#39494c" },
  { position: [-4.65, STREET, 1.9], height: 2.35, color: "#827167", roof: "#5a453c" },
  { position: [4.65, STREET, -4.0], height: 2.5, color: "#77796e", roof: "#56433b" },
  { position: [4.65, STREET, -1.1], height: 3.25, color: "#64747d", roof: "#36464e" },
  { position: [4.65, STREET, 1.8], height: 1.85, color: "#737c75", roof: "#485350" },
];

const STREET_LAMPS: [number, number][] = [
  [-3.18, 3.8],
  [3.18, 3.8],
  [-3.18, -0.2],
  [3.18, -0.2],
  [-3.18, -4.1],
  [3.18, -4.1],
];

const ASPHALT_NORMAL_SCALE = new THREE.Vector2(1.15, 1.15);

/** Batched street-level shophouses, asphalt road, parapet, lamps, and unified window instances. */
function CityStreet({ textures, lighting }: { textures: DrainageTextureLibrary; lighting: WibLightingPreset }) {
  const lampBulbRef = useRef<THREE.Mesh>(null);
  const litWindowRef = useRef<THREE.InstancedMesh>(null);
  const unlitWindowRef = useRef<THREE.InstancedMesh>(null);

  const { litWindows, unlitWindows } = useMemo(() => {
    const lit: { pos: Point; ry: number }[] = [];
    const unlit: { pos: Point; ry: number }[] = [];
    for (const b of STREET_BUILDINGS) {
      const floors = Math.max(2, Math.round(b.height / 0.8));
      let localIndex = 0;
      for (let floor = 0; floor < floors; floor += 1) {
        for (const x of [-0.28, 0.28]) {
          for (const side of [0, 1]) {
            const item = {
              pos: [
                b.position[0] + (x * 1.25) / 0.72,
                b.position[1] + 0.56 + floor * 0.66,
                b.position[2] + (side ? -0.585 : 0.585),
              ] as Point,
              ry: side ? Math.PI : 0,
            };
            if ((localIndex + floor) % 3 === 0) lit.push(item);
            else unlit.push(item);
            localIndex += 1;
          }
        }
      }
    }
    return { litWindows: lit, unlitWindows: unlit };
  }, []);

  const mats = useMemo(
    () => ({
      asphalt: new THREE.MeshStandardMaterial({
        color: "#7d8485",
        map: textures.asphalt.map,
        normalMap: textures.asphalt.normalMap,
        normalScale: ASPHALT_NORMAL_SCALE,
        roughnessMap: textures.asphalt.roughnessMap,
        roughness: 0.34,
        metalness: 0.08,
        envMapIntensity: 1.35,
      }),
      dashes: new THREE.MeshStandardMaterial({ color: "#c9c6b4", roughness: 0.62 }),
      parapet: new THREE.MeshStandardMaterial({ color: "#737b74", roughness: 0.78 }),
      rail: new THREE.MeshStandardMaterial({ color: "#46565a", roughness: 0.42, metalness: 0.75 }),
      post: new THREE.MeshStandardMaterial({ color: "#3c4b4f", roughness: 0.44, metalness: 0.76 }),
      body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
      tank: new THREE.MeshStandardMaterial({ color: "#707d7d", roughness: 0.45, metalness: 0.42 }),
      door: new THREE.MeshStandardMaterial({ color: "#27383e", roughness: 0.5 }),
      lampPole: new THREE.MeshStandardMaterial({ color: "#233338", roughness: 0.42, metalness: 0.78 }),
      lampBulb: new THREE.MeshStandardMaterial({
        color: "#ffe4aa",
        emissive: "#f4b350",
        emissiveIntensity: 0.1,
        roughness: 0.18,
      }),
      litWindow: new THREE.MeshStandardMaterial({
        color: "#f2cc8f",
        emissive: "#e5a94e",
        emissiveIntensity: 0.03,
        roughness: 0.18,
        metalness: 0.55,
      }),
      unlitWindow: new THREE.MeshStandardMaterial({
        color: "#3a5562",
        roughness: 0.2,
        metalness: 0.65,
      }),
    }),
    [textures.asphalt],
  );

  useEffect(() => {
    if (lampBulbRef.current?.material instanceof THREE.MeshStandardMaterial) {
      lampBulbRef.current.material.emissiveIntensity = lighting.lampEmissive;
    }
    if (litWindowRef.current?.material instanceof THREE.MeshStandardMaterial) {
      litWindowRef.current.material.emissiveIntensity = lighting.windowEmissive * 0.5;
    }
  }, [lighting.lampEmissive, lighting.windowEmissive]);

  const geometries = useMemo(() => {
    const road = scaleGeometryUvs(new THREE.PlaneGeometry(8.8, 10.6), 3.2, 2.4);
    const dashParts: MergePart[] = Array.from({ length: 6 }, (_, i) => ({
      geometry: new THREE.BoxGeometry(0.1, 0.015, 0.65),
      position: [0, 3.758, -3.5 + i * 1.45] as Point,
    }));
    const postParts: MergePart[] = Array.from({ length: 10 }, (_, i) => ({
      geometry: new THREE.BoxGeometry(0.075, 0.42, 0.075),
      position: [-4.1 + i * 0.91, 4.18, 5.78] as Point,
    }));

    const bodyParts: MergePart[] = [];
    const roofParts: MergePart[] = [];
    const tankParts: MergePart[] = [];
    const doorParts: MergePart[] = [];

    for (const b of STREET_BUILDINGS) {
      const [bx, by, bz] = b.position;
      bodyParts.push({
        geometry: new RoundedBoxGeometry(1.34, b.height, 1.18, 2, 0.04),
        position: [bx, by + b.height / 2, bz],
        color: b.color,
      });
      roofParts.push({
        geometry: new THREE.BoxGeometry(1.46, 0.16, 1.3),
        position: [bx, by + b.height + 0.09, bz],
        color: b.roof,
      });
      tankParts.push({
        geometry: new THREE.CylinderGeometry(0.2, 0.2, 0.28, 16),
        position: [bx + 0.33, by + b.height + 0.25, bz - 0.19],
      });
      doorParts.push({
        geometry: new THREE.BoxGeometry(0.34, 0.56, 0.035),
        position: [bx, by + 0.28, bz + 0.598],
      });
    }

    const lampPoleParts: MergePart[] = [];
    const lampBulbParts: MergePart[] = [];
    for (const [x, z] of STREET_LAMPS) {
      const armDir = x < 0 ? 1 : -1;
      lampPoleParts.push(
        { geometry: new THREE.CylinderGeometry(0.025, 0.04, 1.44, 10), position: [x, STREET + 0.72, z] },
        { geometry: new THREE.BoxGeometry(0.34, 0.038, 0.05), position: [x + armDir * 0.14, STREET + 1.41, z], rotation: [0, 0, armDir * -0.25] },
      );
      lampBulbParts.push({
        geometry: new THREE.BoxGeometry(0.16, 0.04, 0.09),
        position: [x + armDir * 0.29, STREET + 1.35, z],
      });
    }

    return {
      road,
      dashes: mergeStaticParts(dashParts, "street-dashes"),
      posts: mergeStaticParts(postParts, "street-posts"),
      bodies: mergeStaticParts(bodyParts, "street-buildings"),
      roofs: mergeStaticParts(roofParts, "street-roofs"),
      tanks: mergeStaticParts(tankParts, "street-tanks"),
      doors: mergeStaticParts(doorParts, "street-doors"),
      lampPoles: mergeStaticParts(lampPoleParts, "street-lamp-poles"),
      lampBulbs: mergeStaticParts(lampBulbParts, "street-lamp-bulbs"),
      windowBox: new THREE.BoxGeometry(0.29, 0.4, 0.025),
    };
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const litInst = litWindowRef.current;
    if (litInst) {
      for (let idx = 0; idx < litWindows.length; idx += 1) {
        const w = litWindows[idx];
        dummy.position.set(w.pos[0], w.pos[1], w.pos[2]);
        dummy.rotation.set(0, w.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        litInst.setMatrixAt(idx, dummy.matrix);
      }
      litInst.instanceMatrix.needsUpdate = true;
    }
    const unlitInst = unlitWindowRef.current;
    if (unlitInst) {
      for (let idx = 0; idx < unlitWindows.length; idx += 1) {
        const w = unlitWindows[idx];
        dummy.position.set(w.pos[0], w.pos[1], w.pos[2]);
        dummy.rotation.set(0, w.ry, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        unlitInst.setMatrixAt(idx, dummy.matrix);
      }
      unlitInst.instanceMatrix.needsUpdate = true;
    }
  }, [litWindows, unlitWindows]);

  useEffect(() => () => Object.values(geometries).forEach((g) => g.dispose()), [geometries]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  return (
    <group name="wet-street-overpass">
      <mesh position={[0, 3.748, 0.5]} rotation={[-Math.PI / 2, 0, 0]} geometry={geometries.road} material={mats.asphalt} receiveShadow />
      <mesh geometry={geometries.dashes} material={mats.dashes} receiveShadow />
      <mesh position={[0, 3.92, 5.78]} castShadow receiveShadow material={mats.parapet}>
        <boxGeometry args={[9.2, 0.34, 0.28]} />
      </mesh>
      <mesh position={[0, 4.35, 5.78]} castShadow material={mats.rail}>
        <boxGeometry args={[9.2, 0.08, 0.09]} />
      </mesh>
      <mesh geometry={geometries.posts} material={mats.post} castShadow />
      <mesh geometry={geometries.bodies} material={mats.body} castShadow receiveShadow />
      <mesh geometry={geometries.roofs} material={mats.roof} castShadow />
      <mesh geometry={geometries.tanks} material={mats.tank} castShadow />
      <mesh geometry={geometries.doors} material={mats.door} />
      <mesh geometry={geometries.lampPoles} material={mats.lampPole} castShadow />
      <mesh ref={lampBulbRef} geometry={geometries.lampBulbs} material={mats.lampBulb} />
      <instancedMesh ref={litWindowRef} args={[geometries.windowBox, mats.litWindow, litWindows.length]} frustumCulled={false} />
      <instancedMesh ref={unlitWindowRef} args={[geometries.windowBox, mats.unlitWindow, unlitWindows.length]} frustumCulled={false} />
    </group>
  );
}

export function UrbanDiorama({ textures, lighting }: { textures: DrainageTextureLibrary; lighting: WibLightingPreset }) {
  return (
    <group>
      <RiverBed textures={textures} lighting={lighting} />
      <BankBoulders textures={textures} />
      <OverhangingFerns />
      <ExitEnvironment textures={textures} lighting={lighting} />
      <CityStreet textures={textures} lighting={lighting} />
      <ChannelWater lighting={lighting} />
      <FlowingDebris />
    </group>
  );
}
