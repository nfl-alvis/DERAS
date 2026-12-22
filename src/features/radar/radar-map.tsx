/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L, { type LatLngBoundsExpression } from "leaflet";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap, ZoomControl } from "react-leaflet";
import { ArrowRight, CloudRain, LocateFixed, ShieldCheck } from "lucide-react";
import { MalangRegionLayer } from "@/components/malang-region-layer";
import type { KelurahanProperties } from "@/lib/malang-boundaries";
import { RISK_COLORS, type Report, type ZoneSnapshot } from "@/types/deras";
import { issueLabel } from "./formatters";
import styles from "./radar.module.css";
import "leaflet/dist/leaflet.css";

const BASEMAP_STORAGE_KEY = "deras.basemap.v1";

interface RadarMapProps {
  zones: ZoneSnapshot[];
  reports: Report[];
  selectedZoneId: string | null;
  highlightedAdm4?: string | null;
  isFiltered?: boolean;
  onSelectZone: (id: string) => void;
  onSelectUnmonitored?: (kelurahan: KelurahanProperties) => void;
  onOpenReport: (report: Report) => void;
}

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
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
    maxNativeZoom: 19,
  },
  satellite: {
    label: "Satelit",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: 'Imagery &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a>',
    maxNativeZoom: 18,
  },
};

function MapEffects({ zones, selectedZoneId }: Pick<RadarMapProps, "zones" | "selectedZoneId">) {
  const map = useMap();
  const initialized = useRef(false);
  const previousSelection = useRef(selectedZoneId);

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);

  useEffect(() => {
    if (initialized.current || zones.length === 0) return;
    const bounds: LatLngBoundsExpression = zones.map((zone) => [zone.lat, zone.lng]);
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 13, animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches });
    initialized.current = true;
  }, [map, zones]);

  useEffect(() => {
    const selected = zones.find((zone) => zone.id === selectedZoneId);
    if (!selected) return;
    const selectionChanged = previousSelection.current !== selectedZoneId;
    previousSelection.current = selectedZoneId;
    if (selectionChanged && initialized.current) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) map.setView([selected.lat, selected.lng], 14);
      else map.flyTo([selected.lat, selected.lng], 14, { duration: 0.65 });
    }
  }, [map, selectedZoneId, zones]);

  return null;
}

function LayerSwitcherControl({
  basemap,
  onChange,
}: {
  basemap: BasemapKey;
  onChange: (next: BasemapKey) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);
  return (
    <div ref={ref} className={styles.layerSwitcher} role="group" aria-label="Pilih layer peta">
      {(["dark", "street", "satellite"] as BasemapKey[]).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={basemap === key}
          className={basemap === key ? styles.layerButtonActive : styles.layerButton}
          onClick={() => onChange(key)}
        >
          {BASEMAPS[key].label}
        </button>
      ))}
    </div>
  );
}

function FitZonesButton({ zones }: { zones: ZoneSnapshot[] }) {
  const map = useMap();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
  }, []);
  return (
    <div ref={ref} className={styles.fitControl}>
      <button type="button" className={styles.mapControl} aria-label="Tampilkan seluruh zona" title="Tampilkan seluruh zona" disabled={zones.length === 0} onClick={() => {
        if (zones.length === 1) {
          if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) map.setView([zones[0].lat, zones[0].lng], 14);
          else map.flyTo([zones[0].lat, zones[0].lng], 14);
        } else {
          map.fitBounds(zones.map((zone) => [zone.lat, zone.lng]), { padding: [48, 48], maxZoom: 13, animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches });
        }
      }}><LocateFixed size={22} aria-hidden="true" /></button>
    </div>
  );
}

