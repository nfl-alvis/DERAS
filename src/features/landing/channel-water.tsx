"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DRAINAGE } from "./scene-contract";
import type { WibLightingPreset } from "./wib-lighting";

const WATER_VERTEX_PARS = /* glsl */ `
varying vec3 vWaterWorldPosition;
uniform float uWaterTime;
`;

const WATER_VERTEX_DISPLACEMENT = /* glsl */ `
#include <begin_vertex>
vec4 waterRestWorld = modelMatrix * vec4(position, 1.0);
vec2 waterP = waterRestWorld.xz;
float waterPhaseA = waterP.y * 4.8 - uWaterTime * 3.1 + sin(waterP.x * 1.15) * 0.6;
float waterPhaseB = waterP.y * 9.7 + waterP.x * 2.3 - uWaterTime * 5.6;
float waterPhaseC = waterP.y * 16.5 - waterP.x * 3.8 - uWaterTime * 7.8;
transformed.z += sin(waterPhaseA) * 0.008 + sin(waterPhaseB) * 0.0042 + sin(waterPhaseC) * 0.0018;
vWaterWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

// Original procedural stormwater treatment: multi-octave +Z flow waves, raindrop
// impact rings near open portals, subtle submerged Voronoi caustics, and bank foam.
const WATER_FRAGMENT_PARS = /* glsl */ `
varying vec3 vWaterWorldPosition;
uniform float uWaterTime;
uniform float uWaterHalfWidth;
uniform float uWaterCatchZ;
uniform float uFrontZ;
uniform float uBackZ;
uniform float uDepthScale;
uniform float uCausticScale;
uniform float uFoamScale;

float derasHash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 derasHash22(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}

float derasNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 blend = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(derasHash21(cell), derasHash21(cell + vec2(1.0, 0.0)), blend.x),
    mix(derasHash21(cell + vec2(0.0, 1.0)), derasHash21(cell + vec2(1.0, 1.0)), blend.x),
    blend.y
  );
}

float derasFbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 3; i++) {
    sum += amp * derasNoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.48;
  }
  return sum;
}

// Expanding circular raindrop ripple rings, skipped inside dark covered tunnel for speed.
vec2 derasRainRipples(vec2 p, float time) {
  float openFront = smoothstep(uFrontZ - 1.2, uFrontZ + 1.0, p.y);
  float openBack = smoothstep(uBackZ + 1.8, uBackZ - 0.8, p.y);
  float exposure = clamp(openFront + openBack + 0.08, 0.0, 1.0);
  if (exposure < 0.09) return vec2(0.0);
  vec2 grad = vec2(0.0);
  vec2 uv = p * 2.15;
  vec2 cell = floor(uv);
  vec2 local = fract(uv) - 0.5;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 neighbor = vec2(float(i), float(j));
      vec2 rnd = derasHash22(cell + neighbor);
      float life = fract(time * (0.85 + rnd.x * 0.55) + rnd.y);
      vec2 center = neighbor + (rnd - 0.5) * 0.65;
      vec2 diff = local - center;
      float d = length(diff);
      float radius = life * 0.58;
      float ring = sin((d - radius) * 42.0) * exp(-abs(d - radius) * 18.0) * (1.0 - life) * smoothstep(0.0, 0.1, life);
      grad += (diff / max(d, 0.001)) * ring * 0.068;
    }
  }
  return grad * exposure;
}

float derasVoronoiCaustic(vec2 p, float time) {
  float a = sin(p.x * 3.1 + sin(p.y * 2.3 - time * 1.15) * 1.2);
  float b = sin(p.y * 3.5 + cos(p.x * 2.1 + time * 0.92) * 1.1);
  float c = sin((p.x - p.y) * 2.6 - time * 1.3);
  return pow(max(clamp((a * b + c * 0.35 + 1.0) * 0.45, 0.0, 1.0), 0.0001), 3.4);
}

vec2 derasWaterSlope(vec2 p, float time, vec2 rainGrad) {
  float detail = 1.0 - smoothstep(0.035, 0.22, fwidth(p.y));
  float a = p.y * 4.8 - time * 3.1 + sin(p.x * 1.15) * 0.6;
  float b = p.y * 9.7 + p.x * 2.3 - time * 5.6;
  float c = p.y * 22.3 - p.x * 4.7 - time * 10.9;
  float d = p.x * 8.1 + p.y * 2.8 - time * 2.1;
  float e = p.y * 38.0 + p.x * 11.4 - time * 14.5;
  vec2 slope = vec2(cos(p.x * 1.15) * 0.69, 4.8) * (cos(a) * 0.024);
  slope += vec2(2.3, 9.7) * (cos(b) * 0.011);
  slope += vec2(-4.7, 22.3) * (cos(c) * 0.0042 * detail);
  slope += vec2(8.1, 2.8) * (cos(d) * 0.0038);
  slope += vec2(11.4, 38.0) * (cos(e) * 0.0016 * detail);
  slope += rainGrad;
  return slope;
}

