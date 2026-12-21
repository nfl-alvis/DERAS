"use client";

import dynamic from "next/dynamic";
import { Component, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { ACESFilmicToneMapping, PCFShadowMap } from "three";
import { useReducedMotion, type MotionValue } from "motion/react";
import { StaticCity } from "./static-city";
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
  const [sceneVisible, setSceneVisible] = useState(true);
  const [hasEnteredView, setHasEnteredView] = useState(false);
  const [sceneEnhancementReady, setSceneEnhancementReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const cleanupContextRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const syncViewport = () => setIsMobileViewport(mq.matches);
    syncViewport();
    mq.addEventListener("change", syncViewport);

    type NetworkInfo = {
      saveData?: boolean;
      effectiveType?: string;
      addEventListener?: (type: string, listener: () => void) => void;
      removeEventListener?: (type: string, listener: () => void) => void;
    };
    const nav = navigator as Navigator & { connection?: NetworkInfo };
    const connection = nav.connection;
    const syncConnection = () => {
      setLowBandwidth(Boolean(connection?.saveData || connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g"));
    };
    syncConnection();
    connection?.addEventListener?.("change", syncConnection);

    return () => {
      mq.removeEventListener("change", syncViewport);
      connection?.removeEventListener?.("change", syncConnection);
    };
  }, []);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = entry.isIntersecting;
        setSceneVisible(visible);
        if (visible) setHasEnteredView(true);
      },
      { threshold: 0.01 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (systemReducedMotion !== false || lowBandwidth || !hasEnteredView || sceneEnhancementReady) return;
    const frame = window.requestAnimationFrame(() => setSceneEnhancementReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, [hasEnteredView, lowBandwidth, sceneEnhancementReady, systemReducedMotion]);

  useEffect(() => () => {
    cleanupContextRef.current?.();
    cleanupContextRef.current = null;
  }, []);

  const reducedMotion = systemReducedMotion ?? true;
  const shouldMountCanvas = !reducedMotion && !lowBandwidth && hasEnteredView && sceneEnhancementReady;

  return (
    <div
      ref={hostRef}
      className="landing-world"
      aria-describedby="landing-scene-summary"
      data-scene-ready={sceneReady && !contextLost}
    >
      <div className="landing-canvas">
        <SceneBoundary>
          {!shouldMountCanvas ? (
            <StaticCity />
          ) : (
            <>
              <Canvas
                frameloop={sceneVisible && !contextLost ? "always" : "never"}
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
                  setContextLost(false);
                  gl.shadowMap.autoUpdate = false;
                  gl.shadowMap.needsUpdate = true;
                  gl.shadowMap.type = PCFShadowMap;
                  gl.domElement.setAttribute("role", "img");
                  gl.domElement.setAttribute(
                    "aria-label",
                    "Kamera bergerak maju melewati celah jeruji drainase baja tetap, menyusuri aliran air hujan dengan sampah menuju jeruji, hingga keluar ke saluran sungai dan jembatan rangka baja.",
                  );

                  cleanupContextRef.current?.();
                  const onLost = (event: Event) => {
                    event.preventDefault();
                    setContextLost(true);
                    console.warn("[DERAS 3D] WebGL context lost; showing static fallback until restored.");
                  };
                  const onRestored = () => {
                    setContextLost(false);
                    gl.shadowMap.needsUpdate = true;
                  };
                  gl.domElement.addEventListener("webglcontextlost", onLost, false);
                  gl.domElement.addEventListener("webglcontextrestored", onRestored, false);
                  cleanupContextRef.current = () => {
                    gl.domElement.removeEventListener("webglcontextlost", onLost, false);
                    gl.domElement.removeEventListener("webglcontextrestored", onRestored, false);
                  };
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
              {(!sceneReady || contextLost) && (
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
