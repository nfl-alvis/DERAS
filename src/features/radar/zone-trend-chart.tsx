"use client";

import { useEffect, useMemo, useState } from "react";
import { TrendingUp } from "lucide-react";
import type { ZoneRiskHistoryPoint } from "@/types/deras";
import styles from "./radar.module.css";

interface ZoneTrendChartProps {
  zoneId: string;
  siagaThreshold: number;
  refreshToken: string;
}

const CHART_W = 296;
const CHART_H = 104;
const PAD_X = 6;
const PAD_TOP = 10;
const PAD_BOTTOM = 16;

function formatAxisTime(iso: string, range: "24h" | "7d"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (range === "7d") {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
    }).format(date);
  }
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function ZoneTrendChart({ zoneId, siagaThreshold, refreshToken }: ZoneTrendChartProps) {
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const [points, setPoints] = useState<ZoneRiskHistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch(`/api/zones/${zoneId}/history?range=${range}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { points?: ZoneRiskHistoryPoint[] } | null) => {
        if (!active) return;
        setPoints(Array.isArray(body?.points) ? body.points : []);
      })
      .catch(() => {
        if (active) setPoints([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [range, refreshToken, zoneId]);

  const metrics = useMemo(() => {
    if (points.length === 0) return null;
    const scores = points.map((p) => p.risk_score);
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const latest = points[points.length - 1];
    const scaleTop = Math.max(siagaThreshold + 2, max + 1, 8);
    const usableW = CHART_W - PAD_X * 2;
    const usableH = CHART_H - PAD_TOP - PAD_BOTTOM;

    const coords = points.map((p, idx) => {
      const ratio = points.length === 1 ? 0.5 : idx / (points.length - 1);
      const x = PAD_X + ratio * usableW;
      const y = PAD_TOP + usableH - (p.risk_score / scaleTop) * usableH;
      const rainH = (p.rain_score / scaleTop) * usableH;
      return { x, y, rainH, point: p };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(" ");
    const baselineY = PAD_TOP + usableH;
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
        : "";
    const thresholdY = PAD_TOP + usableH - (siagaThreshold / scaleTop) * usableH;
    const barW = Math.max(3, Math.min(10, usableW / Math.max(points.length * 1.9, 6)));

    return {
      min,
      max,
      latest,
      coords,
      linePath,
      areaPath,
      baselineY,
      thresholdY,
      barW,
      firstLabel: formatAxisTime(points[0].recorded_at, range),
      lastLabel: formatAxisTime(latest.recorded_at, range),
    };
  }, [points, range, siagaThreshold]);

  return (
    <div className={styles.trendSection}>
      <div className={styles.trendHead}>
        <h3>
          <TrendingUp size={13} aria-hidden="true" />
          Tren risiko
        </h3>
        <div className={styles.trendSwitch} role="group" aria-label="Rentang waktu tren risiko">
          {(["24h", "7d"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={range === key}
              className={range === key ? styles.trendSwitchActive : styles.trendSwitchBtn}
              onClick={() => {
                setLoading(true);
                setRange(key);
              }}
            >
              {key === "24h" ? "24 jam" : "7 hari"}
            </button>
          ))}
        </div>
      </div>

      {loading && points.length === 0 ? (
        <p className={styles.trendEmpty}>Memuat riwayat...</p>
      ) : !metrics ? (
        <p className={styles.trendEmpty}>Belum ada riwayat pada rentang ini.</p>
      ) : (
        <>
          <svg
            className={styles.trendSvg}
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            role="img"
            aria-label={`Grafik tren risiko ${range === "24h" ? "24 jam" : "7 hari"} terakhir, minimum ${metrics.min}, puncak ${metrics.max}, terkini ${metrics.latest.risk_score}`}
          >
            <line
              x1={PAD_X}
              x2={CHART_W - PAD_X}
              y1={metrics.thresholdY}
              y2={metrics.thresholdY}
              stroke="#ef4444"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.7"
            />
            {metrics.coords.map((c) => (
              <rect
                key={c.point.id}
                x={c.x - metrics.barW / 2}
                y={metrics.baselineY - c.rainH}
                width={metrics.barW}
                height={Math.max(2, c.rainH)}
                rx="1"
                fill="#598ba1"
                opacity="0.32"
              />
            ))}
            {metrics.areaPath ? (
              <path d={metrics.areaPath} fill="#f59e0b" opacity="0.14" />
            ) : null}
            {metrics.coords.length > 1 ? (
              <path
                d={metrics.linePath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null}
            {metrics.coords.map((c, idx) => (
              <circle
                key={`pt-${c.point.id}`}
                cx={c.x}
                cy={c.y}
                r={idx === metrics.coords.length - 1 ? 3.2 : 1.7}
                fill={c.point.status === "siaga" ? "#ef4444" : c.point.status === "waspada" ? "#f59e0b" : "#10b981"}
              />
            ))}
            <text x={PAD_X} y={CHART_H - 3} fill="#7d96a2" fontSize="9">{metrics.firstLabel}</text>
            <text x={CHART_W - PAD_X} y={CHART_H - 3} fill="#7d96a2" fontSize="9" textAnchor="end">{metrics.lastLabel}</text>
          </svg>
          <div className={styles.trendStats}>
            <span>Min <strong>{metrics.min}</strong></span>
            <span>Puncak <strong>{metrics.max}</strong></span>
            <span>Terkini <strong>{metrics.latest.risk_score}</strong></span>
          </div>
          {metrics.coords.length === 1 ? (
            <p className={styles.trendHint}>Titik baru tercatat otomatis tiap pembaruan cuaca BMKG atau perubahan status.</p>
          ) : null}
        </>
      )}
    </div>
  );
}
