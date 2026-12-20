"use client";

import dynamic from "next/dynamic";
import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { ACESFilmicToneMapping, PCFShadowMap } from "three";
import { useReducedMotion, type MotionValue } from "motion/react";
import { StaticCity } from "./cinematic-model";
import "./cinematic.css";

const CinematicModel = dynamic(
  () => import("./cinematic-model").then((module) => module.CinematicModel),
  {
    ssr: false,
    loading: () => null,
  },
);

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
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

export function LandingCinematic({
  progress,
}: {
  progress: MotionValue<number>;
}) {
  const systemReducedMotion = useReducedMotion();
  const [sceneVisible, setSceneVisible] = useState(false);
  const [sceneEnhancementReady, setSceneEnhancementReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
    if (nav.connection?.saveData || ["slow-2g", "2g"].includes(nav.connection?.effectiveType ?? "")) {
      queueMicrotask(() => setLowBandwidth(true));
    }
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setSceneVisible(entry.isIntersecting),
      { threshold: 0.01 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (systemReducedMotion || lowBandwidth || !sceneVisible || sceneEnhancementReady) return;
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(
        () => setSceneEnhancementReady(true),
        { timeout: 600 },
      );
      return () => window.cancelIdleCallback(handle);
    }
    const timeout = window.setTimeout(() => setSceneEnhancementReady(true), 250);
    return () => window.clearTimeout(timeout);
  }, [lowBandwidth, sceneEnhancementReady, sceneVisible, systemReducedMotion]);

  const reducedMotion = systemReducedMotion ?? true;
  return (
    <div
      ref={hostRef}
      className="landing-world"
      aria-describedby="landing-scene-summary"
      data-scene-ready={sceneReady}
    >
      <div className="landing-canvas">
        <SceneBoundary>
          {reducedMotion || lowBandwidth || !sceneVisible || !sceneEnhancementReady ? (
            <StaticCity />
          ) : (
            <>
              <Canvas
                shadows="percentage"
                dpr={isMobileViewport ? [1, 1.5] : [1, 2]}
                camera={{ position: [0, 0.75, 11.2], fov: 44, near: 0.03, far: 120 }}
                gl={{
                  antialias: true,
                  alpha: false,
                  powerPreference: "high-performance",
                  toneMapping: ACESFilmicToneMapping,
                  toneMappingExposure: 1.06,
                }}
                onCreated={({ gl }) => {
                  setSceneReady(false);
                  gl.shadowMap.autoUpdate = false;
                  gl.shadowMap.needsUpdate = true;
                  gl.shadowMap.type = PCFShadowMap;
                  gl.domElement.setAttribute("role", "img");
                  gl.domElement.setAttribute(
                    "aria-label",
                    "Kamera bergerak maju melewati celah jeruji drainase baja tetap, menyusuri aliran air hujan dengan sampah menuju jeruji, hingga keluar ke saluran sungai dan jembatan rangka baja.",
                  );
                }}
              >
                <Suspense fallback={null}>
                  <CinematicModel
                    progress={progress}
                    reducedMotion={Boolean(systemReducedMotion)}
                    onFirstFrame={() => setSceneReady(true)}
                  />
                </Suspense>
              </Canvas>
              {!sceneReady && (
                <div className="landing-scene-loading" aria-hidden="true">
                  <StaticCity titleId="loading-city" />
                </div>
              )}
            </>
          )}
        </SceneBoundary>
      </div>
      <p id="landing-scene-summary" className="sr-only">
        Potongan saluran drainase beton dan jeruji baja. Kamera bergerak melewati celah jeruji tetap, mengikuti aliran air, hingga keluar menuju jembatan rangka baja di sisi seberang.
      </p>
    </div>
  );
}
