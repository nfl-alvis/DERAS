"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Check,
  Crosshair,
  FileImage,
  HardDriveDownload,
  ImagePlus,
  LoaderCircle,
  LocateFixed,
  LockKeyhole,
  MapPin,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import {
  findKelurahanContainingPoint,
  loadMalangBoundaries,
  type GeoFeature,
  type KelurahanProperties,
} from "@/lib/malang-boundaries";
import type { Report, ReportResponse } from "@/types/deras";
import { ApiRequestError, submitReport } from "./api";
import { formatCoordinate, formatFileSize } from "./format";
import { compressReportImage } from "./image-compress";
import { saveDraft, type OfflineReportDraft } from "./offline-queue";
import { isValidCoordinates, type useGeolocation } from "./use-geolocation";
import { VerificationCard } from "./VerificationCard";

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

type ReportFormProps = {
  geolocation: ReturnType<typeof useGeolocation>;
  online: boolean;
  initialDraft?: OfflineReportDraft | null;
  onSaved: (id: string, report?: Report) => void;
  onDraftSubmitted?: (draftId: string) => void | Promise<void>;
  onDraftSaved?: () => void;
  onResetForm: () => void;
  onHistory: () => void;
};

type SubmitPhase = "idle" | "uploading" | "verifying";
type FieldName = "photo" | "location" | "description";

function draftToFile(draft: OfflineReportDraft | null | undefined): File | null {
  if (!draft) return null;
  return new File(
    [draft.blob],
    draft.name || "draf-laporan.jpg",
    { type: draft.type || draft.blob.type || "image/jpeg" },
  );
}

