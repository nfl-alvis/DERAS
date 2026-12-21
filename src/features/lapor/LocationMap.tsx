"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L, { type LatLngBoundsExpression } from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents, ZoomControl } from "react-leaflet";
import { LocateFixed } from "lucide-react";
import { RISK_COLORS, type ZoneSnapshot } from "@/types/deras";
import type { Coordinates } from "./use-geolocation";
import { DEFAULT_CENTER } from "./format";
import { isValidCoordinates } from "./use-geolocation";
import "leaflet/dist/leaflet.css";

type BasemapKey = "dark" | "street" | "satellite";

const BASEMAPS: Record<BasemapKey, { label: string; url: string; attribution: string; maxZoom: number }> = {
  dark: {
    label: "Gelap",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    attribution: 'Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    maxZoom: 16,
  },
  street: {
    label: "Jalan",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    maxZoom: 19,
  },
  satellite: {
    label: "Satelit",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{x}/{y}",
    attribution: 'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>',
    maxZoom: 18,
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

export default function LocationMap({
  coordinates,
  zones = [],
  nearestZoneId = null,
  locating = false,
  onLocate,
  onChange,
}: LocationMapProps) {
  const [basemap, setBasemap] = useState<BasemapKey>("dark");
  const [tileError, setTileError] = useState(false);
  const [fallbackStreet, setFallbackStreet] = useState(false);

  const activeLayer = BASEMAPS[fallbackStreet ? "street" : basemap];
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
        zoomControl={false}
        scrollWheelZoom
        className="lapor-map-canvas"
      >
        <ZoomControl position="bottomleft" />
        <TileLayer
          key={fallbackStreet ? "fallback-street" : basemap}
          eventHandlers={{
            tileerror: () => {
              if (!fallbackStreet && basemap !== "street") setFallbackStreet(true);
              else setTileError(true);
            },
            tileload: () => setTileError(false),
          }}
          attribution={activeLayer.attribution}
          url={activeLayer.url}
          maxZoom={activeLayer.maxZoom}
        />

        {zones.map((zone) => {
          const isNearest = zone.id === nearestZoneId;
          const color = RISK_COLORS[zone.status];
          return (
            <Circle
              key={zone.id}
              center={[zone.lat, zone.lng]}
              radius={zone.radius_meters || 1000}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: isNearest ? 0.18 : 0.08,
                weight: isNearest ? 2 : 1,
                dashArray: isNearest ? undefined : "4 4",
              }}
              eventHandlers={{
                click: (event) => onChange(event.latlng.lat, event.latlng.lng),
              }}
            >
              <Tooltip direction="top" opacity={0.92}>
                {zone.name} · {zone.status.toUpperCase()} ({zone.risk_score})
              </Tooltip>
            </Circle>
          );
        })}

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
                pathOptions={{ color: "#38bdf8", fillColor: "#38bdf8", fillOpacity: 0.12, weight: 1.5 }}
              />
            ) : null}
          </>
        ) : null}

        <MapHudControls
          basemap={basemap}
          onBasemapChange={(next) => {
            setFallbackStreet(false);
            setTileError(false);
            setBasemap(next);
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
