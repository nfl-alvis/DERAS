"use client";

import { useCallback, useState } from "react";

export type Coordinates = {
  lat: number;
  lng: number;
  accuracy: number | null;
  source: "gps" | "manual";
  capturedAt: string;
};

export type LocationStatus = "idle" | "locating" | "ready" | "error";

export function isValidCoordinates(value: unknown): value is { lat: number; lng: number } {
  if (!value || typeof value !== "object") return false;
  const point = value as { lat?: unknown; lng?: unknown };
  return (
    typeof point.lat === "number" && Number.isFinite(point.lat) && point.lat >= -90 && point.lat <= 90 &&
    typeof point.lng === "number" && Number.isFinite(point.lng) && point.lng >= -180 && point.lng <= 180
  );
}

export function useGeolocation() {
  const [coordinates, setCoordinates] = useState<Coordinates | null>(null);
  const [status, setStatus] = useState<LocationStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const requestLocation = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setStatus("error");
      setError("Browser ini tidak menyediakan GPS. Ketuk peta untuk memilih titik laporan.");
      return;
    }

    setStatus("locating");
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!isValidCoordinates({ lat: position.coords.latitude, lng: position.coords.longitude })) {
          setCoordinates(null);
          setStatus("error");
          setError("Koordinat GPS tidak valid. Ketuk peta untuk memilih titik laporan secara manual.");
          return;
        }
        setCoordinates({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          source: "gps",
          capturedAt: new Date(position.timestamp).toISOString(),
        });
        setStatus("ready");
      },
      (positionError) => {
        const messages: Record<number, string> = {
          1: "Izin lokasi belum diberikan. Aktifkan izin lokasi atau pilih titik secara manual di peta.",
          2: "Lokasi belum dapat ditentukan. Pastikan GPS aktif, lalu coba lagi atau pilih titik di peta.",
          3: "Pencarian GPS terlalu lama. Coba lagi di area terbuka atau pilih titik secara manual.",
        };
        setStatus("error");
        setError(messages[positionError.code] ?? "GPS tidak tersedia. Pilih titik laporan melalui peta.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  }, []);

  const setManualLocation = useCallback((lat: number, lng: number) => {
    if (!isValidCoordinates({ lat, lng })) {
      setCoordinates(null);
      setStatus("error");
      setError("Koordinat titik tidak valid. Pilih kembali titik kejadian.");
      return;
    }
    setCoordinates({ lat, lng, accuracy: null, source: "manual", capturedAt: new Date().toISOString() });
    setStatus("ready");
    setError(null);
  }, []);

  return { coordinates, status, error, requestLocation, setManualLocation };
}