float derasWaterFoam(vec2 p, float time) {
  float advect = p.y - time * 0.42;
  float broad = derasFbm(vec2(p.x * 2.2, advect * 1.45));
  float fine = derasNoise(vec2(p.x * 9.5 + sin(time * 0.2) * 0.8, advect * 4.6));
  float broken = smoothstep(0.42, 0.78, broad * 0.72 + fine * 0.28);
  float insideMask = smoothstep(uBackZ - 8.0, uBackZ - 1.0, p.y);
  float halfW = mix(uWaterHalfWidth + 1.15, uWaterHalfWidth, insideMask);
  float edge = smoothstep(halfW - 0.56, halfW - 0.04, abs(p.x));
  float held = smoothstep(uWaterCatchZ - 0.88, uWaterCatchZ - 0.08, p.y)
    * (1.0 - smoothstep(uWaterCatchZ + 0.02, uWaterCatchZ + 0.24, p.y));
  float wakeMask = smoothstep(-10.0, 4.0, p.y);
  float wakeStreaks = wakeMask > 0.001 ? smoothstep(0.76, 0.95, derasFbm(vec2(p.x * 4.2, advect * 0.9))) * 0.22 * wakeMask : 0.0;
  float filaments = smoothstep(0.73, 0.95, 0.5 + 0.5 * sin(advect * 8.2 + broad * 6.0));
  return clamp(edge * broken * 0.78 + held * (broken * 0.46 + filaments * 0.34) + wakeStreaks * broken, 0.0, 0.84);
}
`;

/** Multi-layer stormwater shader; positive world Z is the downstream flow direction. */
export function ChannelWater({ lighting }: { lighting: WibLightingPreset }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const timeUniform = useRef({ value: 0 });
  const depthScaleUniform = useRef({ value: lighting.waterDepthScale });
  const causticScaleUniform = useRef({ value: lighting.waterCausticScale });
  const foamScaleUniform = useRef({ value: lighting.waterFoamScale });
  const { period, waterDepthScale, waterCausticScale, waterFoamScale, waterEnvIntensity } = lighting;

  const material = useMemo(() => {
    const result = new THREE.MeshPhysicalMaterial({
      name: "DERAS HD flowing stormwater",
      color: "#1b3f44",
      metalness: 0.04,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.085,
      ior: 1.333,
      reflectivity: 0.92,
      envMapIntensity: 1.5,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    result.onBeforeCompile = (shaderParameters) => {
      shaderParameters.uniforms.uWaterTime = timeUniform.current;
      shaderParameters.uniforms.uWaterHalfWidth = { value: DRAINAGE.waterXHalf };
      shaderParameters.uniforms.uWaterCatchZ = { value: DRAINAGE.catchLineZ };
      shaderParameters.uniforms.uFrontZ = { value: DRAINAGE.frontZ };
      shaderParameters.uniforms.uBackZ = { value: DRAINAGE.backZ };
      shaderParameters.uniforms.uDepthScale = depthScaleUniform.current;
      shaderParameters.uniforms.uCausticScale = causticScaleUniform.current;
      shaderParameters.uniforms.uFoamScale = foamScaleUniform.current;

      shaderParameters.vertexShader = shaderParameters.vertexShader
        .replace("#include <common>", `#include <common>\n${WATER_VERTEX_PARS}`)
        .replace("#include <begin_vertex>", WATER_VERTEX_DISPLACEMENT);

      shaderParameters.fragmentShader = shaderParameters.fragmentShader
        .replace("#include <common>", `#include <common>\n${WATER_FRAGMENT_PARS}`)
        .replace("#include <color_fragment>", /* glsl */ `
          #include <color_fragment>
          vec2 wp = vWaterWorldPosition.xz;
          float waterFoam = derasWaterFoam(wp, uWaterTime);
          float turbidity = derasFbm(wp * vec2(0.42, 0.65) - vec2(0.0, uWaterTime * 0.18));
          // Beer-Lambert shallow-to-deep stormwater gradient scaled by WIB daylight
          float bankProximity = smoothstep(uWaterHalfWidth - 1.15, uWaterHalfWidth - 0.05, abs(wp.x));
          vec3 deepCol = vec3(0.045, 0.115, 0.128) * mix(0.08, 1.0, uDepthScale);
          vec3 shallowCol = vec3(0.16, 0.255, 0.215) * mix(0.06, 1.0, uDepthScale);
          diffuseColor.rgb = mix(deepCol, shallowCol, bankProximity * 0.72 + turbidity * 0.28);

          // Daylight caustics shimmering near both open portal mouths (suppressed at night)
          if (uCausticScale > 0.05) {
            float frontLight = smoothstep(uFrontZ - 6.5, uFrontZ + 1.5, wp.y);
            float exitLight = smoothstep(uBackZ + 8.5, uBackZ - 2.0, wp.y);
            float lightZone = clamp(frontLight * 0.72 + exitLight * 1.15 + 0.16, 0.0, 1.0);
            float c1 = derasVoronoiCaustic(wp * 1.35 - vec2(0.0, uWaterTime * 0.52), uWaterTime);
            float c2 = derasVoronoiCaustic(wp * 2.15 + vec2(0.35, -uWaterTime * 0.36), uWaterTime * 1.2 + 2.1);
            float caustic = clamp(c1 * 0.65 + c2 * 0.5, 0.0, 1.0) * lightZone;
            diffuseColor.rgb += vec3(0.24, 0.37, 0.38) * caustic * (1.0 - waterFoam) * 0.72 * uCausticScale;
          }

          // Subtle raindrop impact highlights (computed once per pixel and reused in normal map)
          vec2 derasCachedRain = derasRainRipples(wp, uWaterTime);
          float ringSpark = clamp(length(derasCachedRain) * 7.5, 0.0, 0.45);
          diffuseColor.rgb += vec3(0.32, 0.41, 0.44) * ringSpark * 0.4 * mix(0.08, 1.0, uDepthScale);

          // Organic wet foam along banks and debris catch line (dimmed in night shadows)
          vec3 foamCol = vec3(0.76, 0.82, 0.79) * uFoamScale;
          diffuseColor.rgb = mix(diffuseColor.rgb, foamCol, waterFoam * 0.82);

          // Darker, slightly denser water at night so riverbed caustics do not brighten it
          float nightOpacityBoost = mix(0.11, 0.0, uDepthScale);
          diffuseColor.a = mix(0.84 + nightOpacityBoost, 0.98, clamp(waterFoam + (1.0 - bankProximity) * 0.18, 0.0, 1.0));
        `)
        .replace("#include <roughnessmap_fragment>", /* glsl */ `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.68, waterFoam);
        `)
        .replace("#include <normal_fragment_maps>", /* glsl */ `
          #include <normal_fragment_maps>
          vec2 waterSlope = derasWaterSlope(vWaterWorldPosition.xz, uWaterTime, derasCachedRain);
          vec3 waterWorldNormal = normalize(vec3(-waterSlope.x, 1.0, -waterSlope.y));
          normal = normalize(mat3(viewMatrix) * waterWorldNormal);
          normal *= faceDirection;
        `)
        .replace(
          "#include <clearcoat_normal_fragment_begin>",
          "#include <clearcoat_normal_fragment_begin>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normal;\n#endif",
        );
    };
    result.customProgramCacheKey = () => "deras-channel-water-hd-v10";
    return result;
  }, []);

  useEffect(() => {
    const mat = meshRef.current?.material;
    if (mat instanceof THREE.MeshPhysicalMaterial) {
      mat.color.set(period === "malam" ? "#02060a" : period === "sore" ? "#102227" : "#1b3f44");
      mat.metalness = period === "malam" ? 0.0 : 0.04;
      mat.roughness = period === "malam" ? 0.26 : 0.12;
      mat.clearcoat = period === "malam" ? 0.18 : 1.0;
      mat.clearcoatRoughness = period === "malam" ? 0.3 : 0.085;
      mat.reflectivity = period === "malam" ? 0.16 : 0.92;
      mat.envMapIntensity = waterEnvIntensity;
    }
    depthScaleUniform.current.value = waterDepthScale;
    causticScaleUniform.current.value = waterCausticScale;
    foamScaleUniform.current.value = waterFoamScale;
  }, [period, waterCausticScale, waterDepthScale, waterEnvIntensity, waterFoamScale]);

  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    timeUniform.current.value = clock.elapsedTime;
  });

  const length = DRAINAGE.frontZ - DRAINAGE.backZ;
  const centerZ = (DRAINAGE.frontZ + DRAINAGE.backZ) / 2;

  return (
    <group>
      {/* Core tunnel water spanning exact DRAINAGE bounds */}
      <mesh
        ref={meshRef}
        name="channel-flowing-water"
        position={[0, DRAINAGE.waterY, centerZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={material}
        receiveShadow
        renderOrder={1}
      >
        <planeGeometry args={[DRAINAGE.waterXHalf * 2, length, 48, 144]} />
      </mesh>
      {/* Seamless outer exit retention channel continuation */}
      <mesh
        name="exit-river-water"
        position={[0, DRAINAGE.waterY, -28.0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={material}
        receiveShadow
        renderOrder={1}
      >
        <planeGeometry args={[10.2, 32, 32, 84]} />
      </mesh>
      {/* Seamless front approach basin */}
      <mesh
        name="entry-basin-water"
        position={[0, DRAINAGE.waterY, 10.9]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={material}
        receiveShadow
        renderOrder={1}
      >
        <planeGeometry args={[8.2, 9.8, 32, 48]} />
      </mesh>
    </group>
  );
}
