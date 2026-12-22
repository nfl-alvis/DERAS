import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Vec3 = [number, number, number];

export interface MergePart {
  geometry: THREE.BufferGeometry;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  repeat?: [number, number];
  /** Optional sRGB hex tint baked into vertex colors when sharing one material. */
  color?: string;
}

const TEMP_POS = new THREE.Vector3();
const TEMP_EULER = new THREE.Euler();
const TEMP_QUAT = new THREE.Quaternion();
const TEMP_SCALE = new THREE.Vector3();
const TEMP_MATRIX = new THREE.Matrix4();
const TEMP_COLOR = new THREE.Color();

export function scaleGeometryUvs(
  geometry: THREE.BufferGeometry,
  repeatX: number,
  repeatY: number,
): THREE.BufferGeometry {
  const uv = geometry.getAttribute("uv");
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Merges static BufferGeometries into a single draw call while preserving exact
 * transforms, normals, UV tiling repeats, optional linear vertex colors, and
 * index buffers whenever all parts in the batch are indexed.
 */
export function mergeStaticParts(parts: MergePart[], label = "static-batch"): THREE.BufferGeometry {
  if (parts.length === 0) {
    throw new Error(`Cannot merge empty static batch: ${label}`);
  }
  const useColors = parts.some((part) => Boolean(part.color));
  const allIndexed = parts.every((part) => Boolean(part.geometry.index));
  const normalized: THREE.BufferGeometry[] = [];
  const consumed = new Set<THREE.BufferGeometry>();

  try {
    for (const part of parts) {
      const source = part.geometry;
      consumed.add(source);
      const geo = !allIndexed && source.index ? source.toNonIndexed() : source;
      if (geo !== source) source.dispose();

      // Keep strictly matching vertex attribute layout so mergeGeometries never fails.
      for (const name of Object.keys(geo.attributes)) {
        if (name !== "position" && name !== "normal" && name !== "uv") {
          geo.deleteAttribute(name);
        }
      }
      if (!geo.getAttribute("normal")) {
        geo.computeVertexNormals();
      }
      if (!geo.getAttribute("uv")) {
        const count = geo.getAttribute("position").count;
        geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }

      if (part.position || part.rotation || part.scale) {
        const p = part.position ?? [0, 0, 0];
        const r = part.rotation ?? [0, 0, 0];
        const s = part.scale ?? [1, 1, 1];
        TEMP_POS.set(p[0], p[1], p[2]);
        TEMP_EULER.set(r[0], r[1], r[2], "XYZ");
        TEMP_QUAT.setFromEuler(TEMP_EULER);
        TEMP_SCALE.set(s[0], s[1], s[2]);
        TEMP_MATRIX.compose(TEMP_POS, TEMP_QUAT, TEMP_SCALE);
        geo.applyMatrix4(TEMP_MATRIX);
      }

      if (part.repeat) {
        scaleGeometryUvs(geo, part.repeat[0], part.repeat[1]);
      }

      if (useColors) {
        const count = geo.getAttribute("position").count;
        const colors = new Float32Array(count * 3);
        TEMP_COLOR.set(part.color ?? "#ffffff");
        for (let i = 0; i < count; i += 1) {
          colors[i * 3] = TEMP_COLOR.r;
          colors[i * 3 + 1] = TEMP_COLOR.g;
          colors[i * 3 + 2] = TEMP_COLOR.b;
        }
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      }

      normalized.push(geo);
    }

    const merged = mergeGeometries(normalized, false);
    if (!merged) {
      throw new Error(`Failed to merge static geometry batch: ${label}`);
    }
    merged.computeBoundingSphere();
    return merged;
  } finally {
    for (const geo of normalized) geo.dispose();
    for (const part of parts) {
      if (!consumed.has(part.geometry)) part.geometry.dispose();
    }
  }
}
