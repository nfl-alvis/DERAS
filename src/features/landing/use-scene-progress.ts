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
        const top = element.getBoundingClientRect().top + window.scrollY;
        const travel = Math.max(1, element.offsetHeight - window.innerHeight);
        const value = Math.min(1, Math.max(0, (window.scrollY - top) / travel));
        progress.set(value);

      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      cancelAnimationFrame(frame);
    };
  }, [progress, target]);

  return progress;
}
