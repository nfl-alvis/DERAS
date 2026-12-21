"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Alert, DashboardSnapshot } from "@/types/deras";
import { readApiError } from "./formatters";

const POLL_INTERVAL = 4_000;
const REALTIME_HEARTBEAT_INTERVAL = 60_000;

function validSnapshot(value: unknown): value is DashboardSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<DashboardSnapshot>;
  return (
    Array.isArray(candidate.zones) &&
    Array.isArray(candidate.reports) &&
    Array.isArray(candidate.alerts) &&
    typeof candidate.updated_at === "string" &&
    (candidate.mode === "local" || candidate.mode === "supabase")
  );
}

function hasRealtimeEnvironment() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || key.length < 20 || key.includes("replace-")) return false;
  try {
    const parsed = new URL(url);
    const localHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    return localHost
      ? parsed.protocol === "http:" || parsed.protocol === "https:"
      : parsed.protocol === "https:" && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

export function useRadarData() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newAlerts, setNewAlerts] = useState<Alert[]>([]);
  const [realtime, setRealtime] = useState<"polling" | "connecting" | "active">("polling");
  const seenAlerts = useRef<Set<string> | null>(null);
  const mounted = useRef(true);
  const requestSequence = useRef(0);

  const applySnapshot = useCallback((next: DashboardSnapshot) => {
    setSnapshot(next);
    setError(null);
    const previous = seenAlerts.current;
    seenAlerts.current = new Set(next.alerts.map((alert) => alert.id));

    if (previous) {
      const incoming = next.alerts
        .filter((alert) => !previous.has(alert.id))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      if (incoming.length > 0) {
        setNewAlerts((current) => {
          const currentIds = new Set(current.map((alert) => alert.id));
          return [...incoming.filter((alert) => !currentIds.has(alert.id)), ...current].slice(0, 4);
        });
        if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
          incoming.slice(0, 2).forEach((alert) => {
            const title = alert.title;
            const options: NotificationOptions = {
              body: `${alert.zone_name ? `${alert.zone_name}: ` : ""}${alert.message}`,
              tag: `deras-${alert.id}`,
              data: { url: "/dashboard" },
            };
            if ("serviceWorker" in navigator) {
              void navigator.serviceWorker.ready
                .then((registration) => registration.showNotification(title, options))
                .catch(() => {
                  try {
                    const notification = new Notification(title, options);
                    window.setTimeout(() => notification.close(), 12_000);
                  } catch {
                    // Banner dalam aplikasi tetap tampil jika notifikasi sistem dibatasi peramban.
                  }
                });
            } else {
              try {
                const notification = new Notification(title, options);
                window.setTimeout(() => notification.close(), 12_000);
              } catch {
                // Banner dalam aplikasi tetap tampil jika notifikasi sistem dibatasi peramban.
              }
            }
          });
        }
      }
    }
  }, []);

  const refresh = useCallback(async (showInitialLoading = false) => {
    const sequence = ++requestSequence.current;
    if (showInitialLoading) setLoading(true);
    setRefreshing(true);
    try {
      const response = await fetch("/api/snapshot", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(await readApiError(response));
      const body: unknown = await response.json();
      if (!validSnapshot(body)) throw new Error("Format snapshot tidak dikenali. Coba muat ulang beberapa saat lagi.");
      if (mounted.current && sequence === requestSequence.current) {
        applySnapshot(body);
        setError(null);
      }
    } catch (reason) {
      if (mounted.current && sequence === requestSequence.current) {
        setError(reason instanceof Error ? reason.message : "Gagal memuat data radar.");
      }
    } finally {
      if (mounted.current && sequence === requestSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [applySnapshot]);

  useEffect(() => {
    mounted.current = true;
    const initialRequest = window.setTimeout(() => void refresh(true), 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      requestSequence.current += 1;
      window.clearTimeout(initialRequest);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const intervalMs = realtime === "active" ? REALTIME_HEARTBEAT_INTERVAL : POLL_INTERVAL;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, intervalMs);
    return () => window.clearInterval(interval);
  }, [realtime, refresh]);

  useEffect(() => {
    if (!hasRealtimeEnvironment()) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    let debounceTimer: number | undefined;

    const scheduleRefresh = () => {
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        if (!disposed) void refresh();
      }, 250);
    };

    const connect = async () => {
      setRealtime("connecting");
      try {
        const { createClient } = await import("@supabase/supabase-js");
        if (disposed) return;
        const client = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL as string,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
        );
        // Subscribe only to non-PII tables (public.reports SELECT is restricted to service_role).
        const channel = client
          .channel("deras-radar-public")
          .on("postgres_changes", { event: "*", schema: "public", table: "zones" }, scheduleRefresh)
          .on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, scheduleRefresh)
          .subscribe((status) => {
            if (disposed) return;
            if (status === "SUBSCRIBED") setRealtime("active");
            else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setRealtime("polling");
            else setRealtime("connecting");
          });
        cleanup = () => {
          void client.removeChannel(channel);
        };
      } catch {
        if (!disposed) setRealtime("polling");
      }
    };
    void connect();
    return () => {
      disposed = true;
      if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
      cleanup?.();
    };
  }, [refresh]);

  const dismissAlert = useCallback((id: string) => {
    setNewAlerts((current) => current.filter((alert) => alert.id !== id));
  }, []);

  const applyExternalSnapshot = useCallback((next: DashboardSnapshot) => {
    // Respons simulasi adalah mutasi terbaru; batalkan hasil GET lama yang masih dalam perjalanan.
    requestSequence.current += 1;
    setRefreshing(false);
    applySnapshot(next);
  }, [applySnapshot]);

  return {
    snapshot,
    loading,
    refreshing,
    error,
    newAlerts,
    realtime,
    refresh,
    applySnapshot: applyExternalSnapshot,
    dismissAlert,
  };
}
