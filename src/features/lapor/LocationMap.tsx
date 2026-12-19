"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { Coordinates } from "./use-geolocation";
import { DEFAULT_CENTER } from "./format";
import { isValidCoordinates } from "./use-geolocation";
import "leaflet/dist/leaflet.css";

type LocationMapProps = {
  coordinates: Coordinates | null;
  onChange: (lat: number, lng: number) => void;
};

function PositionController({ position }: { position: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      map.flyTo(position, Math.max(map.getZoom(), 16), { duration: 0.45 });
    });
    return () => cancelAnimationFrame(frame);
  }, [map, position]);
  return null;
}

function ResizeMapToVisibleContainer() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const frame = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    if (typeof ResizeObserver === "undefined") {
      return () => cancelAnimationFrame(frame);
    }
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);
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

export default function LocationMap({ coordinates, onChange }: LocationMapProps) {
  const position = useMemo<[number, number]>(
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
        html: '<span class="deras-leaflet-pin" aria-hidden="true"></span>',
        iconSize: [36, 44],
        iconAnchor: [18, 40],
      }),
    [],
  );

  return (
    <div className="lapor-map" role="region" aria-label="Peta pemilihan titik laporan">
      <MapContainer center={position} zoom={isValidCoordinates(coordinates) ? 17 : 13} scrollWheelZoom={false} className="lapor-map-canvas">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        <MapClickHandler onChange={onChange} />
        <ResizeMapToVisibleContainer />
        {coordinates && isValidCoordinates(coordinates) ? (
          <>
            <PositionController position={position} />
            <Marker
              position={position}
              icon={pinIcon}
              draggable
              keyboard
              title="Geser untuk memperbaiki titik"
              eventHandlers={{
                dragend: (event) => {
                  const point = event.target.getLatLng();
                  onChange(point.lat, point.lng);
                },
              }}
            />
            {coordinates.source === "gps" && coordinates.accuracy ? (
              <Circle
                center={position}
                radius={Math.min(coordinates.accuracy, 250)}
                pathOptions={{ color: "#0f766e", fillColor: "#14b8a6", fillOpacity: 0.1, weight: 1 }}
              />
            ) : null}
          </>
        ) : null}
      </MapContainer>
      <p className="lapor-map-hint">Ketuk peta atau geser pin untuk menentukan titik kejadian.</p>
    </div>
  );
}
