"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { PCFShadowMap } from "three";
import { motion, useMotionValueEvent, useReducedMotion, type MotionValue } from "motion/react";
import { StaticCity } from "./cinematic-model";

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
  render() {
    return this.state.failed ? <StaticCity /> : this.props.children;
  }
}

const SCENE_COPY = [
  "Seluruh kota, dalam satu pandangan",
  "Hambatan ditemukan warga",
  "Risiko dihitung secara transparan",
  "Peringatan sampai kepada warga",
];

export function LandingCinematic({ progress }: {
  progress: MotionValue<number>;
}) {
  const systemReducedMotion = useReducedMotion();
  const [stage, setStage] = useState(0);
  const [sceneVisible, setSceneVisible] = useState(false);
  const [sceneEnhancementReady, setSceneEnhancementReady] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setSceneVisible(entry.isIntersecting), { threshold: 0.01 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useMotionValueEvent(progress, "change", (value) => {
    setStage(Math.min(3, Math.max(0, Math.floor(value * 4))));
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
    <div ref={hostRef} className="landing-world" aria-describedby="landing-scene-summary">
      <div className="landing-scene-stage" aria-live="polite">
        <span className={`landing-scene-dot ${stage === 3 ? "is-alert" : ""}`} />
        <span>{SCENE_COPY[stage]}</span>
      </div>
      <div className="landing-canvas">
        <SceneBoundary>
          {reducedMotion || !sceneVisible || !sceneEnhancementReady ? (
            <StaticCity />
          ) : (
            <Canvas
              shadows
              dpr={[1, 1.5]}
              camera={{ position: [10.5, 9.5, 11.5], fov: 35, near: 0.1, far: 80 }}
              gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
              onCreated={({ gl }) => {
                gl.shadowMap.autoUpdate = false;
                gl.shadowMap.needsUpdate = true;
                gl.shadowMap.type = PCFShadowMap;
                gl.domElement.setAttribute("role", "img");
                gl.domElement.setAttribute(
                  "aria-label",
                  "Miniatur 3D Kota Malang. Scroll membawa kamera dari kota ke laporan sumbatan, analisis risiko, lalu peringatan dini.",
                );
              }}
            >
              <CinematicModel progress={progress} reducedMotion={Boolean(systemReducedMotion)} />
            </Canvas>
          )}
        </SceneBoundary>
      </div>
      <p id="landing-scene-summary" className="sr-only">
        Sebuah kota miniatur dengan bangunan tanah liat, pepohonan, dan saluran biru. Narasi visual bergerak dari pelaporan drainase warga, kalkulasi risiko, sampai peringatan banjir.
      </p>
      <motion.div
        className="landing-scene-progress"
        aria-hidden="true"
        initial={false}
      >
        {SCENE_COPY.map((copy, index) => (
          <motion.span
            key={copy}
            animate={{ opacity: index === stage ? 1 : 0.34 }}
          >
            {copy}
          </motion.span>
        ))}
      </motion.div>
    </div>
  );
}
