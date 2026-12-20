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
    [0, 0, -0.235], [0.038, 0.005, -0.174], [0.081, 0.003, -0.09],
    [0.092, 0.006, 0.012], [0.071, 0.004, 0.107], [0.035, 0.008, 0.191],
    [0, 0.011, 0.245], [-0.048, 0.005, 0.16], [-0.087, 0.007, 0.045],
    [-0.078, 0.003, -0.063], [-0.045, 0.006, -0.151],
  ];
  const positions = [0, 0.025, 0.005, ...perimeter.flat()];
  const indices: number[] = [];
  for (let index = 0; index < perimeter.length; index += 1) {
    indices.push(0, ((index + 1) % perimeter.length) + 1, index + 1);
  }
  const colors = [0.65, 0.76, 0.5];
  for (let index = 0; index < perimeter.length; index += 1) colors.push(0.89, 0.96, 0.7);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function paperGeometry() {
  const geometry = new THREE.PlaneGeometry(0.29, 0.39, 3, 4);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const crease = Math.sin(x * 38 + z * 27) * 0.012 + Math.max(0, Math.abs(x) - 0.08) * 0.18;
    positions.setY(index, crease);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function bagGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.155, -0.19);
  shape.bezierCurveTo(-0.19, -0.1, -0.125, 0.03, -0.15, 0.115);
  shape.lineTo(-0.143, 0.257);
  shape.quadraticCurveTo(-0.09, 0.28, -0.04, 0.25);
  shape.lineTo(-0.045, 0.12);
  shape.quadraticCurveTo(0, 0.095, 0.045, 0.12);
  shape.lineTo(0.04, 0.25);
  shape.quadraticCurveTo(0.09, 0.28, 0.143, 0.257);
  shape.lineTo(0.15, 0.115);
  shape.bezierCurveTo(0.125, 0.03, 0.19, -0.1, 0.155, -0.19);
  shape.quadraticCurveTo(0, -0.225, -0.155, -0.19);
  for (const x of [-0.09, 0.09]) {
    const handle = new THREE.Path();
    handle.absellipse(x, 0.194, 0.024, 0.044, 0, Math.PI * 2, true);
    shape.holes.push(handle);
  }
  const geometry = new THREE.ShapeGeometry(shape, 5);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    positions.setY(index, 0.018 + Math.sin(x * 52 + z * 34) * 0.023 + Math.cos(z * 61) * 0.007);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function bottleGeometry() {
  const profile = [
    [0.025, -0.225], [0.059, -0.218], [0.071, -0.18], [0.071, -0.035],
    [0.066, 0.055], [0.038, 0.113], [0.026, 0.145], [0.026, 0.19],
    [0.031, 0.193], [0.031, 0.22], [0.006, 0.225],
  ].map(([radius, height]) => new THREE.Vector2(radius, height));
  const geometry = new THREE.LatheGeometry(profile, 12);
  const positions = geometry.attributes.position;
  const colors: number[] = [];
  const body = new THREE.Color("#d5e0d9");
  const label = new THREE.Color("#e5e2ce");
  const cap = new THREE.Color("#477286");
  for (let index = 0; index < positions.count; index += 1) {
    const height = positions.getY(index);
    const color = height >= 0.19 ? cap : height > -0.12 && height < 0.035 ? label : body;
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.rotateX(Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function stickGeometry() {
  const branch = new THREE.CylinderGeometry(0.011, 0.017, 0.22, 6, 1);
  branch.rotateZ(-0.88);
  branch.rotateX(Math.PI / 2);
  branch.translate(0.06, 0.012, 0.12);
  const stem = new THREE.CylinderGeometry(0.017, 0.027, 0.61, 7, 2);
  stem.rotateX(Math.PI / 2);
  const merged = mergeGeometries([stem, branch], false);
  stem.dispose();
  branch.dispose();
  if (!merged) throw new Error("Unable to create pooled twig geometry");
  merged.computeVertexNormals();
  return merged;
}

function makePaperTexture() {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      const ruledLine = y > 5 && y < 27 && y % 5 === 0 && x > 4 && x < 28;
      const heading = y === 3 && x > 4 && x < 20;
      const tornInk = (x + y * 3) % 11 < 8;
      const shade = (ruledLine || heading) && tornInk ? 112 : 238;
      data[index] = shade;
      data[index + 1] = shade;
      data[index + 2] = shade - (shade > 200 ? 7 : 0);
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const INSTANCE_COLORS: Record<DebrisKind, string[]> = {
  leaf: ["#77875c", "#a08e56", "#526e4a", "#b0a06b"],
  paper: ["#e3ddc8", "#c8d3c9", "#d9cfb8"],
  bag: ["#d6e1db", "#c5d5ce", "#e0d9c7"],
  bottle: ["#c5ddd6", "#bfd0b2", "#c6d5df", "#d8d2b8"],
  stick: ["#776047", "#927653", "#594c3b"],
};

function createResources() {
  const paperTexture = makePaperTexture();
  const geometries: Record<DebrisKind, THREE.BufferGeometry> = {
    leaf: leafGeometry(),
    paper: paperGeometry(),
    bag: bagGeometry(),
    bottle: bottleGeometry(),
    stick: stickGeometry(),
  };
  const materials: Record<DebrisKind, THREE.Material> = {
    leaf: new THREE.MeshStandardMaterial({
      name: "Floating wet leaves", color: "#c4caa4", roughness: 0.7,
      side: THREE.DoubleSide, vertexColors: true,
    }),
    paper: new THREE.MeshStandardMaterial({
      name: "Soaked printed paper", color: "#eeeadb", map: paperTexture,
      roughness: 0.87, side: THREE.DoubleSide,
    }),
    bag: new THREE.MeshPhysicalMaterial({
      name: "Crumpled carry bags", color: "#e4e8df", roughness: 0.43,
      clearcoat: 0.28, transparent: true, opacity: 0.68, depthWrite: false,
      side: THREE.DoubleSide,
    }),
    bottle: new THREE.MeshPhysicalMaterial({
      name: "Discarded capped bottles", color: "#edf1e8", roughness: 0.26,
      clearcoat: 0.72, clearcoatRoughness: 0.2, vertexColors: true,
    }),
    stick: new THREE.MeshStandardMaterial({
      name: "Small forked sticks", color: "#a18a6a", roughness: 0.94,
    }),
  };
  return { geometries, materials, paperTexture };
}

/** Fixed-capacity pooled refuse; transforms only are changed in the frame loop. */
export function FlowingDebris() {
  const resources = useMemo(() => createResources(), []);
  const specs = useMemo(() => createDebrisSpecs(), []);
  const batches = useMemo(() => DEBRIS_KINDS.map((kind) => ({
    kind,
    specs: specs.filter((spec) => spec.kind === kind),
  })), [specs]);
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

  useEffect(() => () => {
    Object.values(resources.geometries).forEach((geometry) => geometry.dispose());
    Object.values(resources.materials).forEach((material) => material.dispose());
    resources.paperTexture.dispose();
  }, [resources]);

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
          ref={(mesh) => { meshes.current[batchIndex] = mesh; }}
          args={[resources.geometries[batch.kind], resources.materials[batch.kind], DEBRIS_COUNTS[batch.kind]]}
          frustumCulled={false}
          castShadow={false}
          receiveShadow
        />
      ))}
    </group>
  );
}

