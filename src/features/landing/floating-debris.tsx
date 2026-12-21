"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DRAINAGE } from "./scene-contract";
import {
  DEBRIS_COUNTS,
  DEBRIS_KINDS,
  createDebrisSpecs,
  sampleDebrisPose,
  type DebrisKind,
  type DebrisSpec,
} from "./water/flow-field";

function leafGeometry() {
  const perimeter: [number, number, number][] = [
    [0, 0.002, -0.26],
    [0.032, 0.008, -0.21],
    [0.068, 0.005, -0.14],
    [0.092, 0.011, -0.05],
    [0.098, 0.007, 0.03],
    [0.084, 0.012, 0.11],
    [0.052, 0.009, 0.18],
    [0.022, 0.014, 0.235],
    [0, 0.018, 0.275],
    [-0.028, 0.012, 0.22],
    [-0.058, 0.008, 0.155],
    [-0.091, 0.013, 0.065],
    [-0.096, 0.006, -0.025],
    [-0.082, 0.01, -0.115],
    [-0.048, 0.006, -0.195],
  ];
  const positions = [0, 0.03, 0.0, ...perimeter.flat()];
  const uvs = [0.5, 0.5];
  for (const [x, , z] of perimeter) {
    uvs.push(0.5 + x * 4.5, 0.5 + z * 1.8);
  }
  const indices: number[] = [];
  for (let i = 0; i < perimeter.length; i += 1) {
    indices.push(0, ((i + 1) % perimeter.length) + 1, i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function paperGeometry() {
  const geometry = new THREE.PlaneGeometry(0.3, 0.42, 10, 12);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const crease =
      Math.sin(x * 32 + z * 24) * 0.014 +
      Math.cos(x * 16 - z * 21) * 0.009 +
      Math.max(0, Math.abs(x) - 0.09) * 0.22;
    positions.setY(i, crease);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function bagGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.16, -0.2);
  shape.bezierCurveTo(-0.205, -0.1, -0.135, 0.04, -0.155, 0.125);
  shape.lineTo(-0.145, 0.268);
  shape.quadraticCurveTo(-0.09, 0.295, -0.04, 0.258);
  shape.lineTo(-0.048, 0.128);
  shape.quadraticCurveTo(0, 0.098, 0.048, 0.128);
  shape.lineTo(0.04, 0.258);
  shape.quadraticCurveTo(0.09, 0.295, 0.145, 0.268);
  shape.lineTo(0.155, 0.125);
  shape.bezierCurveTo(0.135, 0.04, 0.205, -0.1, 0.16, -0.2);
  shape.quadraticCurveTo(0, -0.235, -0.16, -0.2);
  for (const x of [-0.092, 0.092]) {
    const handle = new THREE.Path();
    handle.absellipse(x, 0.202, 0.025, 0.047, 0, Math.PI * 2, true);
    shape.holes.push(handle);
  }
  const geometry = new THREE.ShapeGeometry(shape, 10);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    positions.setY(
      i,
      0.02 + Math.sin(x * 46 + z * 31) * 0.026 + Math.cos(z * 58 - x * 20) * 0.012,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

function bottleGeometry() {
  // Ribbed high-segment PET bottle with realistic shoulder, waist ribs, collar & cap.
  const profile = [
    [0.016, -0.232],
    [0.056, -0.226],
    [0.072, -0.204],
    [0.073, -0.165],
    [0.068, -0.148],
    [0.073, -0.132],
    [0.066, -0.092],
    [0.071, -0.052],
    [0.068, -0.032],
    [0.071, -0.01],
    [0.069, 0.048],
    [0.058, 0.088],
    [0.038, 0.125],
    [0.027, 0.148],
    [0.031, 0.155],
    [0.026, 0.162],
    [0.026, 0.192],
    [0.033, 0.196],
    [0.033, 0.224],
    [0.026, 0.231],
    [0.005, 0.232],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const geometry = new THREE.LatheGeometry(profile, 24);
  geometry.rotateX(Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function stickGeometry() {
  const stem = new THREE.CylinderGeometry(0.015, 0.029, 0.68, 12, 8);
  const sPos = stem.attributes.position;
  for (let i = 0; i < sPos.count; i += 1) {
    const y = sPos.getY(i);
    sPos.setX(i, sPos.getX(i) + Math.sin(y * 7.2) * 0.024);
    sPos.setZ(i, sPos.getZ(i) + Math.cos(y * 5.8) * 0.018);
  }
  stem.rotateX(Math.PI / 2);

  const forkA = new THREE.CylinderGeometry(0.008, 0.016, 0.26, 8, 2);
  forkA.rotateZ(-0.78);
  forkA.rotateX(Math.PI / 2);
  forkA.translate(0.072, 0.014, 0.11);

  const forkB = new THREE.CylinderGeometry(0.007, 0.012, 0.17, 7, 2);
  forkB.rotateZ(0.86);
  forkB.rotateX(Math.PI / 2);
  forkB.translate(-0.045, 0.01, -0.09);

  const merged = mergeGeometries([stem, forkA, forkB], false);
  stem.dispose();
  forkA.dispose();
  forkB.dispose();
  if (!merged) throw new Error("Unable to create pooled twig geometry");
  merged.computeVertexNormals();
  return merged;
}

function makeLeafTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#758c4d");
  grad.addColorStop(0.55, "#8da05a");
  grad.addColorStop(1, "#5c6c39");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "rgba(42, 54, 24, 0.45)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();
  ctx.lineWidth = 2;
  for (let y = 18; y < 245; y += 22) {
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.quadraticCurveTo(84, y - 8, 22, y - 28);
    ctx.moveTo(128, y);
    ctx.quadraticCurveTo(172, y - 8, 234, y - 28);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePaperTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#cfc8b5";
  ctx.fillRect(0, 0, 256, 256);
  // Damp brownish watermark stain around edges
  const stain = ctx.createRadialGradient(128, 128, 56, 128, 128, 165);
  stain.addColorStop(0, "rgba(182,174,154,0)");
  stain.addColorStop(1, "rgba(92,84,67,0.48)");
  ctx.fillStyle = stain;
  ctx.fillRect(0, 0, 256, 256);
  // Masthead and editorial columns
  ctx.fillStyle = "#484c47";
  ctx.fillRect(24, 24, 208, 18);
  ctx.fillStyle = "#626761";
  ctx.fillRect(24, 52, 128, 8);
  for (let y = 74; y < 228; y += 11) {
    ctx.fillRect(24, y, 92 - ((y * 7) % 18), 4);
    ctx.fillRect(138, y, 94 - ((y * 5) % 24), 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBottleTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  // Translucent clear plastic base
  ctx.fillStyle = "#d9e6e4";
  ctx.fillRect(0, 0, 128, 256);
  // Label wrapper band around mid section (V aligns along Lathe axis)
  ctx.fillStyle = "#227a8b";
  ctx.fillRect(0, 86, 128, 74);
  ctx.fillStyle = "#eef6f5";
  ctx.fillRect(0, 102, 128, 34);
  ctx.fillStyle = "#164e5c";
  ctx.fillRect(14, 112, 62, 10);
  // Mock barcode stripes
  ctx.fillStyle = "#2c3d42";
  for (let x = 92; x < 118; x += 4) {
    ctx.fillRect(x, 106, x % 8 === 0 ? 2 : 1, 24);
  }
  // Bottle cap top band
  ctx.fillStyle = "#1d5d8c";
  ctx.fillRect(0, 0, 128, 26);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBarkTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#4d3c2d";
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 64; i += 1) {
    const x = (i * 19) % 128;
    ctx.fillStyle = i % 2 === 0 ? "#3b2e23" : "#67513d";
    ctx.fillRect(x, 0, 2 + (i % 3), 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const INSTANCE_COLORS: Record<DebrisKind, string[]> = {
  leaf: ["#80955a", "#a38d4c", "#506e41", "#9b7843"],
  paper: ["#d8d3c2", "#c1c7be", "#cec4ae"],
  bag: ["#d0ded9", "#bccbc5", "#dbd4c1"],
  bottle: ["#c8e2de", "#bfdcc3", "#c4d7e3", "#ded7c2"],
  stick: ["#6b543f", "#80664a", "#4e3f30"],
};

function createResources() {
  const leafTex = makeLeafTexture();
  const paperTex = makePaperTexture();
  const bottleTex = makeBottleTexture();
  const barkTex = makeBarkTexture();

  const geometries: Record<DebrisKind, THREE.BufferGeometry> = {
    leaf: leafGeometry(),
    paper: paperGeometry(),
    bag: bagGeometry(),
    bottle: bottleGeometry(),
    stick: stickGeometry(),
  };

  const materials: Record<DebrisKind, THREE.Material> = {
    leaf: new THREE.MeshPhysicalMaterial({
      name: "Floating wet leaves",
      color: "#d4d8bc",
      map: leafTex,
      roughness: 0.42,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
      side: THREE.DoubleSide,
    }),
    paper: new THREE.MeshStandardMaterial({
      name: "Soaked printed paper",
      color: "#dfd9c8",
      map: paperTex,
      roughness: 0.72,
      side: THREE.DoubleSide,
    }),
    bag: new THREE.MeshPhysicalMaterial({
      name: "Crumpled wet plastic bags",
      color: "#dde6e1",
      roughness: 0.26,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    bottle: new THREE.MeshPhysicalMaterial({
      name: "Discarded labeled PET bottles",
      color: "#e6eeec",
      map: bottleTex,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.9,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      envMapIntensity: 1.35,
    }),
    stick: new THREE.MeshStandardMaterial({
      name: "Wet barked forked twigs",
      color: "#9a8267",
      map: barkTex,
      roughness: 0.78,
    }),
  };

  return { geometries, materials, textures: [leafTex, paperTex, bottleTex, barkTex] };
}

/** Fixed-capacity pooled refuse; transforms only change inside useFrame. */
export function FlowingDebris() {
  const resources = useMemo(() => createResources(), []);
  const specs = useMemo(() => createDebrisSpecs(), []);
  const batches = useMemo(
    () =>
      DEBRIS_KINDS.map((kind) => ({
        kind,
        specs: specs.filter((spec) => spec.kind === kind),
      })),
    [specs],
  );
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const helper = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    batches.forEach((batch, batchIndex) => {
      const mesh = meshes.current[batchIndex];
      if (!mesh) return;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const palette = INSTANCE_COLORS[batch.kind];
      batch.specs.forEach((spec, instanceIndex) => {
        color.set(palette[(spec.index + Math.floor(spec.shade * palette.length)) % palette.length]);
        color.offsetHSL(0, 0, (spec.shade - 0.5) * 0.065);
        mesh.setColorAt(instanceIndex, color);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }, [batches, color]);

  useEffect(
    () => () => {
      Object.values(resources.geometries).forEach((geometry) => geometry.dispose());
      Object.values(resources.materials).forEach((material) => material.dispose());
      resources.textures.forEach((tex) => tex.dispose());
    },
    [resources],
  );

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    batches.forEach((batch, batchIndex) => {
      const mesh = meshes.current[batchIndex];
      if (!mesh) return;
      batch.specs.forEach((spec: DebrisSpec, instanceIndex) => {
        const pose = sampleDebrisPose(spec, time);
        helper.position.set(pose.x, pose.y, pose.z);
        helper.rotation.set(pose.pitch, pose.yaw, pose.roll, "YXZ");
        helper.scale.setScalar(pose.scale);
        helper.updateMatrix();
        mesh.setMatrixAt(instanceIndex, helper.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  });

  return (
    <group
      name={`bounded-drain-refuse-${specs.length}`}
      userData={{ flowDirection: "+Z", waterY: DRAINAGE.waterY, grateZ: DRAINAGE.gateZ }}
    >
      {batches.map((batch, batchIndex) => (
        <instancedMesh
          key={batch.kind}
          name={`floating-${batch.kind}-instances`}
          ref={(mesh) => {
            meshes.current[batchIndex] = mesh;
          }}
          args={[
            resources.geometries[batch.kind],
            resources.materials[batch.kind],
            DEBRIS_COUNTS[batch.kind],
          ]}
          frustumCulled={false}
          castShadow={false}
          receiveShadow
          renderOrder={batch.kind === "bag" || batch.kind === "bottle" ? 2 : 0}
        />
      ))}
    </group>
  );
}
