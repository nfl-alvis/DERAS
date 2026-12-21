import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellOff,
  Camera,
  CheckCircle2,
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
  const modeLabel = snapshot?.mode === "local" ? "Data demo lokal" : "Database Supabase";
  const [isMobileWeb, setIsMobileWeb] = useState(false);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 859px), (pointer: coarse)");
    const sync = () => setIsMobileWeb(mobileQuery.matches);
    sync();
    mobileQuery.addEventListener("change", sync);
    return () => mobileQuery.removeEventListener("change", sync);
  }, []);

  return (
    <div className="lapor-home lapor-view-enter">
      <div className="lapor-home-primary">
        <section className="lapor-risk-card" aria-labelledby="risk-heading">
          <div className="lapor-risk-topline">
            <span className="lapor-live-label"><span /> Kondisi wilayah terdekat</span>
            <button type="button" onClick={onRefresh} disabled={loading} aria-label="Muat ulang data risiko">
              <RefreshCw className={loading ? "lapor-spin" : ""} size={16} />
            </button>
          </div>

          {loading && !snapshot ? (
            <div className="lapor-loading-state" role="status"><LoaderCircle className="lapor-spin" size={22} /><span>Memuat kondisi zona...</span></div>
          ) : error && !snapshot ? (
            <div className="lapor-inline-error" role="alert">
              <AlertTriangle size={20} />
              <div><strong>Data risiko belum tersedia</strong><p>{error}</p></div>
              <button onClick={onRefresh}>Coba lagi</button>
            </div>
          ) : zone ? (
            <>
              <div className="lapor-risk-main">
                <div>
                  <div className="lapor-zone-name"><MapPin size={16} aria-hidden="true" /><h2 id="risk-heading">{zone.name}</h2></div>
                  <p>{zone.district}, {zone.city}</p>
                  <span className="lapor-risk-distance">
                    {coordinates ? `${formatDistance(distance ?? 0)} dari titikmu` : "Zona terdekat pusat Malang"}
                  </span>
                </div>
                <div className={`lapor-risk-badge lapor-risk-${zone.status}`}>
                  <span>{riskLabels[zone.status]}</span>
                  <small className="tabular-nums">Skor {zone.risk_score} / SIAGA ≥6</small>
                </div>
              </div>

              <div className={`lapor-status-banner lapor-status-${zone.status}`}>
                {zone.status === "aman" ? <ShieldCheck size={19} aria-hidden="true" /> : <AlertTriangle size={19} aria-hidden="true" />}
                <div>
                  <strong>{riskLabels[zone.status]}</strong>
                  <p>
                    {zone.status === "aman"
                      ? "Aliran terpantau normal. Tetap pantau saat hujan turun."
                      : zone.status === "waspada"
                        ? "Curah hujan atau laporan sumbatan mulai meningkatkan risiko."
                        : "Risiko tinggi di radius 1 km. Hindari area tergenang."}
                  </p>
                </div>
              </div>

              {zone.is_simulated ? (
                <div className="lapor-simulation-label"><Sparkles size={15} /> SIMULASI DEMO: bukan kondisi darurat aktual</div>
              ) : null}

              <dl className="lapor-risk-breakdown">
                <div>
                  <dt><CloudRain size={15} /> Cuaca efektif</dt>
                  <dd>{zone.effective_weather_condition} <span className="tabular-nums">+{zone.effective_rain_score}</span></dd>
                </div>
                <div>
                  <dt><Camera size={15} /> Bobot laporan aktif (1 km)</dt>
                  <dd>Terverifikasi <span className="tabular-nums">+{zone.report_weight}</span></dd>
                </div>
              </dl>

              <p className="lapor-source-note">
                {zone.is_simulated
                  ? "Skenario curah hujan simulasi. "
                  : zone.weather_source.toLowerCase().includes("fallback")
                    ? "Cuaca fallback, bukan pengamatan BMKG langsung. "
                    : `Sumber cuaca: ${formatWeatherSource(zone.weather_source)}. `}
                {distance !== null && distance > 1000 ? "Di luar radius 1 km zona; menampilkan titik terdekat. " : ""}
                Diperbarui {formatDateTime(zone.updated_at)}.
              </p>
            </>
          ) : (
            <div className="lapor-empty-state"><Info size={24} /><h2>Zona belum tersedia</h2><p>Belum ada data zona pemantauan.</p></div>
          )}

          <div className="lapor-home-actions">
            <button className="lapor-primary-action" type="button" onClick={onReport}>
              <span className="lapor-action-icon"><Camera size={22} aria-hidden="true" /></span>
              <span><strong>Lapor saluran atau genangan</strong><small>Foto kondisi, titik peta/GPS, dan deskripsi singkat</small></span>
              <ArrowRight size={19} aria-hidden="true" />
            </button>

            <button
              className={`lapor-gps-button${coordinates ? " lapor-gps-secondary" : ""}`}
              type="button"
              onClick={requestLocation}
              disabled={locationStatus === "locating"}
            >
              {locationStatus === "locating" ? (
                <LoaderCircle className="lapor-spin" size={17} />
              ) : coordinates ? (
                <RefreshCw size={16} />
              ) : (
                <MapPin size={17} />
              )}
              {locationStatus === "locating"
                ? "Mencari lokasi..."
                : coordinates
                  ? "Perbarui titik GPS"
                  : "Gunakan lokasi saya saat ini"}
            </button>
          </div>
          {locationError ? <p className="lapor-home-location-error">{locationError}</p> : null}
        </section>

        {error && snapshot ? <p className="lapor-stale-note" role="status">Pembaruan terakhir gagal. Menampilkan snapshot sebelumnya.</p> : null}
      </div>

      <aside className="lapor-home-side" aria-label="Informasi dan pengingat">
        {snapshot?.alerts[0] ? (
          <section className={`lapor-latest-alert lapor-alert-${snapshot.alerts[0].severity}`} aria-labelledby="latest-alert-heading">
            <div className="lapor-card-title">
              <Bell size={16} />
              <h2 id="latest-alert-heading">Peringatan terbaru</h2>
              <span>{formatDateTime(snapshot.alerts[0].created_at)}</span>
            </div>
            {snapshot.alerts[0].triggered_by === "simulasi" ? <span className="lapor-simulation-chip">SIMULASI</span> : null}
            <strong>{snapshot.alerts[0].title}</strong>
            <p>{snapshot.alerts[0].message}</p>
            {snapshot.alerts[0].zone_name ? <small><MapPin size={13} /> {snapshot.alerts[0].zone_name}</small> : null}
          </section>
        ) : null}

        <section className="lapor-settings-card" aria-labelledby="notification-heading">
          <span className="lapor-settings-icon"><Bell size={18} aria-hidden="true" /></span>
          <div>
            <h2 id="notification-heading">Notifikasi browser</h2>
            <p>
              {pwa.notificationPermission === "granted"
                ? "Aktif. Alert diperiksa setiap 30 detik saat halaman terbuka."
                : pwa.notificationPermission === "denied"
                  ? "Izin diblokir browser. Ubah melalui pengaturan situs jika ingin menerima alert."
                  : pwa.notificationPermission === "unsupported"
                    ? "Browser ini tidak mendukung Notification API."
                    : "Terima pemberitahuan alert baru saat tab aktif."}
            </p>
            {pwa.notificationError ? <span className="lapor-notification-error">{pwa.notificationError}</span> : null}
          </div>
          {pwa.notificationPermission === "granted" ? (
            <span className="lapor-setting-active"><CheckCircle2 size={16} /> Aktif</span>
          ) : pwa.notificationPermission === "unsupported" || pwa.notificationPermission === "denied" ? (
            <BellOff size={18} aria-label="Tidak aktif" />
          ) : (
            <button type="button" onClick={() => void pwa.requestNotifications()}>Aktifkan</button>
          )}
        </section>

        <Link className="lapor-map-story" href="/dashboard">
          <span>
            <strong>Buka peta Radar</strong>
            <small>Pantau seluruh zona Malang dan antrean laporan.</small>
          </span>
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>

        {isMobileWeb && !pwa.installed && pwa.installAvailable ? (
          <button className="lapor-install-card" type="button" onClick={() => void pwa.install()}>
            <Smartphone size={20} />
            <span><strong>Pasang aplikasi DERAS</strong><small>Tambahkan pintasan ke layar utama ponsel.</small></span>
            <Download size={18} />
          </button>
        ) : isMobileWeb && pwa.installed ? (
          <p className="lapor-installed-note"><CheckCircle2 size={16} /> Aplikasi DERAS terpasang di ponsel ini.</p>
        ) : isMobileWeb ? (
          <div className="lapor-install-guide">
            <Smartphone size={18} aria-hidden="true" />
            <div>
              <strong>Pasang aplikasi DERAS</strong>
              <p>Buka menu browser ponsel lalu pilih Tambahkan ke Layar Utama untuk akses cepat.</p>
            </div>
          </div>
        ) : null}

        <p className="lapor-data-footnote">
          {modeLabel}{snapshot ? ` · ${formatDateTime(snapshot.updated_at)}` : ""}. Bukan pengganti arahan resmi BPBD.
        </p>
      </aside>
    </div>
  );
}
