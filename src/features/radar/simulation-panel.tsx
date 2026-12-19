"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, CloudRain, Eye, EyeOff, FlaskConical, LoaderCircle, RotateCcw, TriangleAlert, X } from "lucide-react";
import type { DashboardSnapshot, SimulationResponse, ZoneSnapshot } from "@/types/deras";
import { readApiError } from "./formatters";
import styles from "./radar.module.css";

interface SimulationPanelProps {
  zones: ZoneSnapshot[];
  onSnapshot: (snapshot: DashboardSnapshot) => void;
}

export default function SimulationPanel({ zones, onSnapshot }: SimulationPanelProps) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("all");
  const [demoKey, setDemoKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<"enable" | "reset" | null>(null);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const simulated = zones.some((zone) => zone.is_simulated);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!message || message.kind === "error") return;
    const timeout = window.setTimeout(() => setMessage(null), 5_000);
    return () => window.clearTimeout(timeout);
  }, [message]);

  const runSimulation = async (enabled: boolean) => {
    setBusy(enabled ? "enable" : "reset");
    setMessage(null);
    try {
      const response = await fetch(enabled ? "/api/simulation" : "/api/simulation/reset", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(demoKey.trim() ? { "x-demo-key": demoKey.trim() } : {}),
        },
        body: enabled ? JSON.stringify({ enabled: true, ...(target !== "all" ? { zoneIds: [target] } : {}) }) : undefined,
      });
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as SimulationResponse;
      if (!body.ok || !body.snapshot) throw new Error(body.message || "Simulasi tidak dapat dijalankan.");
      onSnapshot(body.snapshot);
      setMessage({
        kind: "success",
        text: enabled
          ? `${body.message || "Hujan lebat disimulasikan."}${body.alertsTriggered ? ` ${body.alertsTriggered} alert baru terpicu.` : ""}`
          : body.message || "Semua zona kembali ke cuaca pengamatan.",
      });
    } catch (reason) {
      setMessage({ kind: "error", text: reason instanceof Error ? reason.message : "Simulasi gagal dijalankan." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.simulationDock}>
      {open && (
        <section ref={panelRef} className={styles.simulationPanel} aria-labelledby="simulation-title">
          <div className={styles.simulationHeader}>
            <div className="flex items-center gap-2.5">
              <span className="rounded-lg bg-violet-400/10 p-2 text-violet-300"><FlaskConical size={17} aria-hidden="true" /></span>
              <div>
                <h2 id="simulation-title" className="text-sm font-bold text-white">Mode Simulasi</h2>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300">Demo · bukan cuaca aktual</p>
              </div>
            </div>
            <button type="button" className={styles.iconButton} aria-label="Tutup panel simulasi" onClick={() => { setOpen(false); toggleRef.current?.focus(); }}><X size={17} /></button>
          </div>
          <div className={styles.simulationContent}>
            <p className="text-xs leading-5 text-slate-400">Uji respons SIAGA dan alert otomatis dengan hujan lebat BMKG tanpa mengubah laporan warga.</p>
            <label className={styles.fieldLabel} htmlFor="simulation-zone">Wilayah simulasi</label>
            <div className="relative">
              <select id="simulation-zone" value={target} onChange={(event) => setTarget(event.target.value)} disabled={busy !== null} className={styles.select}>
                <option value="all">Semua zona terpantau</option>
                {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name} · {zone.district}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-3 text-slate-500" size={16} aria-hidden="true" />
            </div>
            <label className={styles.fieldLabel} htmlFor="demo-key">Kunci demo <span>(opsional)</span></label>
            <div className="relative">
              <input
                id="demo-key"
                type={showKey ? "text" : "password"}
                value={demoKey}
                onChange={(event) => setDemoKey(event.target.value)}
                placeholder="Diisi jika server mewajibkan"
                autoComplete="off"
                disabled={busy !== null}
                className={styles.keyInput}
              />
              <button type="button" onClick={() => setShowKey((visible) => !visible)} className={styles.revealKey} aria-label={showKey ? "Sembunyikan kunci demo" : "Tampilkan kunci demo"}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </div>
            {message && (
              <div className={message.kind === "error" ? styles.simulationError : styles.simulationSuccess} role={message.kind === "error" ? "alert" : "status"}>
                {message.kind === "error" ? <TriangleAlert size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
                <span>{message.text}</span>
              </div>
            )}
            <button type="button" className={styles.simulateButton} disabled={busy !== null || zones.length === 0} onClick={() => void runSimulation(true)}>
              {busy === "enable" ? <LoaderCircle className="animate-spin" size={17} aria-hidden="true" /> : <CloudRain size={17} aria-hidden="true" />}
              {busy === "enable" ? "Mengaktifkan simulasi…" : simulated ? "Perbarui Hujan Lebat" : "Simulasi Hujan Lebat"}
            </button>
            <button type="button" className={styles.resetButton} disabled={busy !== null} onClick={() => void runSimulation(false)}>
              {busy === "reset" ? <LoaderCircle className="animate-spin" size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
              {busy === "reset" ? "Memulihkan data…" : "Reset Simulasi"}
            </button>
            <p className="text-center text-[10px] leading-4 text-slate-500">Reset memuat kembali kondisi pengamatan cuaca semua zona.</p>
          </div>
        </section>
      )}
      <button
        ref={toggleRef}
        type="button"
        className={`${styles.simulationToggle} ${simulated ? styles.simulationToggleActive : ""}`}
        aria-expanded={open}
        aria-label={open ? "Tutup kontrol simulasi" : "Buka kontrol simulasi hujan lebat"}
        onClick={() => setOpen((current) => !current)}
      >
        <FlaskConical size={16} aria-hidden="true" />
        <span>{simulated ? "Simulasi aktif" : "Simulasi"}</span>
        {simulated && <i aria-hidden="true" />}
      </button>
    </div>
  );
}
