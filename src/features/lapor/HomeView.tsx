"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import type { DashboardSnapshot, ZoneSnapshot } from "@/types/deras";
import { DEFAULT_CENTER, distanceInMeters, formatDateTime, formatDistance, riskLabels } from "./format";
import type { Coordinates } from "./use-geolocation";
import type { usePwa } from "./use-pwa";

export function nearestZone(zones: ZoneSnapshot[], point: { lat: number; lng: number }): ZoneSnapshot | null {
  if (zones.length === 0) return null;
  return zones.reduce((nearest, zone) =>
    distanceInMeters(point, zone) < distanceInMeters(point, nearest) ? zone : nearest,
  );
}

type ZoneTelemetryStripProps = {
  snapshot: DashboardSnapshot | null;
  loading: boolean;
  error: string | null;
  coordinates: Coordinates | null;
  pwa: ReturnType<typeof usePwa>;
  onRefresh: () => void;
};

export function ZoneTelemetryStrip({
  snapshot,
  loading,
  error,
  coordinates,
  pwa,
  onRefresh,
}: ZoneTelemetryStripProps) {
  const point = coordinates ?? DEFAULT_CENTER;
  const zone = snapshot ? nearestZone(snapshot.zones, point) : null;
  const distance = zone ? distanceInMeters(point, zone) : null;
  const [isMobileWeb, setIsMobileWeb] = useState(false);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 959px), (pointer: coarse)");
    const sync = () => setIsMobileWeb(mobileQuery.matches);
    sync();
    mobileQuery.addEventListener("change", sync);
    return () => mobileQuery.removeEventListener("change", sync);
  }, []);

  return (
    <div className="lapor-telemetry-block">
      {error && !snapshot ? (
        <div className="lapor-inline-error" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" onClick={onRefresh}>Coba lagi</button>
        </div>
      ) : zone ? (
        <section className="lapor-zone-hud" aria-labelledby="risk-heading">
          <div className="lapor-zone-hud-top">
            <div>
              <span className="lapor-hud-kicker">
                <i className={`lapor-dot-${zone.status}`} aria-hidden="true" />
                {coordinates ? `${formatDistance(distance ?? 0)} dari titikmu` : "Zona terdekat"}
              </span>
              <h2 id="risk-heading">{zone.name}</h2>
              <small>{zone.district}, {zone.city}</small>
            </div>

            <div className="lapor-zone-score-cluster">
              <div className={`lapor-score-pill lapor-risk-${zone.status}`}>
                <span>{riskLabels[zone.status]}</span>
                <strong className="tabular-nums">{zone.risk_score}</strong>
              </div>
              <button
                type="button"
                className="lapor-icon-btn"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Muat ulang data wilayah"
                title="Muat ulang data"
              >
                <RefreshCw size={15} className={loading ? "lapor-spin" : ""} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lapor-zone-metrics tabular-nums">
            <div>
              <span>Hujan</span>
              <strong>{zone.effective_weather_condition} (+{zone.effective_rain_score})</strong>
            </div>
            <div>
              <span>Laporan {zone.radius_meters >= 1000 ? `${Number((zone.radius_meters / 1000).toFixed(1))} km` : `${zone.radius_meters} m`}</span>
              <strong>+{zone.report_weight}</strong>
            </div>
            <div>
              <span>Status</span>
              <strong>
                {zone.status === "aman" ? (
                  <><ShieldCheck size={13} aria-hidden="true" /> Normal</>
                ) : (
                  <><AlertTriangle size={13} aria-hidden="true" /> {zone.status === "waspada" ? "Waspada" : "Siaga"}</>
                )}
              </strong>
            </div>
          </div>

          {zone.is_simulated ? (
            <p className="lapor-sim-tag"><Sparkles size={13} aria-hidden="true" /> SIMULASI DEMO aktif</p>
          ) : null}
        </section>
      ) : null}

      {snapshot?.alerts[0] ? (
        <div className={`lapor-alert-ticker lapor-alert-${snapshot.alerts[0].severity}`}>
          <Bell size={14} aria-hidden="true" />
          <p>
            {snapshot.alerts[0].triggered_by === "simulasi" ? "[SIMULASI] " : ""}
            <strong>{snapshot.alerts[0].title}</strong> · {snapshot.alerts[0].zone_name ?? "Kota Malang"}
          </p>
          <span className="tabular-nums">{formatDateTime(snapshot.alerts[0].created_at)}</span>
        </div>
      ) : null}

      <div className="lapor-hud-utility-row" id="notification-heading">
        <button
          type="button"
          className="lapor-notif-toggle"
          onClick={() => void pwa.requestNotifications()}
          disabled={pwa.notificationPermission === "granted" || pwa.notificationPermission === "denied" || pwa.notificationPermission === "unsupported"}
        >
          {pwa.notificationPermission === "granted" ? (
            <><CheckCircle2 size={14} aria-hidden="true" /> Notifikasi aktif</>
          ) : pwa.notificationPermission === "denied" || pwa.notificationPermission === "unsupported" ? (
            <><BellOff size={14} aria-hidden="true" /> Notifikasi nonaktif</>
          ) : (
            <><Bell size={14} aria-hidden="true" /> Aktifkan alert browser</>
          )}
        </button>

        <Link className="lapor-radar-chip" href="/dashboard">
          <span>Peta Radar penuh</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {pwa.notificationError ? <p className="lapor-field-error" role="alert">{pwa.notificationError}</p> : null}

      {isMobileWeb && !pwa.installed && pwa.installAvailable ? (
        <button className="lapor-install-card" type="button" onClick={() => void pwa.install()}>
          <Smartphone size={18} aria-hidden="true" />
          <span><strong>Pasang aplikasi DERAS</strong><small>Tambahkan pintasan ke layar utama ponsel.</small></span>
          <Download size={16} aria-hidden="true" />
        </button>
      ) : isMobileWeb && !pwa.installed ? (
        <div className="lapor-install-guide">
          <Smartphone size={16} aria-hidden="true" />
          <span>Pasang aplikasi DERAS lewat menu browser ponsel &rarr; Tambahkan ke Layar Utama.</span>
        </div>
      ) : null}
    </div>
  );
}
