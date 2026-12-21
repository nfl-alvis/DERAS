"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Alert } from "@/types/deras";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const SEEN_ALERTS_KEY = "deras.seen-alerts.v1";

export function usePwa(alerts: Alert[] | null) {
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">("default");
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const initializedAlerts = useRef(false);
  const knownAlertIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Pelaporan utama tetap berfungsi jika registrasi PWA diblokir browser.
      });
    }

    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!("Notification" in window)) setNotificationPermission("unsupported");
      else setNotificationPermission(Notification.permission);
      if (window.matchMedia("(display-mode: standalone)").matches) setInstalled(true);
    });

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (alerts === null) return;
    if (!initializedAlerts.current) {
      const ids = new Set(alerts.map((alert) => alert.id));
      knownAlertIds.current = ids;
      initializedAlerts.current = true;
      try {
        localStorage.setItem(SEEN_ALERTS_KEY, JSON.stringify([...ids].slice(-100)));
      } catch {
        // Penyimpanan privat dapat dinonaktifkan; polling tetap berjalan tanpa persistensi.
      }
      return;
    }

    const freshAlerts = alerts.filter((alert) => !knownAlertIds.current.has(alert.id));
    alerts.forEach((alert) => knownAlertIds.current.add(alert.id));
    if (freshAlerts.length === 0) return;

    try {
      localStorage.setItem(
        SEEN_ALERTS_KEY,
        JSON.stringify([...knownAlertIds.current].slice(-100)),
      );
    } catch {
      // Tidak ada tindakan tambahan yang dibutuhkan.
    }
    if (notificationPermission !== "granted") return;

    void Promise.all(
      freshAlerts.map(async (alert) => {
        const simulationPrefix = alert.triggered_by === "simulasi" ? "[SIMULASI] " : "";
        const options: NotificationOptions = {
          body: `${simulationPrefix}${alert.message}`,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-96.png",
          tag: `deras-${alert.id}`,
          data: { url: "/lapor", alertId: alert.id, simulation: alert.triggered_by === "simulasi" },
        };
        try {
          if ("serviceWorker" in navigator) {
            const registration = await navigator.serviceWorker.ready;
            await registration.showNotification(`${simulationPrefix}${alert.title}`, options);
          } else {
            new Notification(`${simulationPrefix}${alert.title}`, options);
          }
        } catch {
          // Alert baru tetap terlihat di Beranda apabila notifikasi sistem tidak tersedia.
        }
      }),
    );
  }, [alerts, notificationPermission]);

  const requestNotifications = useCallback(async () => {
    setNotificationError(null);
    if (!("Notification" in window)) {
      setNotificationPermission("unsupported");
      setNotificationError("Notification API tidak tersedia di browser ini.");
      return "unsupported" as const;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission !== "granted") setNotificationError("Izin notifikasi belum aktif. Alert terbaru tetap tersedia di Beranda.");
      return permission;
    } catch {
      setNotificationError("Browser tidak dapat memproses izin notifikasi. Periksa pengaturan situs dan keamanan koneksi.");
      return notificationPermission;
    }
  }, [notificationPermission]);

  const install = useCallback(async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      // Abaikan bila dialog instalasi dibatalkan atau dibatasi browser.
    } finally {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  return { install, installAvailable: Boolean(installPrompt), installed, notificationPermission, notificationError, requestNotifications };
}
