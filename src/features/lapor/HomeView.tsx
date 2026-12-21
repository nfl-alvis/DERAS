import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellOff,
  Camera,
  CheckCircle2,
  ChevronDown,
  CloudRain,
  Download,
  Info,
  LoaderCircle,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import type { DashboardSnapshot, ZoneSnapshot } from "@/types/deras";
import { DEFAULT_CENTER, distanceInMeters, formatDateTime, formatDistance, riskLabels } from "./format";
import type { useGeolocation } from "./use-geolocation";
import type { usePwa } from "./use-pwa";

type HomeViewProps = {
  snapshot: DashboardSnapshot | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  geolocation: ReturnType<typeof useGeolocation>;
  pwa: ReturnType<typeof usePwa>;
  onReport: () => void;
};

function formatWeatherSource(source: string) {
  const normalized = source.toLowerCase();
  if (normalized.includes("fallback")) return "cuaca fallback";
  if (normalized.includes("cache")) return "cache BMKG";
  if (normalized.includes("seed")) return "data demo lokal";
  if (normalized.includes("bmkg")) return "BMKG";
  return source;
}

function nearestZone(zones: ZoneSnapshot[], point: { lat: number; lng: number }) {
  if (zones.length === 0) return null;
  return zones.reduce((nearest, zone) =>
    distanceInMeters(point, zone) < distanceInMeters(point, nearest) ? zone : nearest,
  );
}