export function ReportForm({
  geolocation,
  online,
  initialDraft,
  onSaved,
  onDraftSubmitted,
  onDraftSaved,
  onResetForm,
  onHistory,
}: ReportFormProps) {
  const { coordinates, status: locationStatus, error: locationError, requestLocation } = geolocation;
  const [photo, setPhoto] = useState<File | null>(() => draftToFile(initialDraft));
  const [compressionNote, setCompressionNote] = useState<string | null>(() =>
    initialDraft ? "Dimuat dari draf" : null,
  );
  const [compressing, setCompressing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [description, setDescription] = useState(() => initialDraft?.description ?? "");
  const [reporterName, setReporterName] = useState(() => initialDraft?.reporterName ?? "");
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [touched, setTouched] = useState<Set<FieldName>>(new Set());
  const [submitPhase, setSubmitPhase] = useState<SubmitPhase>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [networkFailure, setNetworkFailure] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(() =>
    initialDraft ? "Draf dimuat. Periksa ulang sebelum kirim." : null,
  );
  const [result, setResult] = useState<ReportResponse | null>(null);
  const [kelurahanFeatures, setKelurahanFeatures] = useState<Array<GeoFeature<KelurahanProperties>>>([]);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    let active = true;
    void loadMalangBoundaries().then((loaded) => {
      if (active && loaded) setKelurahanFeatures(loaded.kelurahan.features);
    });
    return () => {
      active = false;
    };
  }, []);

  const detectedKelurahan = useMemo(() => {
    if (!coordinates || kelurahanFeatures.length === 0 || !isValidCoordinates(coordinates)) return null;
    return findKelurahanContainingPoint(coordinates.lat, coordinates.lng, kelurahanFeatures);
  }, [coordinates, kelurahanFeatures]);

  useEffect(() => {
    if (!photo || result) return;
    const img = previewImgRef.current;
    if (!img) return;
    const objectUrl = URL.createObjectURL(photo);
    img.src = objectUrl;
    return () => {
      img.removeAttribute("src");
      URL.revokeObjectURL(objectUrl);
    };
  }, [photo, result]);

  useEffect(() => {
    if (result) {
      document.getElementById("hasil-verifikasi")?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    }
  }, [result]);

  const isAllowedImage = (f: File) => {
    if (ALLOWED_TYPES.includes(f.type)) return true;
    if (!f.type && /\.(jpe?g|png|webp)$/i.test(f.name)) return true;
    return false;
  };

  const errors = useMemo(() => {
    const next: Partial<Record<FieldName, string>> = {};
    if (!photo) next.photo = photoError ?? "Tambahkan foto saluran atau genangan.";
    if (!coordinates) next.location = "Ketuk peta di samping atau gunakan GPS untuk menandai titik.";
    else if (!isValidCoordinates(coordinates) || coordinates.lat < -11 || coordinates.lat > 6 || coordinates.lng < 95 || coordinates.lng > 141) {
      next.location = "Titik laporan harus berada di wilayah Indonesia.";
    }
    if (description.trim().length < 10) next.description = "Deskripsi perlu minimal 10 karakter.";
    else if (description.trim().length > 1000) next.description = "Deskripsi maksimal 1.000 karakter.";
    return next;
  }, [coordinates, description, photo, photoError]);

  const markTouched = (field: FieldName) => setTouched((current) => new Set(current).add(field));
  const visibleError = (field: FieldName) => (touched.has(field) ? errors[field] : undefined);
  const busy = submitPhase !== "idle" || compressing;

  const choosePhoto = async (file: File | undefined) => {
    markTouched("photo");
    setSubmitError(null);
    setCompressionNote(null);
    setResult(null);
    if (!file) return;
    if (!isAllowedImage(file)) {
      if (cameraInput.current) cameraInput.current.value = "";
      if (galleryInput.current) galleryInput.current.value = "";
      setPhoto(null);
      setPhotoError("Format foto harus JPEG, PNG, atau WebP.");
      return;
    }
    if (file.size === 0) {
      if (cameraInput.current) cameraInput.current.value = "";
      if (galleryInput.current) galleryInput.current.value = "";
      setPhoto(null);
      setPhotoError("File foto kosong.");
      return;
    }
    setCompressing(true);
    try {
      const processed = await compressReportImage(file);
      if (processed.file.size > MAX_FILE_SIZE) {
        if (cameraInput.current) cameraInput.current.value = "";
        if (galleryInput.current) galleryInput.current.value = "";
        setPhoto(null);
        setPhotoError("Ukuran foto masih melebihi 4 MB setelah kompresi.");
        return;
      }
      setPhoto(processed.file);
      setPhotoError(null);
      if (processed.wasCompressed) {
        setCompressionNote(`${formatFileSize(processed.originalBytes)} -> ${formatFileSize(processed.compressedBytes)}`);
      }
      if (locationStatus === "idle") requestLocation();
    } finally {
      setCompressing(false);
    }
  };

  const clearPhoto = () => {
    setPhoto(null);
    setPhotoError(null);
    setCompressionNote(null);
    if (cameraInput.current) cameraInput.current.value = "";
    if (galleryInput.current) galleryInput.current.value = "";
  };

  const handleSaveDraft = async () => {
    setTouched(new Set<FieldName>(["photo", "location", "description"]));
    setSubmitError(null);
    setDraftNotice(null);
    if (Object.keys(errors).length > 0 || !photo || !coordinates) return;
    setSavingDraft(true);
    try {
      await saveDraft({
        id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        blob: photo,
        name: photo.name,
        type: photo.type || "image/jpeg",
        lat: coordinates.lat,
        lng: coordinates.lng,
        accuracy: coordinates.accuracy,
        source: coordinates.source,
        description: description.trim(),
        reporterName: reporterName.trim(),
        createdAt: new Date().toISOString(),
      });
      clearPhoto();
      setDescription("");
      setTouched(new Set());
      setNetworkFailure(false);
      setDraftNotice("Tersimpan di perangkat, siap dikirim saat online.");
      onDraftSaved?.();
    } catch (error) {
      const isQuota = error instanceof DOMException && error.name === "QuotaExceededError";
      setSubmitError(
        isQuota
          ? "Penyimpanan perangkat penuh. Hapus beberapa draf lama."
          : error instanceof Error ? error.message : "Draf belum berhasil disimpan.",
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched(new Set<FieldName>(["photo", "location", "description"]));
    setSubmitError(null);
    setDraftNotice(null);
    setNetworkFailure(false);
    if (Object.keys(errors).length > 0 || !photo || !coordinates) return;

    setSubmitPhase("uploading");
    setUploadProgress(0);
    const formData = new FormData();
    formData.append("image", photo, photo.name);
    formData.append("lat", String(coordinates.lat));
    formData.append("lng", String(coordinates.lng));
    formData.append("description", description.trim());
    if (reporterName.trim()) formData.append("reporter_name", reporterName.trim());

    try {
      const response = await submitReport(formData, {
        onProgress: setUploadProgress,
        onVerifying: () => setSubmitPhase("verifying"),
      });
      if (response.report?.id && response.report.verification_status !== "rejected") {
        onSaved(response.report.id, response.report);
        if (initialDraft?.id) await onDraftSubmitted?.(initialDraft.id);
      }
      setResult(response);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 0) {
        setNetworkFailure(true);
      }
      setSubmitError(error instanceof Error ? error.message : "Laporan belum berhasil dikirim.");
    } finally {
      setSubmitPhase("idle");
    }
  };

  if (result) {
    return <VerificationCard result={result} onReset={onResetForm} onEdit={() => setResult(null)} onHistory={onHistory} />;
  }

  return (
    <form className="lapor-dispatch-form" onSubmit={handleSubmit} noValidate aria-busy={busy}>
      {/* Live coordinates bar synced directly with the full-bleed map canvas */}
      <div className="lapor-coord-sync-bar" aria-live="polite">
        <div className="lapor-coord-sync-info">
          {locationStatus === "locating" ? (
            <LoaderCircle className="lapor-spin" size={16} aria-hidden="true" />
          ) : (
            <MapPin size={16} aria-hidden="true" />
          )}
          <div>
            <strong>
              {locationStatus === "locating"
                ? "Mencari GPS..."
                : detectedKelurahan
                  ? `${detectedKelurahan.name} · Kec. ${detectedKelurahan.district}`
                  : coordinates
                    ? coordinates.source === "gps"
                      ? "Titik GPS ditemukan"
                      : "Titik dipilih manual"
                    : "Titik belum ditandai"}
            </strong>
            <span className="tabular-nums">
              {coordinates
                ? `${formatCoordinate(coordinates.lat)}, ${formatCoordinate(coordinates.lng)}${coordinates.accuracy !== null ? ` (±${Math.round(coordinates.accuracy)} m)` : ""}`
                : "Ketuk peta untuk menempatkan pin"}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="lapor-gps-chip"
          onClick={requestLocation}
          disabled={busy || locationStatus === "locating"}
        >
          <LocateFixed size={14} aria-hidden="true" />
          <span>{coordinates ? "Ulangi GPS" : "Cari GPS"}</span>
        </button>
      </div>

      {coordinates?.source === "gps" && coordinates.accuracy !== null && coordinates.accuracy > 100 ? (
        <p className="lapor-accuracy-warning"><Crosshair size={14} /> Akurasi GPS rendah. Geser pin di peta bila perlu.</p>
      ) : null}
      {locationError ? <p className="lapor-field-error">{locationError}</p> : null}
      {visibleError("location") ? <p className="lapor-field-error" role="alert">{visibleError("location")}</p> : null}

      {/* Photo dropzone */}
      <div
        className={`lapor-photo-stage${dragActive ? " lapor-drop-active" : ""}`}
        onDragEnter={(event) => {
          event.preventDefault();
          dragDepthRef.current += 1;
          if (!busy) setDragActive(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
        }}
        onDragLeave={() => {
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragActive(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          dragDepthRef.current = 0;
          setDragActive(false);
          if (!busy) void choosePhoto(event.dataTransfer.files?.[0]);
        }}
      >
        <div className="lapor-field-header">
          <h2 id="foto-heading">Foto kondisi saat ini</h2>
          {photo ? <span className="lapor-done-badge"><Check size={13} aria-label="Siap" /></span> : <span className="lapor-format-hint">JPEG/PNG/WebP · maks. 4 MB</span>}
        </div>

        {photo ? (
          <div className="lapor-photo-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={previewImgRef} alt="Pratinjau foto laporan yang akan dikirim" />
            <div className="lapor-photo-overlay">
              <span className="tabular-nums">
                <FileImage size={14} aria-hidden="true" /> {formatFileSize(photo.size)}
                {compressionNote ? ` · ${compressionNote}` : ""}
              </span>
              <div className="lapor-photo-overlay-actions">
                <button type="button" onClick={() => galleryInput.current?.click()} disabled={busy}>Ganti</button>
                <button type="button" className="lapor-danger-link" onClick={clearPhoto} disabled={busy} aria-label="Hapus foto">
                  <Trash2 size={14} /> Hapus
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="lapor-photo-actions">
            <button className="lapor-capture-primary" type="button" onClick={() => cameraInput.current?.click()} disabled={busy}>
              <Camera size={20} aria-hidden="true" />
              <span><strong>{compressing ? "Mengompresi..." : "Ambil foto"}</strong><small>Kamera / webcam</small></span>
            </button>
            <button className="lapor-capture-secondary" type="button" onClick={() => galleryInput.current?.click()} disabled={busy}>
              <ImagePlus size={19} aria-hidden="true" />
              <span>Pilih foto dari galeri</span>
            </button>
          </div>
        )}

        <input
          ref={cameraInput}
          className="lapor-visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          capture="environment"
          onChange={(event) => void choosePhoto(event.target.files?.[0])}
          tabIndex={-1}
          aria-label="Ambil foto dengan kamera belakang"
        />
        <input
          ref={galleryInput}
          className="lapor-visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={(event) => void choosePhoto(event.target.files?.[0])}
          tabIndex={-1}
          aria-label="Pilih foto dari galeri"
        />
        {visibleError("photo") ? <p className="lapor-field-error" role="alert">{visibleError("photo")}</p> : null}
      </div>

      {/* Description & reporter */}
      <div className="lapor-text-stage">
        <label className="lapor-field-label" htmlFor="description">
          Deskripsi kejadian <span className="tabular-nums">{description.length}/1.000</span>
        </label>
        <textarea
          id="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          onBlur={() => markTouched("description")}
          placeholder="Contoh: Sampah plastik menutup inlet saluran depan gang, air mulai naik ke tepi jalan."
          rows={3}
          maxLength={1000}
          disabled={busy}
          aria-invalid={Boolean(visibleError("description"))}
          aria-describedby={visibleError("description") ? "description-error" : undefined}
        />
        {visibleError("description") ? <p id="description-error" className="lapor-field-error" role="alert">{visibleError("description")}</p> : null}

        <label className="lapor-field-label" htmlFor="reporter-name">
          Nama pelapor <span>Opsional (disamarkan ke publik)</span>
        </label>
        <div className="lapor-input-with-icon">
          <UserRound size={16} aria-hidden="true" />
          <input
            id="reporter-name"
            type="text"
            value={reporterName}
            onChange={(event) => setReporterName(event.target.value)}
            autoComplete="name"
            maxLength={80}
            placeholder="Nama atau inisial"
            disabled={busy}
          />
          <LockKeyhole size={14} className="lapor-input-lock" aria-hidden="true" />
        </div>
      </div>

      {/* Submit Dock */}
      <div className="lapor-submit-dock">
        {draftNotice ? <div className="lapor-draft-feedback" role="status">{draftNotice}</div> : null}
        {submitError ? <div className="lapor-submit-error" role="alert">{submitError}</div> : null}

        {busy ? (
          <div className="lapor-progress-card" role="status" aria-live="assertive">
            {submitPhase === "verifying" ? <Sparkles size={18} aria-hidden="true" /> : <Upload size={18} aria-hidden="true" />}
            <div>
              <strong>
                {compressing
                  ? "Menyiapkan foto..."
                  : submitPhase === "verifying"
                    ? "Memverifikasi foto dengan AI..."
                    : `Mengunggah... ${uploadProgress}%`}
              </strong>
              {submitPhase === "uploading" ? <progress max="100" value={uploadProgress}>{uploadProgress}%</progress> : null}
            </div>
          </div>
        ) : null}

        <button className="lapor-submit" type="submit" disabled={busy || savingDraft}>
          {busy ? <LoaderCircle className="lapor-spin" size={18} aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}
          {busy ? "Sedang memproses..." : "Kirim untuk verifikasi AI"}
        </button>

        {!online || networkFailure ? (
          <button
            className="lapor-save-draft-btn"
            type="button"
            onClick={() => void handleSaveDraft()}
            disabled={busy || savingDraft}
          >
            {savingDraft ? <LoaderCircle className="lapor-spin" size={16} aria-hidden="true" /> : <HardDriveDownload size={16} aria-hidden="true" />}
            {savingDraft ? "Menyimpan..." : "Simpan sebagai draf offline"}
          </button>
        ) : null}

        <p className="lapor-safety-footnote">
          Ambil foto dari tepi saluran. Jangan masuk ke arus atau genangan.
        </p>
      </div>
    </form>
  );
}
