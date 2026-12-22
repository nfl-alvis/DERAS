"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, LoaderCircle, MapPinPlus, PencilLine, Trash2 } from "lucide-react";
import type { KelurahanProperties } from "@/lib/malang-boundaries";
import type { CreateZoneResponse, DashboardSnapshot, DeleteZoneResponse, ZoneSnapshot } from "@/types/deras";
import { readApiError } from "./formatters";
import styles from "./radar.module.css";

interface ZoneManagerProps {
  zones: ZoneSnapshot[];
  prefill?: KelurahanProperties | null;
  onPrefillConsumed?: () => void;
  onSnapshot: (snapshot: DashboardSnapshot) => void;
  onAuthRequired?: () => void;
}

export default function ZoneManager({ zones, prefill, onPrefillConsumed, onSnapshot, onAuthRequired }: ZoneManagerProps) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [district, setDistrict] = useState("");
  const [city, setCity] = useState("Kota Malang");
  const [adm4, setAdm4] = useState("");
  const [lat, setLat] = useState("-7.9666");
  const [lng, setLng] = useState("112.6326");
  const [radius, setRadius] = useState("1000");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const pendingFocusRef = useRef(false);

  useEffect(() => {
    if (!open || !pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    nameInputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!prefill) return;
    const timer = window.setTimeout(() => {
      pendingFocusRef.current = true;
      setOpen(true);
      setEditingId(null);
      setName(prefill.name);
      setDistrict(prefill.district);
      setCity("Kota Malang");
      setAdm4(prefill.adm4_code);
      setLat(String(prefill.lat));
      setLng(String(prefill.lng));
      setRadius("1000");
      setMessage({ kind: "ok", text: `Data ${prefill.name} (Kec. ${prefill.district}) siap ditambahkan.` });
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      document.getElementById("zone-manager-title")?.scrollIntoView({ behavior, block: "center" });
      onPrefillConsumed?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [onPrefillConsumed, prefill]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDistrict("");
    setCity("Kota Malang");
    setAdm4("");
    setLat("-7.9666");
    setLng("112.6326");
    setRadius("1000");
  };

  const startEdit = (zone: ZoneSnapshot) => {
    setEditingId(zone.id);
    setName(zone.name);
    setDistrict(zone.district);
    setCity(zone.city);
    setAdm4(zone.adm4_code);
    setLat(String(zone.lat));
    setLng(String(zone.lng));
    setRadius(String(zone.radius_meters));
    setMessage(null);
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    document.getElementById("zone-manager-title")?.scrollIntoView({ behavior, block: "center" });
    window.setTimeout(() => nameInputRef.current?.focus(), 0);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const endpoint = editingId ? `/api/zones/${editingId}` : "/api/zones";
      const response = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          district: district.trim(),
          city: city.trim(),
          adm4_code: adm4.trim(),
          lat: Number(lat),
          lng: Number(lng),
          radius_meters: Number(radius) || 1000,
        }),
      });
      if (response.status === 401) {
        onAuthRequired?.();
        throw new Error(await readApiError(response));
      }
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as CreateZoneResponse;
      onSnapshot(body.snapshot);
      setMessage({ kind: "ok", text: body.message });
      resetForm();
    } catch (reason) {
      setMessage({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal menyimpan zona." });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/zones/${id}`, { method: "DELETE" });
      if (response.status === 401) {
        onAuthRequired?.();
        throw new Error(await readApiError(response));
      }
      if (!response.ok) throw new Error(await readApiError(response));
      const body = (await response.json()) as DeleteZoneResponse;
      onSnapshot(body.snapshot);
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      setMessage({ kind: "ok", text: body.message });
    } catch (reason) {
      setMessage({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal menghapus zona." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.simulationRegion} aria-labelledby="zone-manager-title">
      <button
        type="button"
        className={styles.simulationToggle}
        aria-expanded={open}
        aria-controls="zone-manager-form"
        onClick={() => setOpen((current) => !current)}
      >
        <MapPinPlus size={19} aria-hidden="true" />
        <span>
          <strong id="zone-manager-title">Kelola zona pemantauan</strong>
          <small>Tambah, ubah radius/koordinat, atau hapus kelurahan beserta kode ADM4 BMKG</small>
        </span>
        <ChevronDown size={18} className={open ? styles.chevronOpen : ""} aria-hidden="true" />
      </button>
      {open && (
        <div id="zone-manager-form" className={styles.zoneManagerWrap}>
          <form className={styles.zoneManagerForm} onSubmit={handleSubmit}>
            <label><span>Nama zona</span><input ref={nameInputRef} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Klojen" /></label>
            <label><span>Kecamatan</span><input required value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="Contoh: Klojen" /></label>
            <label><span>Kota/Kabupaten</span><input required value={city} onChange={(e) => setCity(e.target.value)} /></label>
            <label><span>Kode ADM4 BMKG</span><input required pattern="\d{2}\.\d{2}\.\d{2}\.\d{4}" title="Format XX.XX.XX.XXXX" value={adm4} onChange={(e) => setAdm4(e.target.value)} placeholder="35.73.02.1001" /></label>
            <label><span>Latitude</span><input required type="number" step="any" min="-11" max="6" value={lat} onChange={(e) => setLat(e.target.value)} /></label>
            <label><span>Longitude</span><input required type="number" step="any" min="95" max="141" value={lng} onChange={(e) => setLng(e.target.value)} /></label>
            <label><span>Radius (meter)</span><input required type="number" min="100" max="5000" value={radius} onChange={(e) => setRadius(e.target.value)} /></label>
            <div className={styles.zoneManagerActions}>
              <button type="submit" className={styles.simulateButton} disabled={busy}>
                {busy && <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />}
                {editingId ? "Simpan perubahan zona" : "Tambah zona"}
              </button>
              {editingId && (
                <button type="button" className={styles.resetButton} onClick={resetForm} disabled={busy}>
                  Batal edit
                </button>
              )}
              {message && (
                <p className={message.kind === "ok" ? styles.statusFeedbackOk : styles.statusFeedbackError} role={message.kind === "ok" ? "status" : "alert"}>
                  {message.text}
                </p>
              )}
            </div>
          </form>

          {zones.length > 0 && (
            <ul className={styles.zoneList} aria-label="Daftar zona terdaftar">
              {zones.map((zone) => (
                <li key={zone.id} className={styles.zoneListItem}>
                  <div>
                    <strong>{zone.name}</strong>
                    <span>{zone.district} · {zone.adm4_code} · radius {zone.radius_meters} m</span>
                  </div>
                  <div className={styles.zoneListActions}>
                    <button type="button" onClick={() => startEdit(zone)} disabled={busy} aria-label={`Edit zona ${zone.name}`}>
                      <PencilLine size={14} aria-hidden="true" /> Edit
                    </button>
                    {confirmDeleteId === zone.id ? (
                      <>
                        <button type="button" className={styles.dangerButtonSmall} onClick={() => void handleDelete(zone.id)} disabled={busy} aria-label={`Konfirmasi hapus zona ${zone.name}`}>
                          Ya, hapus
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} disabled={busy} aria-label={`Batal hapus zona ${zone.name}`}>
                          Batal
                        </button>
                      </>
                    ) : (
                      <button type="button" className={styles.zoneDeleteBtn} onClick={() => setConfirmDeleteId(zone.id)} disabled={busy} aria-label={`Hapus zona ${zone.name}`}>
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
