"use client";

import { RoundedBox } from "@react-three/drei";
import { DRAINAGE as D } from "./scene-contract";

/** Fixed hardware: the inspection camera travels through a real gap, never through an opening door. */
export function FixedGrate() {
  return <group name="fixed-drainage-grate">
    {D.barXs.map((x) => {
      const bottom = D.floorY + 0.06;
      const top = Math.sqrt(Math.max(0.05, D.apertureRadius ** 2 - x ** 2));
      return <RoundedBox key={x} args={[D.barThickX, top - bottom, D.barDepth]} radius={0.012} smoothness={2} position={[x, (top + bottom) / 2, D.gateZ]} castShadow>
        <meshStandardMaterial color="#789093" metalness={0.84} roughness={0.31} />
      </RoundedBox>;
    })}
    {D.railYs.map((y) => <mesh key={y} position={[0, y, D.gateZ]} castShadow>
      <boxGeometry args={[6.35, 0.075, 0.15]} />
      <meshStandardMaterial color="#687f83" metalness={0.83} roughness={0.36} />
    </mesh>)}
    {[-3.17, 3.17].map((x) => <RoundedBox key={x} args={[0.16, 1.64, 0.16]} radius={0.025} smoothness={2} position={[x, -0.79, D.gateZ]} castShadow>
      <meshStandardMaterial color="#657d82" metalness={0.84} roughness={0.33} />
    </RoundedBox>)}
    <mesh position={[0, 0, D.gateZ]} castShadow>
      <torusGeometry args={[3.18, 0.085, 10, 64, Math.PI]} />
      <meshStandardMaterial color="#7b9093" metalness={0.86} roughness={0.32} />
    </mesh>
    {[-3.16, 3.16].map((x) => <group key={x} position={[x, -1.41, D.gateZ + 0.09]}>
      <mesh><boxGeometry args={[0.27, 0.2, 0.075]} /><meshStandardMaterial color="#728182" metalness={0.72} roughness={0.5} /></mesh>
      {[-0.065, 0.065].map((dx) => <mesh key={dx} position={[dx, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 0.04, 6]} /><meshStandardMaterial color="#8e9893" metalness={0.87} roughness={0.3} />
      </mesh>)}
    </group>)}
  </group>;
}
