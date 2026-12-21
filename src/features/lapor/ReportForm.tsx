"use client";

import dynamic from "next/dynamic";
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
  Navigation,
  Send,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import type { ReportResponse } from "@/types/deras";
import { ApiRequestError, submitReport } from "./api";
import { formatCoordinate, formatFileSize } from "./format";
import { compressReportImage } from "./image-compress";
import { saveDraft, type OfflineReportDraft } from "./offline-queue";
import { isValidCoordinates, type useGeolocation } from "./use-geolocation";
import { VerificationCard } from "./VerificationCard";

const LocationMap = dynamic(() => import("./LocationMap"), {
  ssr: false,
  loading: () => <div className="lapor-map lapor-map-loading"><LoaderCircle className="lapor-spin" size={22} /> Menyiapkan peta...</div>,
});

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

type ReportFormProps = {
  geolocation: ReturnType<typeof useGeolocation>;
  online: boolean;
  initialDraft?: OfflineReportDraft | null;
  onSaved: (id: string) => void;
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
  onDraftSaved,
  onResetForm,
  onHistory,
}: ReportFormProps) {
  const { coordinates, status: locationStatus, error: locationError, requestLocation, setManualLocation } = geolocation;
  const [photo, setPhoto] = useState<File | null>(() => draftToFile(initialDraft));
  const [compressionNote, setCompressionNote] = useState<string | null>(() =>
    initialDraft ? "Foto dimuat dari draf offline." : null,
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
    initialDraft ? "Draf dimuat ke formulir. Periksa kembali lalu kirim atau simpan ulang." : null,
  );
  const [result, setResult] = useState<ReportResponse | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  useEffect(() => {
    if (result) {
      document.getElementById("hasil-verifikasi")?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
    }
  }, [result]);

  const errors = useMemo(() => {
    const next: Partial<Record<FieldName, string>> = {};
    if (!photo) next.photo = photoError ?? "Tambahkan foto saluran atau genangan.";
    if (!coordinates) next.location = "Tentukan lokasi dengan GPS atau ketuk titik kejadian di peta.";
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
    if (!ALLOWED_TYPES.includes(file.type)) {
      setPhoto(null);
      setPhotoError("Format foto harus JPEG, PNG, atau WebP.");
      return;
    }
    if (file.size === 0) {
      setPhoto(null);
      setPhotoError("File foto kosong. Ambil ulang foto kejadian.");
      return;
    }
    setCompressing(true);
    try {
      const processed = await compressReportImage(file);
      if (processed.file.size > MAX_FILE_SIZE) {
        setPhoto(null);
        setPhotoError("Ukuran foto masih melebihi 5 MB setelah kompresi. Pilih foto yang lebih kecil.");
        return;
      }
      setPhoto(processed.file);
      setPhotoError(null);
      if (processed.wasCompressed) {
        setCompressionNote(`Dikompresi ${formatFileSize(processed.originalBytes)} -> ${formatFileSize(processed.compressedBytes)}`);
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

  const resetForm = () => {
    onResetForm();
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
          ? "Penyimpanan perangkat penuh. Hapus beberapa draf lama lalu coba kembali."
          : error instanceof Error ? error.message : "Draf belum berhasil disimpan di perangkat.",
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
      if (response.report?.id) onSaved(response.report.id);
      setResult(response);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 0) {
        setNetworkFailure(true);
      }
      setSubmitError(error instanceof Error ? error.message : "Laporan belum berhasil dikirim. Silakan coba lagi.");
    } finally {
      setSubmitPhase("idle");
    }
  };

  if (result) {
    return <VerificationCard result={result} onReset={resetForm} onEdit={() => setResult(null)} onHistory={onHistory} />;
  }

  return (
    <form className="lapor-form lapor-view-enter" onSubmit={handleSubmit} noValidate aria-busy={busy}>
      <div className="lapor-safety-note">
        <Navigation size={20} aria-hidden="true" />
        <p><strong>Utamakan keselamatan.</strong> Foto dari pinggir saluran, jangan berdiri di jalan atau masuk ke genangan.</p>
      </div>

      <div className="lapor-verification-promise">
        <Sparkles size={19} aria-hidden="true" />
        <p><strong>Verifikasi langsung setelah unggah.</strong> Jika AI visual tidak tersedia, mode fallback lokal menilai deskripsi dan ditandai dengan jelas.</p>
      </div>

      <div className="lapor-form-column-main">
        <section
          className={`lapor-form-section${dragActive ? " lapor-drop-active" : ""}`}
          aria-labelledby="foto-heading"
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            if (!busy) void choosePhoto(event.dataTransfer.files?.[0]);
          }}
        >
          <div className="lapor-section-heading">
            <span className="lapor-step">1</span>
            <div><p className="lapor-eyebrow">Bukti visual</p><h2 id="foto-heading">Foto kondisi saat ini</h2></div>
            {photo ? <span className="lapor-complete"><Check size={17} aria-label="Selesai" /></span> : null}
          </div>

          {preview && photo ? (
            <div className="lapor-photo-preview">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Pratinjau foto laporan yang akan dikirim" />
              <div className="lapor-photo-meta">
                <span><FileImage size={16} aria-hidden="true" /> {formatFileSize(photo.size)}{compressionNote ? ` · ${compressionNote}` : ""}</span>
                <button type="button" onClick={clearPhoto} disabled={busy} aria-label="Hapus foto"><Trash2 size={18} /> Hapus</button>
              </div>
            </div>
          ) : (
            <div className="lapor-photo-actions">
              <button className="lapor-capture-primary" type="button" onClick={() => cameraInput.current?.click()} disabled={busy}>
                <Camera size={25} aria-hidden="true" /><span><strong>{compressing ? "Mengompresi..." : "Ambil foto"}</strong><small>Kamera perangkat atau webcam</small></span>
              </button>
              <button className="lapor-capture-secondary" type="button" onClick={() => galleryInput.current?.click()} disabled={busy}>
                <ImagePlus size={22} aria-hidden="true" /><span>Pilih dari galeri</span>
              </button>
            </div>
          )}
          {preview && photo ? (
            <button className="lapor-text-button" type="button" onClick={() => cameraInput.current?.click()} disabled={busy}>
              <Camera size={17} aria-hidden="true" /> Ganti foto
            </button>
          ) : null}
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
          <p className="lapor-field-help">JPEG, PNG, atau WebP · seret &amp; jatuhkan file di desktop atau pakai kamera ponsel. Otomatis diperkecil di perangkat.</p>
          {visibleError("photo") ? <p className="lapor-field-error" role="alert">{visibleError("photo")}</p> : null}
        </section>

        <section className="lapor-form-section" aria-labelledby="detail-heading">
          <div className="lapor-section-heading">
            <span className="lapor-step">2</span>
            <div><p className="lapor-eyebrow">Detail singkat</p><h2 id="detail-heading">Ceritakan temuanmu</h2></div>
            {description.trim().length >= 10 ? <span className="lapor-complete"><Check size={17} aria-label="Selesai" /></span> : null}
          </div>
          <label className="lapor-field-label" htmlFor="description">Deskripsi kejadian <span>Wajib</span></label>
          <textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            onBlur={() => markTouched("description")}
            placeholder="Contoh: Sampah plastik menutup hampir seluruh saluran depan gang."
            rows={4}
            maxLength={1000}
            disabled={busy}
            aria-invalid={Boolean(visibleError("description"))}
            aria-describedby="description-help description-error"
          />
          <div id="description-help" className="lapor-field-help lapor-character-row">
            <span>Sebutkan hal yang terlihat, bukan dugaan penyebab.</span><span>{description.length}/1.000</span>
          </div>
          <p id="description-error" className="lapor-field-error" role="alert">{visibleError("description")}</p>

          <label className="lapor-field-label" htmlFor="reporter-name">Nama pelapor <span className="lapor-optional">Opsional</span></label>
          <div className="lapor-input-with-icon">
            <UserRound size={19} aria-hidden="true" />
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
          </div>
          <p className="lapor-field-help"><LockKeyhole size={14} /> Untuk privasi publik, nama pribadi disamarkan di peta umum.</p>
        </section>
      </div>

      <div className="lapor-form-column-side">
        <section className="lapor-form-section" aria-labelledby="lokasi-heading">
          <div className="lapor-section-heading">
            <span className="lapor-step">3</span>
            <div><p className="lapor-eyebrow">Titik kejadian</p><h2 id="lokasi-heading">Konfirmasi lokasi</h2></div>
            {coordinates && !errors.location ? <span className="lapor-complete"><Check size={17} aria-label="Selesai" /></span> : null}
          </div>

          <div className={`lapor-location-status lapor-location-${locationStatus}`} aria-live="polite">
            {locationStatus === "locating" ? <LoaderCircle className="lapor-spin" size={21} aria-hidden="true" /> : <MapPin size={21} aria-hidden="true" />}
            <div>
              <strong>{locationStatus === "locating" ? "Mencari GPS..." : coordinates ? coordinates.source === "gps" ? "Titik GPS ditemukan" : "Titik dipilih manual" : "Lokasi belum ditentukan"}</strong>
              {coordinates ? (
                <span>
                  {formatCoordinate(coordinates.lat)}, {formatCoordinate(coordinates.lng)}
                  {coordinates.accuracy !== null ? ` · akurasi ±${Math.round(coordinates.accuracy)} m` : " · tanpa akurasi GPS"}
                </span>
              ) : <span>GPS otomatis atau pilih pin pada peta.</span>}
            </div>
            <button type="button" onClick={requestLocation} disabled={busy || locationStatus === "locating"} aria-label="Cari ulang lokasi GPS">
              <LocateFixed size={19} /><span>{coordinates ? "Ulangi" : "Cari GPS"}</span>
            </button>
          </div>
          {coordinates?.source === "gps" && coordinates.accuracy !== null && coordinates.accuracy > 100 ? (
            <p className="lapor-accuracy-warning"><Crosshair size={17} /> Akurasi GPS cukup rendah. Geser pin ke lokasi kejadian bila perlu.</p>
          ) : null}
          {locationError ? <p className="lapor-location-error">{locationError}</p> : null}
          <LocationMap coordinates={coordinates} onChange={setManualLocation} />
          {visibleError("location") ? <p className="lapor-field-error" role="alert">{visibleError("location")}</p> : null}
        </section>

        <div className="lapor-submit-dock">
        {draftNotice ? <div className="lapor-draft-feedback" role="status"><strong>Draf lokal tersimpan</strong><p>{draftNotice}</p></div> : null}
        {submitError ? <div className="lapor-submit-error" role="alert"><strong>Laporan belum terkirim</strong><p>{submitError}</p></div> : null}
        {busy ? (
          <div className="lapor-progress-card" role="status" aria-live="assertive">
            {submitPhase === "verifying" ? <Sparkles size={25} aria-hidden="true" /> : <Upload size={25} aria-hidden="true" />}
            <div>
              <strong>{compressing ? "Menyiapkan foto..." : submitPhase === "verifying" ? "Memverifikasi laporan..." : `Mengunggah foto... ${uploadProgress}%`}</strong>
              <p>{submitPhase === "verifying" ? "AI memeriksa foto; bila tidak tersedia, fallback lokal menilai deskripsi. Mohon tetap di halaman ini." : "Foto dan titik lokasi sedang dikirim dengan aman."}</p>
            </div>
            {submitPhase === "uploading" ? <progress max="100" value={uploadProgress}>{uploadProgress}%</progress> : <LoaderCircle className="lapor-spin" size={23} aria-hidden="true" />}
          </div>
        ) : null}

        <button className="lapor-submit" type="submit" disabled={busy || savingDraft}>
          {busy ? <LoaderCircle className="lapor-spin" size={21} aria-hidden="true" /> : <Send size={21} aria-hidden="true" />}
          {busy ? "Sedang memproses" : "Kirim untuk verifikasi AI"}
        </button>
        {!online || networkFailure ? (
          <button
            className="lapor-save-draft-btn"
            type="button"
            onClick={() => void handleSaveDraft()}
            disabled={busy || savingDraft}
          >
            {savingDraft ? <LoaderCircle className="lapor-spin" size={18} aria-hidden="true" /> : <HardDriveDownload size={18} aria-hidden="true" />}
            {savingDraft ? "Menyimpan draf..." : "Simpan sebagai draf offline"}
          </button>
        ) : null}
        <p className="lapor-online-requirement">
          {online && !networkFailure
            ? "Pengiriman membutuhkan internet. Jangan tutup halaman hingga hasil verifikasi muncul."
            : "Tanpa koneksi, draf disimpan di perangkat ini dan dapat dikirim ulang saat kembali online."}
        </p>
      </div>
      </div>
    </form>
  );
}
