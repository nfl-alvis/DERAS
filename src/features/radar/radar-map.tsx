/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useRef } from "react";
import L, { type LatLngBoundsExpression } from "leaflet";
import { Circle, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, ZoomControl } from "react-leaflet";
import { ArrowUpRight, CloudRain, LocateFixed, Sparkles } from "lucide-react";
import { RISK_COLORS, type Report, type ZoneSnapshot } from "@/types/deras";
import { issueLabel } from "./formatters";
import styles from "./radar.module.css";
import "leaflet/dist/leaflet.css";

interface RadarMapProps {
  zones: ZoneSnapshot[];
  reports: Report[];
  selectedZoneId: string | null;
  onSelectZone: (id: string) => void;
  onOpenReport: (report: Report) => void;
}

function MapEffects({ zones, selectedZoneId }: Pick<RadarMapProps, "zones" | "selectedZoneId">) {
  const map = useMap();
  const initialized = useRef(false);

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (initialized.current || zones.length === 0) return;
    const bounds: LatLngBoundsExpression = zones.map((zone) => [zone.lat, zone.lng]);
    map.fitBounds(bounds, { padding: [42, 42], maxZoom: 14 });
    initialized.current = true;
  }, [map, zones]);

  useEffect(() => {
    const selected = zones.find((zone) => zone.id === selectedZoneId);
    if (selected) map.flyTo([selected.lat, selected.lng], 14, { duration: 0.65 });
  }, [map, selectedZoneId, zones]);

  return null;
}

function FitZonesButton({ zones }: { zones: ZoneSnapshot[] }) {
  const map = useMap();
  return (
    <button
      type="button"
      className={styles.mapControl}
      aria-label="Tampilkan seluruh zona"
      title="Tampilkan seluruh zona"
      disabled={zones.length === 0}
      onClick={() => {
        if (zones.length === 1) map.flyTo([zones[0].lat, zones[0].lng], 14);
        else map.fitBounds(zones.map((zone) => [zone.lat, zone.lng]), { padding: [42, 42], maxZoom: 14 });
      }}
    >
      <LocateFixed aria-hidden="true" />
    </button>
  );
}

export default function RadarMap({ zones, reports, selectedZoneId, onSelectZone, onOpenReport }: RadarMapProps) {
  const defaultCenter: [number, number] = [
    Number(process.env.NEXT_PUBLIC_DEFAULT_MAP_LAT) || -7.9839,
    Number(process.env.NEXT_PUBLIC_DEFAULT_MAP_LNG) || 112.6214,
  ];
  const defaultZoom = Number(process.env.NEXT_PUBLIC_DEFAULT_MAP_ZOOM) || 13;
  const reportIcons = useMemo(
    () => ({
      ringan: L.divIcon({ className: styles.reportIcon, html: '<span class="report-dot report-dot--low"></span>', iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] }),
      sedang: L.divIcon({ className: styles.reportIcon, html: '<span class="report-dot report-dot--medium"></span>', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -15] }),
      parah: L.divIcon({ className: styles.reportIcon, html: '<span class="report-dot report-dot--high"></span>', iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -17] }),
    }),
    [],
  );
  const visibleReports = reports.filter((report) => report.ai_verified && report.verification_status === "verified" && report.status !== "ditolak");
  const zoneById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones]);

  return (
    <div className={styles.mapFrame}>
      <MapContainer
        center={defaultCenter}
        zoom={defaultZoom}
        zoomControl={false}
        className={styles.map}
        scrollWheelZoom
        worldCopyJump
        aria-label="Peta interaktif risiko drainase dan laporan warga"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          subdomains="abcd"
          maxZoom={20}
        />
        <ZoomControl position="bottomright" />
        <MapEffects zones={zones} selectedZoneId={selectedZoneId} />
        <div className={styles.fitControl}><FitZonesButton zones={zones} /></div>
        {zones.map((zone) => (
          <Circle
            key={zone.id}
            center={[zone.lat, zone.lng]}
            radius={Math.max(zone.radius_meters, 150)}
            pathOptions={{
              color: RISK_COLORS[zone.status],
              fillColor: RISK_COLORS[zone.status],
              fillOpacity: selectedZoneId === zone.id ? 0.25 : 0.13,
              opacity: selectedZoneId === zone.id ? 0.95 : 0.65,
              weight: selectedZoneId === zone.id ? 2.5 : 1.5,
              className: zone.status === "siaga" ? styles.siagaCircle : "",
            }}
            eventHandlers={{ click: () => onSelectZone(zone.id) }}
          >
            <Tooltip direction="top" opacity={1} className={styles.zoneTooltip}>
              <strong>{zone.name}</strong>
              <span>{zone.status.toUpperCase()} · Skor {zone.risk_score}</span>
            </Tooltip>
          </Circle>
        ))}
        {visibleReports.map((report) => (
          <Marker
            key={report.id}
            position={[report.lat, report.lng]}
            icon={reportIcons[report.severity ?? "ringan"]}
            keyboard
            title={`${issueLabel(report.issue_type)} — ${report.severity ?? "belum dinilai"}`}
            alt={`Laporan ${issueLabel(report.issue_type)}`}
            zIndexOffset={report.severity === "parah" ? 500 : 0}
          >
            <Popup className={styles.reportPopup} minWidth={260} maxWidth={300}>
              <article>
                <div className={styles.popupImageWrap}>
                  <img src={report.image_url} alt={`Foto ${issueLabel(report.issue_type).toLowerCase()}`} className={styles.popupImage} loading="lazy" />
                  <span className={styles.popupVerified}><Sparkles size={12} aria-hidden="true" /> AI terverifikasi</span>
                </div>
                <div className={styles.popupBody}>
                  <p className={styles.popupLocation}>{report.zone_id ? zoneById.get(report.zone_id)?.name ?? "Lokasi terlapor" : "Lokasi terlapor"}</p>
                  <h3>{issueLabel(report.issue_type)}</h3>
                  <p>{report.ai_summary ?? report.description}</p>
                  <div className={styles.popupMeta}>
                    <span className={`severity severity--${report.severity}`}>{report.severity ?? "belum dinilai"}</span>
                    {report.zone_id && zoneById.get(report.zone_id) && <span><CloudRain size={12} aria-hidden="true" /> Risiko {zoneById.get(report.zone_id)?.risk_score}</span>}
                  </div>
                  <button type="button" className={styles.popupAction} onClick={() => onOpenReport(report)}>
                    Buka analisis AI <ArrowUpRight size={15} aria-hidden="true" />
                  </button>
                </div>
              </article>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      <div className={styles.mapLegend} aria-label="Legenda risiko">
        {(["aman", "waspada", "siaga"] as const).map((status) => (
          <span key={status}><i style={{ backgroundColor: RISK_COLORS[status] }} />{status === "siaga" ? "SIAGA BANJIR" : status.toUpperCase()}</span>
        ))}
      </div>
      <div className={styles.mapHint}>Area = radius risiko · Titik = laporan terverifikasi</div>
    </div>
  );
}
