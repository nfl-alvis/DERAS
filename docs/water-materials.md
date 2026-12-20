# Drain-water and floating-refuse lane

## Integration

The scene can import these named components directly; neither accepts props or owns camera/grate geometry:

```tsx
import { ChannelWater } from "./channel-water";
import { FlowingDebris } from "./floating-debris";

<ChannelWater />
<FlowingDebris />
```

Both use the shared `DRAINAGE` dimensions in `scene-contract.ts`. `ChannelWater` covers the full `z = -12..6` drain at `waterY = -1.55`. Its width is `2 * waterXHalf = 5.88 m`. Water travels toward positive Z and the fixed grate, not toward a decorative ring. The water surface itself may continue below the grate; refuse cannot.

## Water material

- Original `MeshPhysicalMaterial.onBeforeCompile` additions, not copied Shader Toy/Water2 shader code.
- Three advected longitudinal/cross-wave scales plus a smaller cross ripple perturb the world-space normal. Phases advance toward **+Z**. A separate subtle vertex displacement follows the two lower-frequency waves; maximum combined height amplitude is about 3.4 mm.
- A projected-footprint fade attenuates fine normal detail in distant views to limit shimmer.
- `ior = 1.333`, clearcoat and the standard physical shader provide Fresnel/specular highlights. Three.js retains the scene's environment lighting, local HDR response, tone mapping and fog. The base is a restrained green-teal rather than emissive flat cyan.
- Broken procedural foam is restricted to the two banks and a small patch immediately before `catchLineZ = 5.48`. Foam also increases local roughness; it is not a full-width white overlay.
- One `16 x 72` segmented plane (1,241 vertices; 2,304 triangles) with one material. No `MeshReflectorMaterial`, reflection/refraction render targets, downloaded normal maps or per-frame React state. The only animated uniform is elapsed time. The scene's existing local HDR asset is supplied by the coordinator's `Environment`; this component does not load it independently.

The effect is a deliberately lightweight visual approximation of shallow drain water. It is not CFD, measured refraction, a numerical photorealism claim, or a fluid–solid simulation.

## Bounded refuse model

The pure deterministic implementation is `src/features/landing/water/flow-field.ts`. Independent fixed-seed fields provide lane, phase, size, shade, speed, catch slot, startup offset and hold time. No `Math.random()`, network data, mutable global clock or frame-by-frame numerical integration is used.

| Instance batch | Total | Permanently trapped | Traveling/recycled | Distinct geometry |
| --- | ---: | ---: | ---: | --- |
| Leaves | 18 | 3 | 15 | Curved, notched silhouette with raised centre |
| Printed paper | 16 | 3 | 13 | Creased sheet with a tiny generated ink texture |
| Carry bags | 14 | 3 | 11 | Crumpled thin shape with two handle openings |
| Bottles | 12 | 3 | 9 | Lathed body, shoulder/neck, label and cap colours |
| Sticks | 14 | 3 | 11 | Slim forked, merged cylinder geometry |
| **Total** | **74** | **15** | **59** | **Five instanced draws** |

The five `InstancedMesh` objects share one geometry and material per refuse kind. Capacity is fixed at 74; only instance matrices are updated each frame. Dynamic shadow casting is disabled because the host scene freezes its shadow map; direct/environment lighting and waterline contact remain enabled. `frustumCulled` is disabled for these small dynamic batches to prevent stale instance-bounds culling.

### Travel, catch and pool recycling

1. A traveler starts at deterministic `birthZ = upstreamZ = -11.3` and moves toward **+Z** at approximately `0.24..0.43 m/s`, with bounded lateral drift, small yaw and waterline bobbing. Bottles sit partially submerged; thin leaves, bags and paper float higher.
2. At `0.76..1.42 m` before its individual slot, speed continuously decelerates to zero. Its target is always at least 0.09 m before `catchLineZ`, which is 0.40 m before `gateZ = 5.88`. Time sampling and a final clamp prevent overshoot on long frames.
3. The traveler stops at its slot for `34..84 s`. Fifteen independent trapped pieces never recycle: they retain their catch-line Z and only move subtly at the waterline.
4. A recycled traveler gradually loses visibility during the last six seconds of its hold while being contained at the same catch slot. The next instance pose begins at upstream **only when scale is exactly zero**, followed by a short birth fade-in. A piece never moves forward through the grate or visibly jumps from the grate to upstream. Recycling is a render-pool measure, not a physical current reversal.

Startup offsets pre-populate the full channel deterministically. Animations change transforms only and do not trigger React renders. Frame discontinuities and invalid time inputs are covered by node tests; this is not a collision or fluid-dynamics solver.

## Attribution and dependencies

All geometries, ink pixels, random generation, motion formulas and water shader additions in this lane were written locally for DERAS. No third-party shader code or new visual asset was copied. Three.js is used through its installed API (MIT); `mergeGeometries` and the standard physical shader remain Three.js implementation dependencies. The pre-existing scene HDR attribution is kept separately in `public/hdri/ATTRIBUTION.md` (Poly Haven, CC0). No new package, external texture, paid asset, service or network request is required.

## Focused validation

Run without changing package scripts:

```powershell
npx.cmd tsx --test tests/water-flow.test.ts
npx.cmd eslint src/features/landing/channel-water.tsx src/features/landing/floating-debris.tsx src/features/landing/water/flow-field.ts src/features/landing/scene-contract.ts tests/water-flow.test.ts
npx.cmd tsc --noEmit
```

The tests cover seeded reproducibility and population counts, downstream monotonic travel, finite-time stopping and bounded catch positions across several seeds, persistent trapped refuse, zero-scale upstream recycling, invalid times and large frame gaps. Integrated WebGL/scroll-camera checks belong to the coordinator's browser pass; these files deliberately do not alter the shared scene, camera, CSS or integration files.
