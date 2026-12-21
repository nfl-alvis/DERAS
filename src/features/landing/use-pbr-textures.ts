"use client";

import { useEffect, useMemo } from "react";
import { useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export interface PbrTextureSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  metalnessMap?: THREE.Texture;
  aoMap?: THREE.Texture;
}

export interface DrainageTextureLibrary {
  concrete: PbrTextureSet;
  mossyPlaster: PbrTextureSet;
  mossyStone: PbrTextureSet;
  rustyMetal: PbrTextureSet;
  asphalt: PbrTextureSet;
  mossyRock: PbrTextureSet;
  riverBed: PbrTextureSet;
}

const TEXTURE_URLS = {
  concreteDiff: "/textures/concrete_wall_008/diff.jpg",
  concreteNorm: "/textures/concrete_wall_008/nor_gl.jpg",
  concreteRough: "/textures/concrete_wall_008/rough.jpg",
  concreteAo: "/textures/concrete_wall_008/ao.jpg",

  plasterDiff: "/textures/worn_mossy_plasterwall/diff.jpg",
  plasterNorm: "/textures/worn_mossy_plasterwall/nor_gl.jpg",
  plasterRough: "/textures/worn_mossy_plasterwall/rough.jpg",

  stoneDiff: "/textures/mossy_stone_wall/diff.jpg",
  stoneNorm: "/textures/mossy_stone_wall/nor_gl.jpg",
  stoneRough: "/textures/mossy_stone_wall/rough.jpg",

  metalDiff: "/textures/rusty_metal_04/diff.jpg",
  metalNorm: "/textures/rusty_metal_04/nor_gl.jpg",
  metalRough: "/textures/rusty_metal_04/rough.jpg",
  metalMetal: "/textures/rusty_metal_04/metal.jpg",

  asphaltDiff: "/textures/asphalt_02/diff.jpg",
  asphaltNorm: "/textures/asphalt_02/nor_gl.jpg",
  asphaltRough: "/textures/asphalt_02/rough.jpg",

  rockDiff: "/textures/mossy_rock/diff.jpg",
  rockNorm: "/textures/mossy_rock/nor_gl.jpg",
  rockRough: "/textures/mossy_rock/rough.jpg",

  riverDiff: "/textures/river_small_rocks/diff.jpg",
  riverNorm: "/textures/river_small_rocks/nor_gl.jpg",
  riverRough: "/textures/river_small_rocks/rough.jpg",
} as const;

function configureMap(
  base: THREE.Texture,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
): THREE.Texture {
  const tex = base.clone();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.channel = 0;
  tex.needsUpdate = true;
  return tex;
}

export function clonePbrSet(
  set: PbrTextureSet,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): PbrTextureSet {
  return {
    map: configureMap(set.map, repeatX, repeatY, true, anisotropy),
    normalMap: configureMap(set.normalMap, repeatX, repeatY, false, anisotropy),
    roughnessMap: configureMap(set.roughnessMap, repeatX, repeatY, false, anisotropy),
    ...(set.metalnessMap
      ? { metalnessMap: configureMap(set.metalnessMap, repeatX, repeatY, false, anisotropy) }
      : {}),
    ...(set.aoMap ? { aoMap: configureMap(set.aoMap, repeatX, repeatY, false, anisotropy) } : {}),
  };
}

export function disposePbrSet(set: PbrTextureSet) {
  set.map.dispose();
  set.normalMap.dispose();
  set.roughnessMap.dispose();
  set.metalnessMap?.dispose();
  set.aoMap?.dispose();
}

export function useDrainageTextures(): { library: DrainageTextureLibrary; anisotropy: number } {
  const { gl } = useThree();
  const anisotropy = useMemo(() => {
    const cap = typeof window !== "undefined" && window.innerWidth <= 768 ? 4 : 8;
    return Math.min(cap, gl.capabilities.getMaxAnisotropy());
  }, [gl]);
  const loaded = useTexture(TEXTURE_URLS);

  const library = useMemo<DrainageTextureLibrary>(() => {
    const sets: DrainageTextureLibrary = {
      concrete: {
        map: configureMap(loaded.concreteDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.concreteNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.concreteRough, 1, 1, false, anisotropy),
        aoMap: configureMap(loaded.concreteAo, 1, 1, false, anisotropy),
      },
      mossyPlaster: {
        map: configureMap(loaded.plasterDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.plasterNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.plasterRough, 1, 1, false, anisotropy),
      },
      mossyStone: {
        map: configureMap(loaded.stoneDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.stoneNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.stoneRough, 1, 1, false, anisotropy),
      },
      rustyMetal: {
        map: configureMap(loaded.metalDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.metalNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.metalRough, 1, 1, false, anisotropy),
        metalnessMap: configureMap(loaded.metalMetal, 1, 1, false, anisotropy),
      },
      asphalt: {
        map: configureMap(loaded.asphaltDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.asphaltNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.asphaltRough, 1, 1, false, anisotropy),
      },
      mossyRock: {
        map: configureMap(loaded.rockDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.rockNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.rockRough, 1, 1, false, anisotropy),
      },
      riverBed: {
        map: configureMap(loaded.riverDiff, 1, 1, true, anisotropy),
        normalMap: configureMap(loaded.riverNorm, 1, 1, false, anisotropy),
        roughnessMap: configureMap(loaded.riverRough, 1, 1, false, anisotropy),
      },
    };
    return sets;
  }, [anisotropy, loaded]);

  useEffect(() => () => {
    Object.values(library).forEach(disposePbrSet);
  }, [library]);

  return { library, anisotropy };
}

useTexture.preload(Object.values(TEXTURE_URLS));