export function HomeView({ snapshot, loading, error, onRefresh, geolocation, pwa, onReport }: HomeViewProps) {
  const { coordinates, requestLocation, status: locationStatus, error: locationError } = geolocation;
  const point = coordinates ?? DEFAULT_CENTER;
  const zone = snapshot ? nearestZone(snapshot.zones, point) : null;
  const distance = zone ? distanceInMeters(point, zone) : null;
  const modeLabel = snapshot?.mode === "local" ? "Data demo lokal" : "Data Supabase";

  return (
    <div className="lapor-home lapor-view-enter">
      <div className="lapor-home-primary">
      <section className="lapor-risk-card" aria-labelledby="risk-heading">
        <div className="lapor-risk-topline">
          <span className="lapor-live-label"><span /> Risiko di sekitarmu</span>
          <button type="button" onClick={onRefresh} disabled={loading} aria-label="Muat ulang data risiko"><RefreshCw className={loading ? "lapor-spin" : ""} size={17} /></button>
        </div>

        {loading && !snapshot ? (
          <div className="lapor-loading-state" role="status"><LoaderCircle className="lapor-spin" size={25} /><span>Memuat kondisi zona…</span></div>
        ) : error && !snapshot ? (
          <div className="lapor-inline-error" role="alert"><AlertTriangle size={22} /><div><strong>Data risiko belum tersedia</strong><p>{error}</p></div><button onClick={onRefresh}>Coba lagi</button></div>
        ) : zone ? (
          <>
            <div className="lapor-risk-main">
              <div>
                <div className="lapor-zone-name"><MapPin size={17} aria-hidden="true" /><h2 id="risk-heading">{zone.name}</h2></div>
                <p>{zone.district} · {zone.city}</p>
                <span className="lapor-risk-distance">
                  {coordinates ? `${formatDistance(distance ?? 0)} dari titikmu` : "Zona demo terdekat pusat Malang"}
                </span>
              </div>
              <div className={`lapor-risk-badge lapor-risk-${zone.status}`}><span>{riskLabels[zone.status]}</span><small>Skor {zone.risk_score} · SIAGA ≥6</small></div>
            </div>
            <div className={`lapor-status-banner lapor-status-${zone.status}`}>
              {zone.status === "aman" ? <ShieldCheck size={23} aria-hidden="true" /> : <AlertTriangle size={23} aria-hidden="true" />}
              <div><strong>{riskLabels[zone.status]}</strong><p>{zone.status === "aman" ? "Aliran relatif normal. Tetap pantau perubahan cuaca." : zone.status === "waspada" ? "Ada faktor cuaca atau laporan yang perlu diwaspadai." : "Hindari area rawan dan ikuti arahan petugas setempat."}</p></div>
            </div>
            {zone.is_simulated ? <div className="lapor-simulation-label"><Sparkles size={16} /> SIMULASI: bukan kondisi darurat aktual</div> : null}
            <dl className="lapor-risk-breakdown">
              <div><dt><CloudRain size={17} /> Cuaca efektif</dt><dd>{zone.effective_weather_condition} <span>+{zone.effective_rain_score}</span></dd></div>
              <div><dt><Camera size={17} /> Bobot laporan aktif</dt><dd>Sekitar 1 km <span>+{zone.report_weight}</span></dd></div>
            </dl>
            <p className="lapor-source-note">
              {zone.is_simulated ? "Skenario curah hujan simulasi. " : zone.weather_source.toLowerCase().includes("fallback") ? "Cuaca fallback, bukan pengamatan BMKG langsung. " : `Sumber cuaca: ${formatWeatherSource(zone.weather_source)}. `}
              {distance !== null && distance > 1000 ? "Di luar radius 1 km zona; indikator ini hanya menunjukkan zona terdekat. " : ""}
              Diperbarui {formatDateTime(zone.updated_at)}.
            </p>
            <Link className="lapor-map-story" href="/dashboard">
              <span><strong>Lihat peta risiko</strong><small>Zona, sumber cuaca, dan laporan terverifikasi.</small></span>
              <ArrowUpRight size={20} aria-hidden="true" />
            </Link>
          </>
        ) : (
          <div className="lapor-empty-state"><Info size={25} /><h2>Zona belum tersedia</h2><p>Belum ada data zona yang dapat dibandingkan dengan lokasimu.</p></div>
        )}
        {!coordinates ? (
          <button className="lapor-gps-button" type="button" onClick={requestLocation} disabled={locationStatus === "locating"}>
            {locationStatus === "locating" ? <LoaderCircle className="lapor-spin" size={19} /> : <MapPin size={19} />}
            {locationStatus === "locating" ? "Mencari lokasimu…" : "Gunakan lokasi saya saat ini"}
          </button>
        ) : (
          <button className="lapor-gps-button lapor-gps-secondary" type="button" onClick={requestLocation} disabled={locationStatus === "locating"}>
            <RefreshCw className={locationStatus === "locating" ? "lapor-spin" : ""} size={18} /> Perbarui titik GPS
          </button>
        )}
        {locationError ? <p className="lapor-home-location-error">{locationError}</p> : null}
      </section>

      {error && snapshot ? <p className="lapor-stale-note" role="status">Pembaruan terakhir gagal. Data yang tampil mungkin bukan kondisi terbaru.</p> : null}

      <button className="lapor-primary-action" type="button" onClick={onReport}>
        <span className="lapor-action-icon"><Camera size={27} aria-hidden="true" /></span>
        <span><strong>Lapor saluran atau genangan</strong><small>Kamera + GPS · verifikasi segera setelah unggah</small></span>
        <ArrowRight size={22} aria-hidden="true" />
      </button>
      </div>

      <aside className="lapor-home-side" aria-label="Informasi dan pemasangan aplikasi">
      {snapshot?.alerts[0] ? (
        <section className={`lapor-latest-alert lapor-alert-${snapshot.alerts[0].severity}`} aria-labelledby="latest-alert-heading">
          <div className="lapor-card-title"><Bell size={19} /><h2 id="latest-alert-heading">Peringatan terbaru</h2><span>{formatDateTime(snapshot.alerts[0].created_at)}</span></div>
          {snapshot.alerts[0].triggered_by === "simulasi" ? <span className="lapor-simulation-chip">SIMULASI</span> : null}
          <strong>{snapshot.alerts[0].title}</strong>
          <p>{snapshot.alerts[0].message}</p>
          {snapshot.alerts[0].zone_name ? <small><MapPin size={14} /> {snapshot.alerts[0].zone_name}</small> : null}
        </section>
      ) : null}

      <section className="lapor-settings-card" aria-labelledby="notification-heading">
        <span className="lapor-settings-icon"><Bell size={22} aria-hidden="true" /></span>
        <div>
          <h2 id="notification-heading">Peringatan dini di perangkat ini</h2>
          <p>{pwa.notificationPermission === "granted" ? "Aktif. Alert baru diperiksa setiap 30 detik saat aplikasi terbuka." : pwa.notificationPermission === "denied" ? "Izin diblokir browser. Aktifkan melalui pengaturan situs untuk menerima alert sistem." : pwa.notificationPermission === "unsupported" ? "Browser ini tidak mendukung Notification API. Alert tetap tampil di Beranda." : "Izinkan notifikasi untuk menerima alert baru. Alert simulasi selalu diberi label."}</p>
          {pwa.notificationError ? <span className="lapor-notification-error">{pwa.notificationError}</span> : null}
        </div>
        {pwa.notificationPermission === "granted" ? <span className="lapor-setting-active"><CheckCircle2 size={18} /> Aktif</span> : pwa.notificationPermission === "unsupported" ? <BellOff size={22} aria-label="Tidak didukung" /> : pwa.notificationPermission === "denied" ? <BellOff size={22} aria-label="Izin diblokir" /> : (
          <button type="button" onClick={() => void pwa.requestNotifications()}>Aktifkan</button>
        )}
      </section>

      {!pwa.installed && pwa.installAvailable ? (
        <button className="lapor-install-card" type="button" onClick={() => void pwa.install()}>
          <Smartphone size={23} /><span><strong>Pasang aplikasi DERAS</strong><small>Lapor dan Radar langsung dari layar utama atau desktop.</small></span><Download size={21} />
        </button>
      ) : pwa.installed ? (
        <p className="lapor-installed-note"><CheckCircle2 size={17} /> Aplikasi DERAS terpasang di perangkat ini.</p>
      ) : (
        <div className="lapor-install-guide">
          <Smartphone size={20} aria-hidden="true" />
          <div>
            <strong>Tersedia sebagai aplikasi web (PWA)</strong>
            <p>Di Chrome/Edge pilih menu Instal aplikasi, atau di Safari iOS ketuk Bagikan lalu Tambahkan ke Layar Utama. Versi Android (Capacitor) memakai halaman yang sama.</p>
          </div>
        </div>
      )}

      <details className="lapor-how-card">
        <summary><span><small>CARA KERJA</small><strong>Bagaimana laporan diverifikasi?</strong></span><ChevronDown size={20} aria-hidden="true" /></summary>
        <ol>
          <li><span>01</span><div><strong>Ambil bukti dengan aman</strong><p>Foto saluran tersumbat atau genangan, lalu pastikan titik kejadian.</p></div></li>
          <li><span>02</span><div><strong>AI melakukan penyaringan</strong><p>Foto yang tidak relevan ditolak agar peta tetap dapat dipercaya. Fallback lokal diberi label.</p></div></li>
          <li><span>03</span><div><strong>Risiko zona diperbarui</strong><p>Laporan valid berbobot sesuai keparahan di radius 1 km.</p></div></li>
        </ol>
      </details>

      <p className="lapor-data-footnote">{modeLabel}{snapshot ? ` · Snapshot ${formatDateTime(snapshot.updated_at)}` : ""}. Bukan pengganti arahan resmi BPBD.</p>
      </aside>
    </div>
  );
}
