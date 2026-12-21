"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bell, Camera, FileClock, Home, LoaderCircle, PencilLine, Plus, Radar, Send, Trash2, Waves, WifiOff } from "lucide-react";
import type { DashboardSnapshot, Report } from "@/types/deras";
import { fetchOwnReports, fetchSnapshot, submitReport } from "./api";
import { formatCoordinate, formatDateTime, formatFileSize } from "./format";
import { HistoryView } from "./HistoryView";
import { HomeView } from "./HomeView";
import { listDrafts, removeDraft, type OfflineReportDraft } from "./offline-queue";
import { ReportForm } from "./ReportForm";
import { useGeolocation } from "./use-geolocation";
import { usePwa } from "./use-pwa";

type Tab = "beranda" | "lapor" | "riwayat";

const OWN_REPORTS_KEY = "deras.own-report-ids.v1";
const OWN_STATUSES_KEY = "deras.own-report-statuses.v1";

const tabContent: Record<Tab, { eyebrow: string; title: string; description: string }> = {
  beranda: { eyebrow: "LAPOR WARGA", title: "Kenali risiko sebelum hujan.", description: "Pantau kondisi saluran terdekat dan kirim laporan langsung dari lapangan." },
  lapor: { eyebrow: "FORMULIR LAPANGAN", title: "Laporkan kondisi saluran.", description: "Lampirkan foto yang jelas, tentukan titik lokasi, dan jelaskan kondisi yang terlihat." },
  riwayat: { eyebrow: "CATATAN PERANGKAT", title: "Riwayat laporan.", description: "Pantau hasil verifikasi serta pembaruan tindak lanjut dari petugas." },
};

