"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, CloudRain, Eye, EyeOff, FlaskConical, LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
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
  const toggleRef = useRef<HTMLButtonElement>(null);
  const simulated = zones.some((zone) => zone.is_simulated);
  const effectiveTarget = target === "all" || zones.some((z) => z.id === target) ? target : "all";
  const sortedZones = [...zones].sort((a, b) => a.name.localeCompare(b.name));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[role="dialog"]')) return;
      setOpen(false);
      toggleRef.current?.focus();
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
        body: enabled ? JSON.stringify({ enabled: true, ...(effectiveTarget !== "all" ? { zoneIds: [effectiveTarget] } : {}) }) : undefined,
      });
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as SimulationResponse;
      if (!body.ok || !body.snapshot) throw new Error(body.message || "Simulasi tidak dapat dijalankan.");
      onSnapshot(body.snapshot);
      if (!enabled) setOpen(false);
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
    <section className={`${styles.simulationRegion} ${open ? styles.simulationRegionOpen : ""}`} aria-labelledby="simulation-title">
      <button ref={toggleRef} type="button" className={styles.simulationToggle} aria-expanded={open} aria-controls="simulation-controls" onClick={() => setOpen((current) => !current)}>
        <FlaskConical size={22} aria-hidden="true" />
        <span><strong id="simulation-title">Simulasi hujan lebat</strong><small>{simulated ? "Simulasi aktif" : "Uji alur risiko dan alert demo"}</small></span>
        {simulated && <i className={styles.simulatedDot} aria-hidden="true" />}
        <ChevronDown size={20} className={open ? styles.chevronOpen : ""} aria-hidden="true" />
      </button>
      {!open && message && (
        <div className={message.kind === "error" ? styles.simulationError : styles.simulationSuccess} role={message.kind === "error" ? "alert" : "status"}>
          {message.kind === "error" ? <TriangleAlert size={20} aria-hidden="true" /> : <CheckCircle2 size={20} aria-hidden="true" />}
          <span>{message.text}</span>
        </div>
      )}
      {open && (
        <div id="simulation-controls" className={styles.simulationControls}>
          <div className={styles.simulationIntro}><h3>Demo respons operasional</h3><p>Gunakan kondisi hujan lebat untuk memicu penilaian risiko dan alert. Laporan warga dan cuaca pengamatan asli tidak diubah.</p></div>
          <div className={styles.simulationField}><label htmlFor="simulation-zone">Wilayah simulasi</label><select id="simulation-zone" value={effectiveTarget} onChange={(event) => setTarget(event.target.value)} disabled={busy !== null} className={styles.select}><option value="all">Semua zona terpantau</option>{sortedZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name} · {zone.district}</option>)}</select></div>
          <div className={styles.simulationField}><label htmlFor="demo-key">Kunci demo <span>(opsional)</span></label><div className={styles.keyField}><input id="demo-key" type={showKey ? "text" : "password"} value={demoKey} onChange={(event) => setDemoKey(event.target.value)} placeholder="Diisi jika diwajibkan server" autoComplete="off" disabled={busy !== null} className={styles.keyInput} /><button type="button" onClick={() => setShowKey((visible) => !visible)} className={styles.revealKey} aria-label={showKey ? "Sembunyikan kunci demo" : "Tampilkan kunci demo"}>{showKey ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button></div></div>
          <div className={styles.simulationActions}>
            <button type="button" className={styles.simulateButton} disabled={busy !== null || zones.length === 0} onClick={() => void runSimulation(true)}>{busy === "enable" ? <LoaderCircle className="animate-spin" size={19} aria-hidden="true" /> : <CloudRain size={19} aria-hidden="true" />}{busy === "enable" ? "Mengaktifkan simulasi…" : simulated ? "Perbarui Hujan Lebat" : "Simulasi Hujan Lebat"}</button>
            <button type="button" className={styles.resetButton} disabled={busy !== null} onClick={() => void runSimulation(false)}>{busy === "reset" ? <LoaderCircle className="animate-spin" size={19} aria-hidden="true" /> : <RotateCcw size={19} aria-hidden="true" />}{busy === "reset" ? "Memulihkan data…" : "Reset Simulasi"}</button>
          </div>
          {message && <div className={message.kind === "error" ? styles.simulationError : styles.simulationSuccess} role={message.kind === "error" ? "alert" : "status"}>{message.kind === "error" ? <TriangleAlert size={20} aria-hidden="true" /> : <CheckCircle2 size={20} aria-hidden="true" />}<span>{message.text}</span></div>}
          <p className={styles.simulationFootnote}>Reset memulihkan kondisi pengamatan cuaca semua zona.</p>
        </div>
      )}
    </section>
  );
}