export default function RadarMap({ zones, reports, selectedZoneId, highlightedAdm4 = null, isFiltered = false, onSelectZone, onSelectUnmonitored, onOpenReport }: RadarMapProps) {
  const defaultCenter: [number, number] = [Number(process.env.NEXT_PUBLIC_DEFAULT_MAP_LAT) || -7.9839, Number(process.env.NEXT_PUBLIC_DEFAULT_MAP_LNG) || 112.6214];
  const defaultZoom = Number(process.env.NEXT_PUBLIC_DEFAULT_MAP_ZOOM) || 13;
  const [basemap, setBasemap] = useState<BasemapKey>(() => {
    if (typeof window === "undefined") return "dark";
    try {
      const saved = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
      return saved === "dark" || saved === "street" || saved === "satellite" ? saved : "dark";
    } catch {
      return "dark";
    }
  });
  const [mapError, setMapError] = useState(false);
  const errorCountRef = useRef(0);
  const persistBasemap = (next: BasemapKey) => {
    errorCountRef.current = 0;
    setMapError(false);
    setBasemap(next);
    try {
      window.localStorage.setItem(BASEMAP_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  };
  const reportIcons = useMemo(() => ({
    ringan: L.divIcon({ className: styles.reportIcon, html: '<span class="report-dot report-dot--low"></span>', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -18] }),
    sedang: L.divIcon({ className: styles.reportIcon, html: '<span class="report-dot report-dot--medium"></span>', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -19] }),
    parah: L.divIcon({ className: styles.reportIcon, html: '<span class="report-dot report-dot--high"></span>', iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -21] }),
  }), []);
  const visibleReports = reports.filter((report) => {
    if (!report.ai_verified || report.verification_status !== "verified" || report.status === "ditolak") {
      return false;
    }
    if (zones.length === 0) return !isFiltered && !report.zone_id;
    if (report.zone_id) return zones.some((z) => z.id === report.zone_id);
    return !isFiltered;
  });
  const zoneById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone])), [zones]);
  const activeTile = BASEMAPS[basemap];

  return (
    <div className={styles.mapFrame}>
      <MapContainer center={defaultCenter} zoom={defaultZoom} maxZoom={19} zoomControl={false} className={styles.map} scrollWheelZoom worldCopyJump aria-label="Peta interaktif risiko drainase dan laporan warga">
        <TileLayer
          key={basemap}
          eventHandlers={{
            tileerror: () => {
              errorCountRef.current += 1;
              if ((basemap === "dark" || basemap === "satellite") && errorCountRef.current >= 3) {
                errorCountRef.current = 0;
                setBasemap("street");
              } else {
                setMapError(true);
              }
            },
            tileload: () => {
              errorCountRef.current = 0;
              setMapError(false);
            },
          }}
          attribution={activeTile.attribution}
          url={activeTile.url}
          maxNativeZoom={activeTile.maxNativeZoom}
          maxZoom={19}
        />
        <ZoomControl position="bottomright" />
        <MapEffects zones={zones} selectedZoneId={selectedZoneId} />
        <LayerSwitcherControl
          basemap={basemap}
          onChange={persistBasemap}
        />
        <FitZonesButton zones={zones} />
        <MalangRegionLayer
          zones={zones}
          selectedZoneId={selectedZoneId}
          highlightedAdm4={highlightedAdm4}
          basemap={basemap}
          onSelectZone={(zoneId) => onSelectZone(zoneId)}
          onClickUnmonitored={(_latlng, props) => onSelectUnmonitored?.(props)}
          showLabels
        />
        {zones
          .filter((zone) => zone.id === selectedZoneId)
          .map((zone) => (
            <Circle
              key={`radius-${zone.id}`}
              center={[zone.lat, zone.lng]}
              radius={Math.max(zone.radius_meters, 150)}
              interactive={false}
              pathOptions={{
                color: RISK_COLORS[zone.status],
                fillColor: RISK_COLORS[zone.status],
                fillOpacity: 0.05,
                opacity: 0.72,
                weight: 1.5,
                dashArray: "5 5",
                className: zone.status === "siaga" ? styles.siagaCircle : "",
              }}
            />
          ))}
        {visibleReports.map((report) => (
          <Marker key={report.id} position={[report.lat, report.lng]} icon={reportIcons[report.severity ?? "ringan"]} keyboard title={`${issueLabel(report.issue_type)}: ${report.severity ?? "belum dinilai"}`} alt={`Laporan ${issueLabel(report.issue_type)}`} zIndexOffset={report.severity === "parah" ? 500 : 0}>
            <Popup className={styles.reportPopup} minWidth={300} maxWidth={340}>
              <article className={styles.popupArticle}>
                <div className={styles.popupImageWrap}><img src={report.image_url} alt={`Foto ${issueLabel(report.issue_type).toLowerCase()}`} className={styles.popupImage} loading="lazy" /><span className={styles.popupVerified}><ShieldCheck size={16} aria-hidden="true" />{report.verification_mode === "gemini" ? "Terverifikasi AI" : "Penapisan lokal"}</span></div>
                <div className={styles.popupBody}>
                  <p className={styles.popupLocation}>{report.zone_id ? zoneById.get(report.zone_id)?.name ?? "Lokasi terlapor" : "Lokasi terlapor"}</p>
                  <h3>{issueLabel(report.issue_type)}</h3>
                  <p>{report.ai_summary ?? report.description}</p>
                  <div className={styles.popupMeta}><span>Tingkat: {report.severity ?? "belum dinilai"}</span>{report.zone_id && zoneById.get(report.zone_id) && <span><CloudRain size={17} aria-hidden="true" />Risiko {zoneById.get(report.zone_id)?.risk_score}</span>}</div>
                  <button type="button" className={styles.popupAction} onClick={() => onOpenReport(report)}>{report.verification_mode === "gemini" ? "Buka analisis AI" : "Buka detail laporan"}<ArrowRight size={19} aria-hidden="true" /></button>
                </div>
              </article>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {mapError && <div className={styles.tileNotice} role="status">Sebagian tile peta tidak dapat dimuat. Coba pindah layer atau periksa koneksi.</div>}
      <div className={styles.mapControlBar}>
        <div className={styles.mapLegend} aria-label="Legenda risiko">
          {(["aman", "waspada", "siaga"] as const).map((status) => <span key={status}><i style={{ backgroundColor: RISK_COLORS[status] }} />{status === "siaga" ? "Siaga banjir" : status}</span>)}
          <span><i style={{ backgroundColor: basemap === "street" ? "rgba(51,65,85,0.22)" : "#1a252b", border: basemap === "street" ? "1px solid rgba(15,23,42,0.55)" : "1px solid rgba(148,179,191,0.55)" }} />Belum dipantau</span>
        </div>
        <span className={styles.mapHint}>Klik kelurahan atau titik laporan untuk detail</span>
      </div>
    </div>
  );
}
