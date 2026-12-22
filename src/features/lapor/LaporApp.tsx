"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  Camera,
  FileClock,
  LoaderCircle,
  PencilLine,
  Radar,
  Send,
  Trash2,
  Waves,
  WifiOff,
} from "lucide-react";
import { showBrowserNotification } from "@/lib/browser-notifications";
import type { DashboardSnapshot, Report } from "@/types/deras";
import { fetchOwnReports, fetchSnapshot, submitReport } from "./api";
import { formatCoordinate, formatDateTime, formatFileSize } from "./format";
import { HistoryView } from "./HistoryView";
import { nearestZone, ZoneTelemetryStrip } from "./HomeView";
import { listDrafts, removeDraft, type OfflineReportDraft } from "./offline-queue";
import { ReportForm } from "./ReportForm";
import { useGeolocation } from "./use-geolocation";
import { usePwa } from "./use-pwa";

const LocationMap = dynamic(() => import("./LocationMap"), {
  ssr: false,
  loading: () => (
    <div className="lapor-map-loading-stage">
      <LoaderCircle className="lapor-spin" size={22} />
      <span>Menyiapkan kanvas peta...</span>
    </div>
  ),
});

type WorkspaceTab = "lapor" | "riwayat";

const OWN_REPORTS_KEY = "deras.own-report-ids.v1";
const OWN_STATUSES_KEY = "deras.own-report-statuses.v1";
const PENDING_REVIEWS_KEY = "deras.pending-reviews.v1";

function readPendingReviews(): Report[] {
  if (typeof window === "undefined") return [];
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PENDING_REVIEWS_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((item): item is Report => Boolean(item && typeof item.id === "string")) : [];
  } catch {
    return [];
  }
}

