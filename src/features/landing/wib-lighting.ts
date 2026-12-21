export type WibPeriod = "pagi" | "siang" | "sore" | "malam";

export interface WibLightingPreset {
  period: WibPeriod;
  label: string;
  skyColor: string;
  fogColor: string;
  fogDensity: number;
  showHdriBackground: boolean;
  envIntensity: number;
  exposure: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  exitRimColor: string;
  exitRimIntensity: number;
  waterBounceColor: string;
  waterBounceIntensity: number;
  exitBounceColor: string;
  exitBounceIntensity: number;
  lampEmissive: number;
  lampGlowOpacity: number;
  lampPoolIntensity: number;
  windowEmissive: number;
  waterDepthScale: number;
  waterCausticScale: number;
  waterFoamScale: number;
  waterEnvIntensity: number;
  mistOpacity: number;
  mistColor: string;
}

/** Returns fractional hour (0..23.99) strictly in WIB (Asia/Jakarta, UTC+7). */
export function getWibHour(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const rawHour = Number(parts.find((p) => p.type === "hour")?.value ?? 12);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  return hour + minute / 60;
}

export function getWibPeriod(hour: number): WibPeriod {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 10.5) return "pagi";
  if (h >= 10.5 && h < 15.5) return "siang";
  if (h >= 15.5 && h < 18.5) return "sore";
  return "malam";
}

export const WIB_LIGHTING_PRESETS: Record<WibPeriod, WibLightingPreset> = {
  pagi: {
    period: "pagi",
    label: "Pagi",
    skyColor: "#4f6d7d",
    fogColor: "#4a6674",
    fogDensity: 0.029,
    showHdriBackground: true,
    envIntensity: 0.88,
    exposure: 1.1,
    hemiSky: "#d1e5f0",
    hemiGround: "#334239",
    hemiIntensity: 0.92,
    keyColor: "#ffe1bd",
    keyIntensity: 2.65,
    keyPosition: [-9, 10, 10],
    exitRimColor: "#c8e0eb",
    exitRimIntensity: 1.6,
    waterBounceColor: "#8ec4d1",
    waterBounceIntensity: 2.6,
    exitBounceColor: "#d4e6ec",
    exitBounceIntensity: 3.4,
    lampEmissive: 0.35,
    lampGlowOpacity: 0.03,
    lampPoolIntensity: 0,
    windowEmissive: 0.15,
    waterDepthScale: 0.9,
    waterCausticScale: 0.85,
    waterFoamScale: 0.9,
    waterEnvIntensity: 1.25,
    mistOpacity: 0.32,
    mistColor: "#d3e0e4",
  },
  siang: {
    period: "siang",
    label: "Siang",
    skyColor: "#506875",
    fogColor: "#3e5561",
    fogDensity: 0.026,
    showHdriBackground: true,
    envIntensity: 0.95,
    exposure: 1.12,
    hemiSky: "#cfe0e8",
    hemiGround: "#2f3d35",
    hemiIntensity: 0.96,
    keyColor: "#eef4f7",
    keyIntensity: 2.8,
    keyPosition: [-6, 15, 10],
    exitRimColor: "#c3dde6",
    exitRimIntensity: 1.65,
    waterBounceColor: "#80bcc9",
    waterBounceIntensity: 2.5,
    exitBounceColor: "#c5dfe6",
    exitBounceIntensity: 3.5,
    lampEmissive: 0.1,
    lampGlowOpacity: 0,
    lampPoolIntensity: 0,
    windowEmissive: 0.06,
    waterDepthScale: 1.0,
    waterCausticScale: 1.0,
    waterFoamScale: 1.0,
    waterEnvIntensity: 1.5,
    mistOpacity: 0.34,
    mistColor: "#dce8ec",
  },
  sore: {
    period: "sore",
    label: "Senja",
    skyColor: "#2d252b",
    fogColor: "#262129",
    fogDensity: 0.038,
    showHdriBackground: false,
    envIntensity: 0.56,
    exposure: 1.02,
    hemiSky: "#d49c89",
    hemiGround: "#211d20",
    hemiIntensity: 0.68,
    keyColor: "#ffab68",
    keyIntensity: 2.4,
    keyPosition: [-11, 5.5, 8],
    exitRimColor: "#e6a77e",
    exitRimIntensity: 1.45,
    waterBounceColor: "#889ab5",
    waterBounceIntensity: 2.1,
    exitBounceColor: "#e8b48c",
    exitBounceIntensity: 3.2,
    lampEmissive: 1.65,
    lampGlowOpacity: 0.16,
    lampPoolIntensity: 2.2,
    windowEmissive: 1.1,
    waterDepthScale: 0.48,
    waterCausticScale: 0.3,
    waterFoamScale: 0.52,
    waterEnvIntensity: 0.72,
    mistOpacity: 0.24,
    mistColor: "#9c8788",
  },
  malam: {
    period: "malam",
    label: "Malam",
    skyColor: "#040911",
    fogColor: "#050b14",
    fogDensity: 0.032,
    showHdriBackground: false,
    envIntensity: 0.12,
    exposure: 0.94,
    hemiSky: "#344f6e",
    hemiGround: "#080d12",
    hemiIntensity: 0.34,
    keyColor: "#7ea1c7",
    keyIntensity: 0.72,
    keyPosition: [-7, 13, 11],
    exitRimColor: "#5b7fa6",
    exitRimIntensity: 0.32,
    waterBounceColor: "#1f3f52",
    waterBounceIntensity: 0.35,
    exitBounceColor: "#d99d4e",
    exitBounceIntensity: 1.45,
    lampEmissive: 4.2,
    lampGlowOpacity: 0.5,
    lampPoolIntensity: 5.5,
    windowEmissive: 2.8,
    waterDepthScale: 0.05,
    waterCausticScale: 0.04,
    waterFoamScale: 0.14,
    waterEnvIntensity: 0.09,
    mistOpacity: 0.09,
    mistColor: "#13212d",
  },
};

export function getWibLightingPreset(date: Date = new Date()): WibLightingPreset {
  return WIB_LIGHTING_PRESETS[getWibPeriod(getWibHour(date))];
}

export function formatWibClock(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
