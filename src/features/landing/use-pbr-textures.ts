"use client";

import { useMemo } from "react";
import { useLoader, useThree } from "@react-three/fiber";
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

const TEXTURE_ENTRIES = [
  ["concreteDiff", "/textures/concrete_wall_008/diff.jpg", true],
  ["concreteNorm", "/textures/concrete_wall_008/nor_gl.jpg", false],
  ["concreteRough", "/textures/concrete_wall_008/rough.jpg", false],
  ["concreteAo", "/textures/concrete_wall_008/ao.jpg", false],

  ["plasterDiff", "/textures/worn_mossy_plasterwall/diff.jpg", true],
  ["plasterNorm", "/textures/worn_mossy_plasterwall/nor_gl.jpg", false],
  ["plasterRough", "/textures/worn_mossy_plasterwall/rough.jpg", false],

  ["stoneDiff", "/textures/mossy_stone_wall/diff.jpg", true],
  ["stoneNorm", "/textures/mossy_stone_wall/nor_gl.jpg", false],
  ["stoneRough", "/textures/mossy_stone_wall/rough.jpg", false],

  ["metalDiff", "/textures/rusty_metal_04/diff.jpg", true],
  ["metalNorm", "/textures/rusty_metal_04/nor_gl.jpg", false],
  ["metalRough", "/textures/rusty_metal_04/rough.jpg", false],
  ["metalMetal", "/textures/rusty_metal_04/metal.jpg", false],

  ["asphaltDiff", "/textures/asphalt_02/diff.jpg", true],
  ["asphaltNorm", "/textures/asphalt_02/nor_gl.jpg", false],
  ["asphaltRough", "/textures/asphalt_02/rough.jpg", false],

  ["rockDiff", "/textures/mossy_rock/diff.jpg", true],
  ["rockNorm", "/textures/mossy_rock/nor_gl.jpg", false],
  ["rockRough", "/textures/mossy_rock/rough.jpg", false],

  ["riverDiff", "/textures/river_small_rocks/diff.jpg", true],
  ["riverNorm", "/textures/river_small_rocks/nor_gl.jpg", false],
  ["riverRough", "/textures/river_small_rocks/rough.jpg", false],
] as const;

const TEXTURE_URLS = TEXTURE_ENTRIES.map(([, url]) => url);

function configureInPlace(
  tex: THREE.Texture,
  isColor: boolean,
  anisotropy: number,
): THREE.Texture {
  const targetColorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (
    tex.wrapS !== THREE.RepeatWrapping ||
    tex.wrapT !== THREE.RepeatWrapping ||
    tex.colorSpace !== targetColorSpace ||
    tex.anisotropy !== anisotropy ||
    tex.channel !== 0
  ) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = targetColorSpace;
    tex.anisotropy = anisotropy;
    tex.channel = 0;
    tex.needsUpdate = true;
  }
  return tex;
}

/**
 * Loads the 23 1K PBR textures directly via useLoader and configures them in-place
 * before Three.js uploads them once (eliminating duplicate GPU WebGLTexture copies).
 */
export function useDrainageTextures(): { library: DrainageTextureLibrary; anisotropy: number } {
  const { gl } = useThree();
  const anisotropy = useMemo(() => {
    const cap = typeof window !== "undefined" && window.innerWidth <= 768 ? 4 : 8;
    return Math.min(cap, gl.capabilities.getMaxAnisotropy());
  }, [gl]);
  const loaded = useLoader(THREE.TextureLoader, TEXTURE_URLS);

  const library = useMemo<DrainageTextureLibrary>(() => {
    const map = {} as Record<(typeof TEXTURE_ENTRIES)[number][0], THREE.Texture>;
    TEXTURE_ENTRIES.forEach(([key, , isColor], index) => {
      map[key] = configureInPlace(loaded[index], isColor, anisotropy);
    });
    return {
      concrete: {
        map: map.concreteDiff,
        normalMap: map.concreteNorm,
        roughnessMap: map.concreteRough,
        aoMap: map.concreteAo,
      },
      mossyPlaster: {
        map: map.plasterDiff,
        normalMap: map.plasterNorm,
        roughnessMap: map.plasterRough,
      },
      mossyStone: {
        map: map.stoneDiff,
        normalMap: map.stoneNorm,
        roughnessMap: map.stoneRough,
      },
      rustyMetal: {
        map: map.metalDiff,
        normalMap: map.metalNorm,
        roughnessMap: map.metalRough,
        metalnessMap: map.metalMetal,
      },
      asphalt: {
        map: map.asphaltDiff,
        normalMap: map.asphaltNorm,
        roughnessMap: map.asphaltRough,
      },
      mossyRock: {
        map: map.rockDiff,
        normalMap: map.rockNorm,
        roughnessMap: map.rockRough,
      },
      riverBed: {
        map: map.riverDiff,
        normalMap: map.riverNorm,
        roughnessMap: map.riverRough,
      },
    };
  }, [anisotropy, loaded]);

  return { library, anisotropy };
}

useLoader.preload(THREE.TextureLoader, TEXTURE_URLS);
