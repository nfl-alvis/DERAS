"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L, { type LatLngBoundsExpression } from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { LocateFixed } from "lucide-react";
import { MalangRegionLayer } from "@/components/malang-region-layer";
import { type ZoneSnapshot } from "@/types/deras";
import type { Coordinates } from "./use-geolocation";
import { DEFAULT_CENTER } from "./format";
import { isValidCoordinates } from "./use-geolocation";
import "leaflet/dist/leaflet.css";

type BasemapKey = "dark" | "street" | "satellite";

const BASEMAPS: Record<BasemapKey, { label: string; url: string; attribution: string; maxNativeZoom: number }> = {
  dark: {
    label: "Gelap",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    maxNativeZoom: 16,
  },
  street: {
    label: "Jalan",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    maxNativeZoom: 19,
  },
  satellite: {
    label: "Satelit",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{x}/{y}",
    attribution: 'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>',
    maxNativeZoom: 18,
  },
};

type LocationMapProps = {
  coordinates: Coordinates | null;
  zones?: ZoneSnapshot[];
  nearestZoneId?: string | null;
  locating?: boolean;
  onLocate?: () => void;
  onChange: (lat: number, lng: number) => void;
};

function PositionController({
  coordinates,
  zones,
}: {
  coordinates: Coordinates | null;
  zones: ZoneSnapshot[];
}) {
  const map = useMap();
  const fittedInitial = useRef(false);
  const lastTarget = useRef<string>("");

  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(container);
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (coordinates && isValidCoordinates(coordinates)) {
      const key = `${coordinates.lat.toFixed(5)},${coordinates.lng.toFixed(5)}`;
      if (lastTarget.current === key) return;
      lastTarget.current = key;
      const zoom = Math.max(map.getZoom(), 15);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        map.setView([coordinates.lat, coordinates.lng], zoom);
      } else {
        map.flyTo([coordinates.lat, coordinates.lng], zoom, { duration: 0.55 });
      }
      fittedInitial.current = true;
      return;
    }

    if (!fittedInitial.current && zones.length > 0) {
      const bounds: LatLngBoundsExpression = zones.map((zone) => [zone.lat, zone.lng]);
      map.fitBounds(bounds, {
        padding: [44, 44],
        maxZoom: 13,
        animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
      fittedInitial.current = true;
    }
  }, [coordinates, map, zones]);

  return null;
}

