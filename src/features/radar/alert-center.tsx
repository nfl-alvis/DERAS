"use client";

import { useState } from "react";
import { Bell, BellOff, BellRing, CheckCheck, Megaphone, ShieldAlert } from "lucide-react";
import type { Alert } from "@/types/deras";
import { formatDateTime, relativeTime } from "./formatters";
import styles from "./radar.module.css";

interface AlertCenterProps {
  alerts: Alert[];
}

export default function AlertCenter({ alerts }: AlertCenterProps) {
  const supported = typeof window !== "undefined" && "Notification" in window;
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() => supported ? Notification.permission : "unsupported");
  const sorted = [...alerts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const requestPermission = async () => {
    if (!supported) return;
    try {
      setPermission(await Notification.requestPermission());
    } catch {
      setPermission(Notification.permission);
    }
  };

  return (
    <section className={styles.alertPanel} aria-labelledby="alert-center-title">
      <div className="border-b border-slate-800/90 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-red-400/10 p-2 text-red-300"><BellRing size={17} aria-hidden="true" /></span>
            <div>
              <h2 id="alert-center-title" className="font-bold text-white">Pusat Alert</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">Peringatan dini otomatis</p>
            </div>
          </div>
          <span className={styles.countBadge}>{alerts.length}</span>
        </div>
        <div className={styles.notificationSetting}>
          <span className="flex items-center gap-2">
            {permission === "granted" ? <Bell size={14} aria-hidden="true" /> : <BellOff size={14} aria-hidden="true" />}
            {permission === "granted" ? "Notifikasi peramban aktif" : permission === "denied" ? "Notifikasi diblokir peramban" : permission === "unsupported" ? "Notifikasi tidak didukung" : "Aktifkan notifikasi sistem"}
          </span>
          {permission === "default" && <button type="button" onClick={() => void requestPermission()}>Izinkan</button>}
          {permission === "granted" && <CheckCheck size={15} className="text-emerald-400" aria-label="Izin diberikan" />}
        </div>
      </div>
      <div className={styles.alertList}>
        {sorted.length > 0 ? sorted.slice(0, 12).map((alert) => (
          <article key={alert.id} className={`${styles.alertCard} ${alert.severity === "siaga" ? styles.alertCritical : styles.alertWarning}`}>
            <div className={styles.alertIcon}>{alert.severity === "siaga" ? <ShieldAlert size={18} aria-hidden="true" /> : <Megaphone size={18} aria-hidden="true" />}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-red-300">{alert.zone_name || "Zona terpantau"}</span>
                <time className="shrink-0 text-[10px] text-slate-500" dateTime={alert.created_at} title={formatDateTime(alert.created_at)}>{relativeTime(alert.created_at)}</time>
              </div>
              <h3>{alert.title}</h3>
              <p>{alert.message}</p>
              <div className="mt-2.5 flex flex-wrap gap-2 text-[10px] font-semibold">
                <span className={styles.alertScore}>Risiko {alert.risk_score}</span>
                <span className={alert.triggered_by === "simulasi" ? styles.demoPill : styles.autoPill}>{alert.triggered_by === "simulasi" ? "SIMULASI" : "OTOMATIS"}</span>
              </div>
            </div>
          </article>
        )) : (
          <div className={styles.emptyAlerts}>
            <ShieldAlert size={27} aria-hidden="true" />
            <h3>Belum ada alert</h3>
            <p>Alert akan dibuat otomatis ketika skor zona memasuki ambang peringatan.</p>
          </div>
        )}
      </div>
    </section>
  );
}
