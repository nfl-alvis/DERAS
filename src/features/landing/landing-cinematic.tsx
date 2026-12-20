"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { PCFShadowMap } from "three";
import { motion, useMotionValueEvent, useReducedMotion, type MotionValue } from "motion/react";
import { StaticCity } from "./cinematic-model";
import "./cinematic.css";

const CinematicModel = dynamic(
  () => import("./cinematic-model").then((module) => module.CinematicModel),
  {
    ssr: false,
    loading: () => null,
  },
);

class SceneBoundary extends Component<{ children: ReactNode; }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.error("[DERAS 3D] Scene fallback:", error);
  }
  render() {
    return this.state.failed ? <StaticCity /> : this.props.children;
  }
}

const SCENE_COPY = [
  "Pintu masuk saluran",
  "Laporan mulai terlihat",
  "Aliran dihitung per lokasi",
  "Peringatan sampai kepada warga",
];

export function LandingCinematic({ progress }: {
  progress: MotionValue<number>;
}) {
  const systemReducedMotion = useReducedMotion();
  const [stage, setStage] = useState(0);
  const [sceneVisible, setSceneVisible] = useState(false);
  const [sceneEnhancementReady, setSceneEnhancementReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setSceneVisible(entry.isIntersecting), { threshold: 0.01 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useMotionValueEvent(progress, "change", (value) => {
    setStage(Math.min(3, Math.max(0, Math.round(value * 3))));
  });

  useEffect(() => {
    if (systemReducedMotion || !sceneVisible || sceneEnhancementReady) return;
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(() => setSceneEnhancementReady(true), { timeout: 600 });
      return () => window.cancelIdleCallback(handle);
    }
    const timeout = window.setTimeout(() => setSceneEnhancementReady(true), 250);
    return () => window.clearTimeout(timeout);
  }, [sceneEnhancementReady, sceneVisible, systemReducedMotion]);

  const reducedMotion = systemReducedMotion ?? true;
  return (
    <div ref={hostRef} className="landing-world" aria-describedby="landing-scene-summary" data-scene-ready={sceneReady}>
      <div className="landing-scene-stage" aria-live="polite">

        <span>{SCENE_COPY[stage]}</span>
      </div>
      <div className="landing-canvas">
        <SceneBoundary>
          {reducedMotion || !sceneVisible || !sceneEnhancementReady ? (
            <StaticCity />
          ) : (
            <>
            <Canvas
              shadows
              dpr={[1, 1.5]}
              camera={{ position: [5.6, 4.3, 13.8], fov: 38, near: 0.1, far: 100 }}
              gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
              onCreated={({ gl }) => {
                setSceneReady(false);
                gl.shadowMap.autoUpdate = false;
                gl.shadowMap.needsUpdate = true;
                gl.shadowMap.type = PCFShadowMap;
                gl.domElement.setAttribute("role", "img");
                gl.domElement.setAttribute(
                  "aria-label",
                  "Diorama kota 3D dengan saluran air reflektif. Gulir memutari permukiman, masuk ke aliran, lalu naik kembali ke permukaan kota.",
                );
              }}
            >
              <CinematicModel progress={progress} reducedMotion={Boolean(systemReducedMotion)} onFirstFrame={() => setSceneReady(true)} />
            </Canvas>
            {!sceneReady && <div className="landing-scene-loading" aria-hidden="true"><StaticCity titleId="loading-city" /></div>}
            </>
          )}
        </SceneBoundary>
      </div>
      <p id="landing-scene-summary" className="sr-only">
        Diorama kota dan potongan drainase dengan material beton, logam, serta air reflektif. Kamera menari data di antara kota, titik laporan, dan aliran, lalu kembali ke permukaan.
      </p>
      <motion.div
        className="landing-scene-progress"
        aria-hidden="true"
        initial={false}
      >
        {SCENE_COPY.map((copy, index) => (
          <motion.span
            key={copy}
            className={index === stage ? "is-active" : undefined}
            animate={{ opacity: index === stage ? 1 : 0.7 }}
          >
            {copy}
          </motion.span>
        ))}
      </motion.div>
    </div>
  );
}
