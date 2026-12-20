"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DRAINAGE } from "./scene-contract";

const WATER_VERTEX_PARS = /* glsl */ `
varying vec3 vWaterWorldPosition;
uniform float uWaterTime;
`;

const WATER_VERTEX_DISPLACEMENT = /* glsl */ `
#include <begin_vertex>
vec4 waterRestWorld = modelMatrix * vec4(position, 1.0);
vec2 waterP = waterRestWorld.xz;
float waterPhaseA = waterP.y * 5.2 - uWaterTime * 2.9 + sin(waterP.x * 1.25) * 0.55;
float waterPhaseB = waterP.y * 10.7 + waterP.x * 2.1 - uWaterTime * 5.8;
transformed.z += sin(waterPhaseA) * 0.0022 + sin(waterPhaseB) * 0.0012;
vWaterWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

// Original procedural surface treatment. Standard physical lighting, IBL and tone
// mapping are retained; only the local height, normal and diffuse/roughness vary.
const WATER_FRAGMENT_PARS = /* glsl */ `
varying vec3 vWaterWorldPosition;
uniform float uWaterTime;
uniform float uWaterHalfWidth;
uniform float uWaterCatchZ;

float derasWaterHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float derasWaterNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 blend = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(derasWaterHash(cell), derasWaterHash(cell + vec2(1.0, 0.0)), blend.x),
    mix(derasWaterHash(cell + vec2(0.0, 1.0)), derasWaterHash(cell + vec2(1.0, 1.0)), blend.x),
    blend.y
  );
}

vec2 derasWaterSlope(vec2 p, float time) {
  // Fine ripples fade with their projected footprint, preventing distant shimmer.
  float detail = 1.0 - smoothstep(0.035, 0.19, fwidth(p.y));
  float a = p.y * 5.2 - time * 2.9 + sin(p.x * 1.25) * 0.55;
  float b = p.y * 10.7 + p.x * 2.1 - time * 5.8;
  float c = p.y * 24.3 - p.x * 4.3 - time * 11.7;
  float d = p.x * 7.4 + p.y * 2.3 - time * 1.7;
  vec2 slope = vec2(cos(p.x * 1.25) * 0.6875, 5.2) * (cos(a) * 0.015);
  slope += vec2(2.1, 10.7) * (cos(b) * 0.006);
  slope += vec2(-4.3, 24.3) * (cos(c) * 0.0018 * detail);
  slope += vec2(7.4, 2.3) * (cos(d) * 0.002);
  return slope;
}

float derasWaterFoam(vec2 p, float time) {
  float advect = p.y - time * 0.31;
  float broad = derasWaterNoise(vec2(p.x * 2.7, advect * 1.55));
  float small = derasWaterNoise(vec2(p.x * 8.5 + time * 0.17, advect * 4.1));
  float broken = smoothstep(0.43, 0.81, broad * 0.76 + small * 0.24);
  float edge = smoothstep(uWaterHalfWidth - 0.38, uWaterHalfWidth - 0.055, abs(p.x));
  float held = smoothstep(uWaterCatchZ - 0.78, uWaterCatchZ - 0.12, p.y)
    * (1.0 - smoothstep(uWaterCatchZ + 0.015, uWaterCatchZ + 0.18, p.y));
  float filaments = smoothstep(0.77, 0.96, 0.5 + 0.5 * sin(advect * 7.4 + broad * 5.0));
  return clamp(edge * broken * 0.68 + held * (broken * 0.34 + filaments * 0.25), 0.0, 0.72);
}
`;

/** Water for the shared drain bounds; positive world Z is the downstream direction. */
export function ChannelWater() {
  const timeUniform = useRef({ value: 0 });
  const shader = useRef<THREE.WebGLProgramParametersWithUniforms | null>(null);
  const material = useMemo(() => {
    const result = new THREE.MeshPhysicalMaterial({
      name: "DERAS flowing shallow water",
      color: "#507c79",
      metalness: 0.015,
      roughness: 0.235,
      clearcoat: 0.92,
      clearcoatRoughness: 0.17,
      ior: 1.333,
      reflectivity: 0.38,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 0.95,
      depthWrite: true,
    });
    result.onBeforeCompile = (shaderParameters) => {
      shader.current = shaderParameters;
      shaderParameters.uniforms.uWaterTime = timeUniform.current;
      shaderParameters.uniforms.uWaterHalfWidth = { value: DRAINAGE.waterXHalf };
      shaderParameters.uniforms.uWaterCatchZ = { value: DRAINAGE.catchLineZ };
      shaderParameters.vertexShader = shaderParameters.vertexShader
        .replace("#include <common>", `#include <common>\n${WATER_VERTEX_PARS}`)
        .replace("#include <begin_vertex>", WATER_VERTEX_DISPLACEMENT);
      shaderParameters.fragmentShader = shaderParameters.fragmentShader
        .replace("#include <common>", `#include <common>\n${WATER_FRAGMENT_PARS}`)
        .replace("#include <color_fragment>", /* glsl */ `
          #include <color_fragment>
          float waterFoam = derasWaterFoam(vWaterWorldPosition.xz, uWaterTime);
          float waterBroad = derasWaterNoise(vWaterWorldPosition.xz * vec2(0.38, 0.72)
            - vec2(0.0, uWaterTime * 0.12));
          diffuseColor.rgb *= mix(0.83, 1.12, waterBroad);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.63, 0.72, 0.67), waterFoam * 0.68);
        `)
        .replace("#include <roughnessmap_fragment>", /* glsl */ `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.69, waterFoam);
        `)
        .replace("#include <normal_fragment_maps>", /* glsl */ `
          #include <normal_fragment_maps>
          vec2 waterSlope = derasWaterSlope(vWaterWorldPosition.xz, uWaterTime);
          vec3 waterWorldNormal = normalize(vec3(-waterSlope.x, 1.0, -waterSlope.y));
          normal = normalize(mat3(viewMatrix) * waterWorldNormal);
          normal *= faceDirection;
        `)
        .replace("clearcoatNormal = nonPerturbedNormal;", "clearcoatNormal = normal;");
    };
    result.customProgramCacheKey = () => "deras-channel-water-v4";
    return result;
  }, []);

  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    timeUniform.current.value = clock.elapsedTime;
  });

  const length = DRAINAGE.frontZ - DRAINAGE.backZ;
  const centerZ = (DRAINAGE.frontZ + DRAINAGE.backZ) / 2;
  return (
    <mesh
      name="channel-flowing-water"
      position={[0, DRAINAGE.waterY, centerZ]}
      rotation={[-Math.PI / 2, 0, 0]}
      material={material}
      receiveShadow
    >
      <planeGeometry args={[DRAINAGE.waterXHalf * 2, length, 16, 72]} />
    </mesh>
  );
}