function writePendingReviews(items: Report[]) {
  try {
    localStorage.setItem(PENDING_REVIEWS_KEY, JSON.stringify(items.slice(0, 50)));
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

function DraftThumbnail({ blob, alt }: { blob: Blob; alt: string }) {
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    const objectUrl = URL.createObjectURL(blob);
    img.src = objectUrl;
    return () => {
      img.removeAttribute("src");
      URL.revokeObjectURL(objectUrl);
    };
  }, [blob]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={imgRef} className="lapor-draft-thumb" alt={alt} />;
}

function readOwnIds() {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(localStorage.getItem(OWN_REPORTS_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function readStatusMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(OWN_STATUSES_KEY) ?? "{}");
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
  } catch {
    return {};
  }
}

function writeStatusMap(map: Record<string, string>) {
  try {
    localStorage.setItem(OWN_STATUSES_KEY, JSON.stringify(map));
  } catch {
    // Abaikan bila penyimpanan lokal dibatasi mode privat.
  }
}

function subscribeToOnlineStatus(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function getOnlineStatus() {
  return navigator.onLine;
}

function getServerOnlineStatus() {
  return true;
}

export function LaporApp() {
  const [tab, setTab] = useState<WorkspaceTab>("lapor");
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const online = useSyncExternalStore(subscribeToOnlineStatus, getOnlineStatus, getServerOnlineStatus);
  const [ownIds, setOwnIds] = useState<string[]>([]);
  const [historyReports, setHistoryReports] = useState<Report[]>([]);
  const [pendingReports, setPendingReports] = useState<Report[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<OfflineReportDraft[]>([]);
  const [editingDraft, setEditingDraft] = useState<OfflineReportDraft | null>(null);
  const [formSessionKey, setFormSessionKey] = useState(0);
  const [draftBusyId, setDraftBusyId] = useState<string | null>(null);
  const [draftFeedback, setDraftFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const snapshotRequest = useRef(0);
  const historyRequest = useRef(0);
  const geolocation = useGeolocation();
  const pwa = usePwa(snapshot?.alerts ?? null);

  const refreshSnapshot = useCallback(async () => {
    const requestId = ++snapshotRequest.current;
    setSnapshotError(null);
    setSnapshotLoading(true);
    try {
      const result = await fetchSnapshot();
      if (snapshotRequest.current !== requestId) return;
      const alerts = result.alerts.map((alert) => ({
        ...alert,
        zone_name: alert.zone_name ?? result.zones.find((zone) => zone.id === alert.zone_id)?.name,
      }));
      setSnapshot({ ...result, alerts });
    } catch (error) {
      if (snapshotRequest.current !== requestId) return;
      setSnapshotError(error instanceof Error ? error.message : "Data risiko belum dapat dimuat.");
    } finally {
      if (snapshotRequest.current === requestId) setSnapshotLoading(false);
    }
  }, []);

  const syncOwnStatusChanges = useCallback((reports: Report[], ids: string[]) => {
    const previous = readStatusMap();
    const nextMap: Record<string, string> = { ...previous };
    const canNotify = typeof Notification !== "undefined" && Notification.permission === "granted";

    for (const report of reports) {
      if (!ids.includes(report.id)) continue;
      const oldStatus = previous[report.id];
      if (oldStatus && oldStatus !== report.status && canNotify) {
        void showBrowserNotification("Pembaruan status laporan DERAS", {
          body: `Laporan "${report.description.slice(0, 60)}" berubah dari ${oldStatus} menjadi ${report.status}.`,
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-96.png",
          tag: `deras-status-${report.id}-${report.status}`,
          data: { url: "/lapor" },
        });
      }
      nextMap[report.id] = report.status;
    }
    writeStatusMap(nextMap);
  }, []);

  const refreshHistory = useCallback(async () => {
    const ids = readOwnIds();
    if (ids.length === 0) {
      setHistoryReports([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }
    const requestId = ++historyRequest.current;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const reports = await fetchOwnReports();
      if (historyRequest.current !== requestId) return;
      syncOwnStatusChanges(reports, ids);
      const owned = reports.filter((report) => ids.includes(report.id));
      const verifiedIdSet = new Set(owned.map((r) => r.id));
      const remainingPending = readPendingReviews().filter((item) => ids.includes(item.id) && !verifiedIdSet.has(item.id));
      writePendingReviews(remainingPending);
      setPendingReports(remainingPending);
      owned.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setHistoryReports(owned);
    } catch (error) {
      if (historyRequest.current !== requestId) return;
      setHistoryError(error instanceof Error ? error.message : "Status laporan belum dapat dimuat.");
    } finally {
      if (historyRequest.current === requestId) setHistoryLoading(false);
    }
  }, [syncOwnStatusChanges]);

  const refreshDrafts = useCallback(async () => {
    const items = await listDrafts();
    setDrafts(items);
  }, []);

  const checkOwnStatusChanges = useCallback(async () => {
    const ids = readOwnIds();
    if (ids.length === 0 || !navigator.onLine) return;
    try {
      const reports = await fetchOwnReports();
      syncOwnStatusChanges(reports, ids);
    } catch {
      // Lewati kegagalan sementara saat polling status.
    }
  }, [syncOwnStatusChanges]);

  useEffect(() => {
    const onOnline = () => {
      void refreshSnapshot();
      void refreshDrafts();
      void checkOwnStatusChanges();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [checkOwnStatusChanges, refreshDrafts, refreshSnapshot]);

  useEffect(() => {
    const initialRequest = window.setTimeout(() => {
      setOwnIds(readOwnIds());
      setPendingReports(readPendingReviews());
      void refreshSnapshot();
      void refreshDrafts();
      void checkOwnStatusChanges();
    }, 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void refreshSnapshot();
        void checkOwnStatusChanges();
      }
    }, 30_000);
    return () => {
      window.clearTimeout(initialRequest);
      window.clearInterval(interval);
    };
  }, [checkOwnStatusChanges, refreshDrafts, refreshSnapshot]);

  const selectTab = (nextTab: WorkspaceTab) => {
    setTab(nextTab);
    if (nextTab === "riwayat") {
      void refreshHistory();
    }
  };

  const saveReportId = (id: string, submittedReport?: Report) => {
    setOwnIds((current) => {
      const next = [id, ...current.filter((savedId) => savedId !== id)].slice(0, 100);
      try {
        localStorage.setItem(OWN_REPORTS_KEY, JSON.stringify(next));
      } catch {
        // Penyimpanan dapat dibatasi mode privat.
      }
      return next;
    });
    if (submittedReport && submittedReport.verification_status === "review_required") {
      const nextPending = [
        submittedReport,
        ...readPendingReviews().filter((item) => item.id !== submittedReport.id),
      ].slice(0, 50);
      writePendingReviews(nextPending);
      setPendingReports(nextPending);
    }
  };

  const retryDraft = async (draft: OfflineReportDraft) => {
    if (draftBusyId) return;
    setDraftBusyId(draft.id);
    setDraftFeedback(null);
    const formData = new FormData();
    formData.append("image", draft.blob, draft.name || "draf-laporan.jpg");
    formData.append("lat", String(draft.lat));
    formData.append("lng", String(draft.lng));
    formData.append("description", draft.description);
    if (draft.reporterName) formData.append("reporter_name", draft.reporterName);
    try {
      const response = await submitReport(formData, {
        onProgress: () => undefined,
        onVerifying: () => undefined,
      });
      if (!response.ok && (!response.report || response.report.verification_status === "rejected")) {
        setDraftFeedback({
          kind: "error",
          text: response.message || "Draf ditolak verifikasi. Periksa foto/deskripsi lalu kirim ulang.",
        });
        return;
      }
      if (response.report?.id) saveReportId(response.report.id, response.report);
      await removeDraft(draft.id);
      await refreshDrafts();
      void refreshHistory();
      setDraftFeedback({
        kind: "ok",
        text: response.ok
          ? "Draf berhasil dikirim dan masuk ke Riwayat."
          : "Draf masuk antrean tinjauan petugas.",
      });
    } catch (error) {
      setDraftFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Draf belum berhasil dikirim.",
      });
    } finally {
      setDraftBusyId(null);
    }
  };

  const deleteDraft = async (id: string) => {
    if (draftBusyId) return;
    setDraftBusyId(id);
    setDraftFeedback(null);
    try {
      await removeDraft(id);
      await refreshDrafts();
    } finally {
      setDraftBusyId(null);
    }
  };

  const loadDraftIntoForm = (draft: OfflineReportDraft) => {
    geolocation.setManualLocation(draft.lat, draft.lng);
    setEditingDraft(draft);
    setFormSessionKey((value) => value + 1);
    setTab("lapor");
  };

  const resetFormSession = () => {
    setEditingDraft(null);
    setFormSessionKey((value) => value + 1);
    geolocation.requestLocation();
  };

  const activeZone = useMemo(() => {
    if (!snapshot) return null;
    return nearestZone(snapshot.zones, geolocation.coordinates ?? { lat: -7.9839, lng: 112.6214 });
  }, [geolocation.coordinates, snapshot]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="lapor-spatial-shell">
        {/* Top Floating HUD Navigation */}
        <header className="lapor-hud-bar">
          <div className="lapor-hud-left">
            <Link className="lapor-brand" href="/" aria-label="DERAS, kembali ke beranda">
              <span className="lapor-brand-mark"><Waves size={18} strokeWidth={2.2} /></span>
              <span><strong>DERAS</strong><small>Lapor</small></span>
            </Link>

            <nav className="lapor-mode-switch" aria-label="Mode panel lapor">
              <button
                type="button"
                className={tab === "lapor" ? "lapor-mode-active" : ""}
                onClick={() => selectTab("lapor")}
                aria-current={tab === "lapor" ? "page" : undefined}
              >
                <Camera size={14} aria-hidden="true" />
                <span>Lapor</span>
              </button>
              <button
                type="button"
                className={tab === "riwayat" ? "lapor-mode-active" : ""}
                onClick={() => selectTab("riwayat")}
                aria-current={tab === "riwayat" ? "page" : undefined}
              >
                <FileClock size={14} aria-hidden="true" />
                <span>Riwayat{ownIds.length > 0 ? ` (${ownIds.length})` : ""}</span>
              </button>
            </nav>
          </div>

          <div className="lapor-hud-right">
            <Link className="lapor-hud-link" href="/">Beranda</Link>
            <Link className="lapor-hud-link" href="/dashboard" aria-label="Buka Radar">
              <Radar size={15} aria-hidden="true" />
              <span>Radar</span>
            </Link>
          </div>
        </header>

        {/* Full-bleed Spatial Map Canvas */}
        <main className="lapor-spatial-stage" id="konten-lapor">
          <h1 className="sr-only">DERAS Lapor: Laporan Kondisi Drainase Warga Kota Malang</h1>
          <div className="lapor-map-viewport">
            <LocationMap
              coordinates={geolocation.coordinates}
              zones={snapshot?.zones ?? []}
              nearestZoneId={activeZone?.id ?? null}
              locating={geolocation.status === "locating"}
              onLocate={geolocation.requestLocation}
              onChange={geolocation.setManualLocation}
            />
          </div>

          {/* Floating Translucent Obsidian Dispatch Panel */}
          <aside className="lapor-dispatch-sheet" aria-label="Panel laporan dan pemantauan wilayah">
            {!online ? (
              <div className="lapor-offline-banner" role="status">
                <WifiOff size={16} />
                <span><strong>Offline.</strong> Simpan laporan sebagai draf lokal di perangkat.</span>
              </div>
            ) : null}

            <div className="lapor-sheet-scroll">
              <ZoneTelemetryStrip
                snapshot={snapshot}
                loading={snapshotLoading}
                error={snapshotError}
                coordinates={geolocation.coordinates}
                pwa={pwa}
                onRefresh={() => void refreshSnapshot()}
              />

              <AnimatePresence mode="wait" initial={false}>
                {tab === "lapor" ? (
                  <motion.div
                    key="panel-lapor"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {drafts.length > 0 ? (
                      <div className="lapor-drafts-panel" aria-live="polite">
                        <div className="lapor-drafts-header">
                          <strong>Draf offline ({drafts.length})</strong>
                          {draftFeedback ? (
                            <span className={draftFeedback.kind === "ok" ? "lapor-draft-ok" : "lapor-draft-err"}>
                              {draftFeedback.text}
                            </span>
                          ) : null}
                        </div>
                        <ul className="lapor-draft-list">
                          {drafts.map((draft) => (
                            <li key={draft.id} className="lapor-draft-item">
                              <DraftThumbnail blob={draft.blob} alt="Thumbnail draf laporan" />
                              <div>
                                <p>{draft.description}</p>
                                <small className="tabular-nums">
                                  {formatDateTime(draft.createdAt)} · {formatCoordinate(draft.lat)}, {formatCoordinate(draft.lng)} · {formatFileSize(draft.blob.size)}
                                </small>
                              </div>
                              <div className="lapor-draft-actions">
                                <button type="button" onClick={() => loadDraftIntoForm(draft)} disabled={draftBusyId !== null} aria-label="Muat draf ke formulir">
                                  <PencilLine size={14} aria-hidden="true" />
                                </button>
                                <button type="button" onClick={() => void retryDraft(draft)} disabled={!online || draftBusyId !== null}>
                                  {draftBusyId === draft.id ? <LoaderCircle className="lapor-spin" size={14} aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
                                  <span>Kirim</span>
                                </button>
                                <button type="button" className="lapor-draft-delete" onClick={() => void deleteDraft(draft.id)} disabled={draftBusyId !== null} aria-label="Hapus draf">
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <ReportForm
                      key={editingDraft ? `draft-${editingDraft.id}-${formSessionKey}` : `new-${formSessionKey}`}
                      geolocation={geolocation}
                      online={online}
                      initialDraft={editingDraft}
                      onSaved={saveReportId}
                      onDraftSubmitted={async (draftId) => {
                        await removeDraft(draftId);
                        await refreshDrafts();
                      }}
                      onDraftSaved={() => void refreshDrafts()}
                      onResetForm={resetFormSession}
                      onHistory={() => selectTab("riwayat")}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="panel-riwayat"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <HistoryView
                      reports={historyReports}
                      pendingReports={pendingReports}
                      storedCount={ownIds.length}
                      loading={historyLoading}
                      error={historyError}
                      online={online}
                      onRefresh={() => void refreshHistory()}
                      onReport={() => selectTab("lapor")}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </aside>
        </main>
      </div>
    </MotionConfig>
  );
}
