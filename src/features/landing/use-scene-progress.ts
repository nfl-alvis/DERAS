"use client";

import { useEffect } from "react";
import { useMotionValue, type MotionValue } from "motion/react";
import type { RefObject } from "react";

/** Native document progress for a sticky scene, without making WebGL a scroll container. */
export function useSceneProgress(target: RefObject<HTMLElement | null>): MotionValue<number> {
  const progress = useMotionValue(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const element = target.current;
        if (!element) return;
        const rect = element.getBoundingClientRect();
        const travel = Math.max(1, element.offsetHeight - window.innerHeight);
        const value = Math.min(1, Math.max(0, -rect.top / travel));
        progress.set(value);
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    window.visualViewport?.addEventListener("resize", update);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver === "function" && target.current) {
      resizeObserver = new ResizeObserver(update);
      resizeObserver.observe(target.current);
    }
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      resizeObserver?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [progress, target]);

  return progress;
}
