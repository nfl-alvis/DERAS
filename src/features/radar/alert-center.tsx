"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, CheckCheck, Megaphone, ShieldAlert } from "lucide-react";
import type { Alert } from "@/types/deras";
import { formatDateTime, relativeTime } from "./formatters";
import styles from "./radar.module.css";

interface AlertCenterProps {
  alerts: Alert[];
}

const PAGE_SIZE = 12;

export default function AlertCenter({ alerts }: AlertCenterProps) {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    queueMicrotask(() => {
      if (typeof window === "undefined" || !("Notification" in window)) {
        setPermission("unsupported");
      } else {
        setPermission(Notification.permission);
      }
    });
  }, []);

  const sorted = [...alerts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const displayed = sorted.slice(0, visibleCount);

  const requestPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      setPermission(await Notification.requestPermission());
    } catch {
      setPermission(Notification.permission);
    }
  };

  return (
    <section className={styles.alertPanel} aria-labelledby="alert-center-title">
      <div className={styles.sectionHeader}>
        <div><div className={styles.sectionTitle}><ShieldAlert size={22} aria-hidden="true" /><h2 id="alert-center-title">Riwayat alert</h2><span className={styles.sectionCount}>{alerts.length}</span></div><p>Peringatan dini otomatis dari perubahan risiko zona.</p></div>
      </div>
      <div className={styles.notificationSetting}>
        <span>{permission === "granted" ? <Bell size={20} aria-hidden="true" /> : <BellOff size={20} aria-hidden="true" />}{permission === "granted" ? "Notifikasi peramban aktif" : permission === "denied" ? "Notifikasi diblokir peramban" : permission === "unsupported" ? "Notifikasi tidak didukung" : "Aktifkan notifikasi sistem"}</span>
        {permission === "default" && <button type="button" onClick={() => void requestPermission()}>Izinkan</button>}
        {permission === "granted" && <CheckCheck size={20} aria-label="Izin diberikan" />}
      </div>
      <div className={styles.alertList}>
        {displayed.length > 0 ? displayed.map((alert) => (
          <article key={alert.id} className={`${styles.alertCard} ${alert.severity === "siaga" ? styles.alertCritical : styles.alertWarning}`}>
            <div className={styles.alertIcon}>{alert.severity === "siaga" ? <ShieldAlert size={22} aria-hidden="true" /> : <Megaphone size={22} aria-hidden="true" />}</div>
            <div className={styles.alertBody}>
              <p className={styles.alertLocation}>{alert.zone_name || "Zona terpantau"}<time dateTime={alert.created_at} title={formatDateTime(alert.created_at)}>{relativeTime(alert.created_at)}</time></p>
              <h3>{alert.title}</h3>
              <p>{alert.message}</p>
              <p className={styles.alertMetadata}><strong>Risiko {alert.risk_score}</strong><span>{alert.triggered_by === "simulasi" ? "Simulasi" : "Otomatis"}</span></p>
            </div>
          </article>
        )) : (
          <div className={styles.emptyAlerts}><ShieldAlert size={32} aria-hidden="true" /><h3>Belum ada alert</h3><p>Alert dibuat otomatis ketika skor zona memasuki ambang peringatan.</p></div>
        )}
      </div>
      {sorted.length > visibleCount && (
        <div className={styles.paginationRow}>
          <button type="button" className={styles.loadMoreBtn} onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
            Tampilkan lebih banyak ({sorted.length - visibleCount} tersisa)
          </button>
        </div>
      )}
    </section>
  );
}