function DraftThumbnail({ blob, alt }: { blob: Blob; alt: string }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="lapor-draft-thumb" src={url} alt={alt} />;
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
  const [tab, setTab] = useState<Tab>("beranda");
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const online = useSyncExternalStore(subscribeToOnlineStatus, getOnlineStatus, getServerOnlineStatus);
  const [ownIds, setOwnIds] = useState<string[]>(readOwnIds);
  const [historyReports, setHistoryReports] = useState<Report[]>([]);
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
        try {
          new Notification("Pembaruan status laporan DERAS", {
            body: `Laporan "${report.description.slice(0, 60)}" berubah dari ${oldStatus} menjadi ${report.status}.`,
            tag: `deras-status-${report.id}-${report.status}`,
          });
        } catch {
          // Sebagian peramban seluler membatasi konstruktor Notification tanpa SW.
        }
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
      owned.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setHistoryReports(owned);
    } catch (error) {
      if (historyRequest.current !== requestId) return;
      setHistoryError(error instanceof Error ? error.message : "Status laporan belum dapat dimuat.");
      setHistoryReports([]);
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

  const selectTab = (nextTab: Tab) => {
    setTab(nextTab);
    if (nextTab === "lapor") {
      if (geolocation.status === "idle" || geolocation.status === "error") geolocation.requestLocation();
    } else if (nextTab === "riwayat") {
      void refreshHistory();
    }
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const saveReportId = (id: string) => {
    setOwnIds((current) => {
      const next = [id, ...current.filter((savedId) => savedId !== id)].slice(0, 100);
      try {
        localStorage.setItem(OWN_REPORTS_KEY, JSON.stringify(next));
      } catch {
        // Hasil pengiriman tetap tampil; penyimpanan dapat dibatasi mode privat.
      }
      return next;
    });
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
      if (response.report?.id) saveReportId(response.report.id);
      await removeDraft(draft.id);
      await refreshDrafts();
      void refreshHistory();
      setDraftFeedback({ kind: "ok", text: "Draf berhasil dikirim dan masuk ke Riwayat." });
    } catch (error) {
      setDraftFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Draf belum berhasil dikirim. Pastikan internet aktif.",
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

  const openNotifications = () => {
    setTab("beranda");
    window.setTimeout(() => document.getElementById("notification-heading")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }), 50);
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

  const currentContent = tabContent[tab];
  return (
    <div className="lapor-shell">
      <header className={`lapor-header lapor-header-${tab}`}>
        <div className="lapor-topbar">
          <div className="lapor-brand-cluster">
            <Link className="lapor-brand" href="/" aria-label="DERAS, kembali ke beranda utama">
              <span className="lapor-brand-mark"><Waves size={25} strokeWidth={2.4} /></span>
              <span><strong>DERAS</strong><small>LAPOR</small></span>
            </Link>
            <nav className="lapor-desktop-tabs" aria-label="Tab DERAS Lapor">
              <button type="button" className={tab === "beranda" ? "lapor-desktop-tab-active" : ""} onClick={() => selectTab("beranda")} aria-current={tab === "beranda" ? "page" : undefined}>
                <Home size={16} aria-hidden="true" /><span>Ringkasan</span>
              </button>
              <button type="button" className={tab === "lapor" ? "lapor-desktop-tab-active" : ""} onClick={() => selectTab("lapor")} aria-current={tab === "lapor" ? "page" : undefined}>
                <Camera size={16} aria-hidden="true" /><span>Buat Laporan</span>
              </button>
              <button type="button" className={tab === "riwayat" ? "lapor-desktop-tab-active" : ""} onClick={() => selectTab("riwayat")} aria-current={tab === "riwayat" ? "page" : undefined}>
                <FileClock size={16} aria-hidden="true" /><span>Riwayat{historyReports.length > 0 ? ` (${historyReports.length})` : ""}</span>
              </button>
            </nav>
          </div>
          <div className="lapor-header-actions">
            <Link className="lapor-home-link" href="/">Beranda</Link>
            <Link className="lapor-radar-link" href="/dashboard" aria-label="Buka peta Radar DERAS"><Radar size={20} /><span>Radar</span></Link>
            <button className="lapor-bell-button" type="button" onClick={openNotifications} aria-label="Pengaturan notifikasi"><Bell size={20} /></button>
          </div>
        </div>
        <div className="lapor-header-copy">
          <p>{currentContent.eyebrow}</p>
          <h1>{currentContent.title}</h1>
          <span>{currentContent.description}</span>
        </div>
      </header>

      {!online ? <div className="lapor-offline-banner" role="status"><WifiOff size={18} /><span><strong>Kamu offline.</strong> Data tidak diperbarui. Simpan laporan sebagai draf lokal untuk dikirim ulang saat koneksi kembali.</span></div> : null}

      <main className={`lapor-content lapor-content-${tab}`} id="konten-lapor">
        <section id="view-beranda" aria-label="Beranda" hidden={tab !== "beranda"}>
          {tab === "beranda" ? (
            <HomeView snapshot={snapshot} loading={snapshotLoading} error={snapshotError} onRefresh={() => void refreshSnapshot()} geolocation={geolocation} pwa={pwa} onReport={() => selectTab("lapor")} />
          ) : null}
        </section>
        <section id="view-lapor" aria-label="Buat laporan" hidden={tab !== "lapor"}>
          {drafts.length > 0 ? (
            <div className="lapor-drafts-panel" aria-live="polite">
              <div className="lapor-drafts-header">
                <strong>Draf offline tersimpan ({drafts.length})</strong>
                <span>Draf lokal di perangkat ini. Kirim ulang atau muat ke formulir saat koneksi kembali aktif.</span>
              </div>
              {draftFeedback ? (
                <p className={draftFeedback.kind === "ok" ? "lapor-draft-feedback" : "lapor-draft-feedback-error"} role="status">
                  {draftFeedback.text}
                </p>
              ) : null}
              <ul className="lapor-draft-list">
                {drafts.map((draft) => (
                  <li key={draft.id} className="lapor-draft-item">
                    <DraftThumbnail blob={draft.blob} alt="Thumbnail draf laporan" />
                    <div>
                      <p>{draft.description}</p>
                      <small>
                        {formatDateTime(draft.createdAt)} · {formatCoordinate(draft.lat)}, {formatCoordinate(draft.lng)} · {formatFileSize(draft.blob.size)}
                      </small>
                    </div>
                    <div className="lapor-draft-actions">
                      <button type="button" onClick={() => loadDraftIntoForm(draft)} disabled={draftBusyId !== null} aria-label="Muat draf ke formulir">
                        <PencilLine size={15} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => void retryDraft(draft)} disabled={!online || draftBusyId !== null}>
                        {draftBusyId === draft.id ? <LoaderCircle className="lapor-spin" size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                        <span>Kirim</span>
                      </button>
                      <button type="button" className="lapor-draft-delete" onClick={() => void deleteDraft(draft.id)} disabled={draftBusyId !== null} aria-label="Hapus draf">
                        <Trash2 size={15} aria-hidden="true" />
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
            onDraftSaved={() => void refreshDrafts()}
            onResetForm={resetFormSession}
            onHistory={() => selectTab("riwayat")}
          />
        </section>
        <section id="view-riwayat" aria-label="Riwayat laporan" hidden={tab !== "riwayat"}>
          {tab === "riwayat" ? (
            <HistoryView reports={historyReports} storedCount={ownIds.length} loading={historyLoading} error={historyError} online={online} onRefresh={() => void refreshHistory()} onReport={() => selectTab("lapor")} />
          ) : null}
        </section>
      </main>

      <nav className="lapor-bottom-nav" aria-label="Navigasi utama DERAS Lapor">
        <button type="button" className={tab === "beranda" ? "lapor-nav-active" : ""} onClick={() => selectTab("beranda")} aria-current={tab === "beranda" ? "page" : undefined} aria-controls="view-beranda">
          <Home size={22} strokeWidth={tab === "beranda" ? 2.5 : 2} /><span>Beranda</span>
        </button>
        <button type="button" className={tab === "lapor" ? "lapor-nav-active lapor-nav-report" : "lapor-nav-report"} onClick={() => selectTab("lapor")} aria-current={tab === "lapor" ? "page" : undefined} aria-controls="view-lapor">
          <span className="lapor-nav-camera">{tab === "lapor" ? <Camera size={23} /> : <Plus size={25} />}</span><span>Lapor</span>
        </button>
        <button type="button" className={tab === "riwayat" ? "lapor-nav-active" : ""} onClick={() => selectTab("riwayat")} aria-current={tab === "riwayat" ? "page" : undefined} aria-controls="view-riwayat">
          <span className="lapor-history-icon"><FileClock size={22} strokeWidth={tab === "riwayat" ? 2.5 : 2} />{historyReports.length > 0 ? <i aria-label={`${historyReports.length} laporan`}>{Math.min(historyReports.length, 9)}</i> : null}</span><span>Riwayat</span>
        </button>
      </nav>
    </div>
  );
}
