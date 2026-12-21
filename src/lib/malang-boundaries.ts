import type { ZoneSnapshot } from "@/types/deras";

export interface KelurahanProperties {
  adm4_code: string;
  name: string;
  district_code: string;
  district: string;
  lat: number;
  lng: number;
}

export interface KecamatanProperties {
  district_code: string;
  name: string;
  lat: number;
  lng: number;
}

export interface GeoFeature<P> {
  type: "Feature";
  properties: P;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | GeoJSON.MultiLineString;
}

export interface GeoFeatureCollection<P> {
  type: "FeatureCollection";
  features: Array<GeoFeature<P>>;
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/^kelurahan\s+/i, "").replace(/\s+/g, " ");
}

/** Matches a GeoJSON kelurahan feature to a live DERAS zone by exact adm4_code, falling back to normalized name. */
export function matchZoneForFeature(
  properties: Pick<KelurahanProperties, "adm4_code" | "name">,
  zones: ZoneSnapshot[],
): ZoneSnapshot | null {
  const byCode = zones.find((zone) => zone.adm4_code === properties.adm4_code);
  if (byCode) return byCode;
  const target = normalizeName(properties.name);
  return zones.find((zone) => normalizeName(zone.name) === target) ?? null;
}

let cachedPromise: Promise<{
  kelurahan: GeoFeatureCollection<KelurahanProperties>;
  kecamatan: GeoFeatureCollection<KecamatanProperties>;
} | null> | null = null;

/** Fetches and caches Kota Malang administrative boundaries once per browser session. */
export function loadMalangBoundaries(): Promise<{
  kelurahan: GeoFeatureCollection<KelurahanProperties>;
  kecamatan: GeoFeatureCollection<KecamatanProperties>;
} | null> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      fetch("/geo/malang-kelurahan.geojson").then((res) => (res.ok ? res.json() : null)),
      fetch("/geo/malang-kecamatan.geojson").then((res) => (res.ok ? res.json() : null)),
    ])
      .then(([kelurahan, kecamatan]) => {
        if (!kelurahan?.features || !kecamatan?.features) return null;
        return {
          kelurahan: kelurahan as GeoFeatureCollection<KelurahanProperties>,
          kecamatan: kecamatan as GeoFeatureCollection<KecamatanProperties>,
        };
      })
      .catch(() => {
        cachedPromise = null;
        return null;
      });
  }
  return cachedPromise;
}