function MapClickHandler({ onChange }: Pick<LocationMapProps, "onChange">) {
  useMapEvents({
    click(event) {
      onChange(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function MapHudControls({
  basemap,
  onBasemapChange,
  locating,
  onLocate,
}: {
  basemap: BasemapKey;
  onBasemapChange: (next: BasemapKey) => void;
  locating?: boolean;
  onLocate?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);

  return (
    <div ref={ref} className="lapor-map-hud-controls">
      <div className="lapor-layer-switcher" role="group" aria-label="Pilih gaya peta">
        {(["dark", "street", "satellite"] as BasemapKey[]).map((key) => (
          <button
            key={key}
            type="button"
            className={basemap === key ? "lapor-layer-active" : ""}
            onClick={() => onBasemapChange(key)}
            aria-pressed={basemap === key}
          >
            {BASEMAPS[key].label}
          </button>
        ))}
      </div>
      {onLocate ? (
        <button
          type="button"
          className="lapor-map-gps-pill"
          onClick={onLocate}
          disabled={locating}
          aria-label="Pusatkan ke GPS saya"
        >
          <LocateFixed size={15} className={locating ? "lapor-spin" : ""} aria-hidden="true" />
          <span>{locating ? "Mencari..." : "GPS Saya"}</span>
        </button>
      ) : null}
    </div>
  );
}

const BASEMAP_STORAGE_KEY = "deras.basemap.v1";

export default function LocationMap({
  coordinates,
  zones = [],
  nearestZoneId = null,
  locating = false,
  onLocate,
  onChange,
}: LocationMapProps) {
  const [basemap, setBasemap] = useState<BasemapKey>(() => {
    if (typeof window === "undefined") return "dark";
    try {
      const saved = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
      return saved === "dark" || saved === "street" || saved === "satellite" ? saved : "dark";
    } catch {
      return "dark";
    }
  });
  const [tileError, setTileError] = useState(false);
  const errorCountRef = useRef(0);

  const activeLayer = BASEMAPS[basemap];
  const center = useMemo<[number, number]>(
    () => [
      coordinates && isValidCoordinates(coordinates) ? coordinates.lat : DEFAULT_CENTER.lat,
      coordinates && isValidCoordinates(coordinates) ? coordinates.lng : DEFAULT_CENTER.lng,
    ],
    [coordinates],
  );

  const pinIcon = useMemo(
    () =>
      L.divIcon({
        className: "deras-leaflet-icon",
        html: '<span class="deras-target-pulse" aria-hidden="true"></span><span class="deras-leaflet-pin" aria-hidden="true"></span>',
        iconSize: [38, 44],
        iconAnchor: [19, 40],
      }),
    [],
  );

  return (
    <div className="lapor-map-stage" role="region" aria-label="Peta interaktif penentuan titik laporan dan risiko zona">
      <MapContainer
        center={center}
        zoom={isValidCoordinates(coordinates) ? 15 : 13}
        maxZoom={19}
        zoomControl={false}
        scrollWheelZoom
        className="lapor-map-canvas"
      >
        <ZoomControl position="bottomleft" />
        <TileLayer
          key={basemap}
          eventHandlers={{
            tileerror: () => {
              errorCountRef.current += 1;
              if (basemap !== "street" && errorCountRef.current >= 3) {
                errorCountRef.current = 0;
                setTileError(false);
                setBasemap("street");
              } else {
                setTileError(true);
              }
            },
            tileload: () => {
              errorCountRef.current = 0;
              setTileError(false);
            },
          }}
          attribution={activeLayer.attribution}
          url={activeLayer.url}
          maxNativeZoom={activeLayer.maxNativeZoom}
          maxZoom={19}
        />

        <MalangRegionLayer
          zones={zones}
          selectedZoneId={nearestZoneId}
          basemap={basemap}
          onSelectZone={(_zoneId, latlng) => onChange(latlng.lat, latlng.lng)}
          onClickUnmonitored={(latlng) => onChange(latlng.lat, latlng.lng)}
          showLabels
        />

        <MapClickHandler onChange={onChange} />
        <PositionController coordinates={coordinates} zones={zones} />

        {coordinates && isValidCoordinates(coordinates) ? (
          <>
            <Marker
              position={[coordinates.lat, coordinates.lng]}
              icon={pinIcon}
              draggable
              keyboard
              title="Geser pin untuk menyesuaikan titik kejadian"
              eventHandlers={{
                dragend: (event) => {
                  const point = event.target.getLatLng();
                  onChange(point.lat, point.lng);
                },
              }}
            />
            {coordinates.source === "gps" && coordinates.accuracy ? (
              <Circle
                center={[coordinates.lat, coordinates.lng]}
                radius={Math.min(coordinates.accuracy, 220)}
                interactive={false}
                pathOptions={{ color: "#38bdf8", fillColor: "#38bdf8", fillOpacity: 0.12, weight: 1.5 }}
              />
            ) : null}
          </>
        ) : null}

        <MapHudControls
          basemap={basemap}
          onBasemapChange={(next) => {
            errorCountRef.current = 0;
            setTileError(false);
            setBasemap(next);
            try {
              window.localStorage.setItem(BASEMAP_STORAGE_KEY, next);
            } catch {
              // Ignore storage restrictions.
            }
          }}
          locating={locating}
          onLocate={onLocate}
        />
      </MapContainer>

      <div className="lapor-map-bottom-strip">
        <span>Ketuk di mana saja pada peta atau geser pin untuk menandai saluran/genangan</span>
        {tileError ? <span className="lapor-tile-warn">Sebagian tile gagal dimuat</span> : null}
      </div>
    </div>
  );
}
