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

function pointInRing(lng: number, lat: number, ring: GeoJSON.Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Tests whether a lat/lng point falls inside a GeoJSON Polygon or MultiPolygon (with holes). */
export function pointInGeometry(
  lat: number,
  lng: number,
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | GeoJSON.MultiLineString,
): boolean {
  if (geometry.type === "Polygon") {
    const [outer, ...holes] = geometry.coordinates;
    if (!outer || !pointInRing(lng, lat, outer)) return false;
    return !holes.some((hole) => pointInRing(lng, lat, hole));
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.some(([outer, ...holes]) => {
      if (!outer || !pointInRing(lng, lat, outer)) return false;
      return !holes.some((hole) => pointInRing(lng, lat, hole));
    });
  }
  return false;
}

/** Finds the exact Kota Malang kelurahan polygon containing the given lat/lng coordinate. */
export function findKelurahanContainingPoint(
  lat: number,
  lng: number,
  features: Array<GeoFeature<KelurahanProperties>>,
): KelurahanProperties | null {
  for (const feature of features) {
    if (pointInGeometry(lat, lng, feature.geometry)) {
      return feature.properties;
    }
  }
  return null;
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
        if (!kelurahan?.features || !kecamatan?.features) {
          cachedPromise = null;
          return null;
        }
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
