"use client";

import Image from "next/image";

/** A locally rendered still, used without starting WebGL for reduced-motion/loading/fallback. */
export function StaticCity({ titleId = "static-city" }: { titleId?: string }) {
  return (
    <Image
      id={`${titleId}-image`}
      className="landing-static-city"
      src="/illustrations/drainage-poster.jpg"
      alt="Ilustrasi potongan saluran drainase dengan jeruji baja tetap dan sampah pada aliran air."
      width={1280}
      height={720}
      sizes="100vw"
      unoptimized
      preload
    />
  );
}
