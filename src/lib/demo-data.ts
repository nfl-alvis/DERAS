import type {
  AdminAuditEntry,
  Alert,
  OfficerAccount,
  OperationalSettings,
  Report,
  ZoneRiskHistoryPoint,
  ZoneSnapshot,
} from "@/types/deras";
import { calculateZoneRisk } from "@/lib/risk";

export interface StoredOfficerAccount extends OfficerAccount {
  password_hash: string;
}

export const DEFAULT_OPERATIONAL_SETTINGS: OperationalSettings = {
  default_zone_radius_meters: 1000,
  waspada_threshold: 4,
  siaga_threshold: 6,
  weather_cache_minutes: 15,
  report_rate_limit_max: 15,
  public_redact_reporter: true,
};

export interface LocalState {
  version: 1;
  mediaSecret: string;
  sessionSecret?: string;
  statusTransitions: number;
  zones: ZoneSnapshot[];
  reports: Report[];
  alerts: Alert[];
  zoneHistory?: ZoneRiskHistoryPoint[];
  officers?: StoredOfficerAccount[];
  auditLog?: AdminAuditEntry[];
  settings?: OperationalSettings;
  deliveries: Array<{
    id: string;
    alert_id: string;
    channel: "telegram";
    target: string;
    status: "pending" | "sent" | "failed" | "skipped";
    attempt_count: number;
    last_error: string | null;
    sent_at: string | null;
    updated_at: string;
  }>;
}

const zoneSeeds = [
  ["10000000-0000-4000-8000-000000000001", "Dinoyo", "Lowokwaru", "35.73.05.1004", -7.9442, 112.6082, "Hujan Lebat", 4],
  ["10000000-0000-4000-8000-000000000002", "Lowokwaru", "Lowokwaru", "35.73.05.1011", -7.9570, 112.6324, "Hujan Ringan", 2],
  ["10000000-0000-4000-8000-000000000003", "Blimbing", "Blimbing", "35.73.01.1005", -7.9446, 112.6460, "Hujan Ringan", 2],
  ["10000000-0000-4000-8000-000000000004", "Sawojajar", "Kedungkandang", "35.73.03.1008", -7.9741, 112.6571, "Hujan Sedang", 3],
  ["10000000-0000-4000-8000-000000000005", "Kedungkandang", "Kedungkandang", "35.73.03.1006", -7.9969, 112.6569, "Berawan", 1],
  ["10000000-0000-4000-8000-000000000006", "Jodipan", "Blimbing", "35.73.01.1011", -7.9882, 112.6407, "Hujan Lebat", 4],
] as const;

const reportSeeds = [
  ["20000000-0000-4000-8000-000000000001", 0, "Relawan Dinoyo", -7.9444, 112.6085, "/seed/reports/drainase-tersumbat.jpg", "Selokan di tepi Jalan Soekarno-Hatta tertutup sampah plastik dan sedimen; aliran air tersisa sangat kecil.", "drainase_tersumbat", "parah", 0.94, "Tumpukan sampah dan sedimen menutup sebagian besar penampang saluran.", "Angkut sampah permukaan dan keruk sedimen sebelum hujan berikutnya.", "aktif", 18],
  ["20000000-0000-4000-8000-000000000002", 3, "Warga Sawojajar", -7.9743, 112.6574, "/seed/reports/drainase-tersumbat.jpg", "Lubang inlet drainase dekat permukiman Sawojajar terhalang karung dan ranting setelah pembersihan taman.", "drainase_tersumbat", "sedang", 0.91, "Material padat menghalangi sebagian inlet dan berpotensi memperlambat air masuk.", "Pindahkan karung dan ranting dari inlet serta pantau saat hujan sedang.", "aktif", 32],
  ["20000000-0000-4000-8000-000000000003", 3, "Kader RW Sawojajar", -7.9739, 112.6568, "/seed/reports/drainase-tersumbat.jpg", "Endapan pasir menutup sepertiga bagian bawah saluran di gang permukiman Sawojajar.", "drainase_tersumbat", "ringan", 0.89, "Sedimentasi ringan terlihat tetapi air masih dapat mengalir.", "Jadwalkan pengerukan ringan dan catat titik ini untuk patroli berikutnya.", "aktif", 51],
  ["20000000-0000-4000-8000-000000000004", 2, "Relawan Blimbing", -7.9448, 112.6462, "/seed/reports/genangan-kota-malang.jpg", "Genangan dangkal mulai terbentuk di sisi jalan permukiman Blimbing karena air tidak segera masuk ke inlet.", "genangan", "ringan", 0.92, "Genangan aktif terlihat di badan jalan dekat inlet saluran.", "Bersihkan gril inlet dan pasang penanda agar pengendara menghindari genangan.", "aktif", 12],
  ["20000000-0000-4000-8000-000000000005", 1, "Warga Lowokwaru", -7.9572, 112.6326, "/seed/reports/drainase-tersumbat.jpg", "Sampah daun menutup sebagian gril saluran di Lowokwaru, namun aliran di bawah gril masih terlihat.", "drainase_tersumbat", "ringan", 0.87, "Sumbatan permukaan ringan berasal dari daun dan sampah organik.", "Sikat gril saluran dan kumpulkan daun agar tidak kembali menyumbat.", "aktif", 44],
  ["20000000-0000-4000-8000-000000000006", 4, "Petugas Kedungkandang", -7.9971, 112.6572, "/seed/reports/drainase-tersumbat.jpg", "Saluran Kedungkandang tertahan sedimen tebal dan material padat pada pertemuan dua aliran.", "drainase_tersumbat", "parah", 0.95, "Penampang saluran sangat sempit akibat sedimen dan material padat.", "Prioritaskan pengerukan dan siapkan alat angkut sebelum puncak hujan.", "aktif", 27],
  ["20000000-0000-4000-8000-000000000007", 5, "Relawan Jodipan", -7.9884, 112.6409, "/seed/reports/genangan-kota-malang.jpg", "Genangan kecil sebelumnya telah surut setelah gril saluran Jodipan dibersihkan oleh relawan setempat.", "genangan", "ringan", 0.88, "Foto menunjukkan genangan dangkal pada saluran tepi jalan.", "Tetap pantau inlet dan dokumentasikan kondisi setelah pembersihan.", "selesai", 180],
] as const;

/** Fictional, realistic demo incidents; never presented as current BMKG observations. */
export function createDemoState(now = new Date(), mediaSecret = "local-demo-media-secret"): LocalState {
  const iso = now.toISOString();
  const zones: ZoneSnapshot[] = zoneSeeds.map((seed) => ({
    id: seed[0], name: seed[1], district: seed[2], city: "Kota Malang", adm4_code: seed[3],
    lat: seed[4], lng: seed[5], radius_meters: 1000,
    observed_weather_condition: seed[6], observed_rain_score: seed[7],
    effective_weather_condition: seed[6], effective_rain_score: seed[7],
    report_weight: 0, risk_score: seed[7], status: "aman", weather_source: "seed_demo",
    weather_observed_at: iso, weather_expires_at: new Date(now.getTime() + 15 * 60_000).toISOString(),
    is_simulated: false, simulation_started_at: null, updated_at: iso,
  }));
  const reports: Report[] = reportSeeds.map((seed) => {
    const created = new Date(now.getTime() - seed[13] * 60_000).toISOString();
    return {
      id: seed[0], zone_id: zones[seed[1]].id, reporter_name: seed[2], lat: seed[3], lng: seed[4],
      image_url: seed[5], description: seed[6], verification_status: "verified", ai_verified: true,
      issue_type: seed[7], severity: seed[8], ai_confidence: seed[9], ai_summary: seed[10],
      recommended_action: seed[11], rejection_reason: null, ai_model: "seed-demo",
      verification_mode: "local-fallback", status: seed[12], is_demo: true,
      resolved_at: seed[12] === "selesai" ? new Date(now.getTime() - 120 * 60_000).toISOString() : null,
      created_at: created, updated_at: created,
    };
  });
  const alerts: Alert[] = [];
  let statusTransitions = 0;
  for (const zone of zones) {
    const risk = calculateZoneRisk(zone, reports);
    zone.report_weight = risk.report_weight;
    zone.risk_score = risk.risk_score;
    zone.status = risk.status;
    if (risk.status === "siaga") {
      statusTransitions += 1;
      alerts.push({
        id: `30000000-0000-4000-8000-${String(statusTransitions).padStart(12, "0")}`,
        zone_id: zone.id, title: `SIAGA BANJIR (DEMO) - ${zone.name}`,
        message: `Kejadian fiktif untuk demonstrasi. Skor risiko ${risk.risk_score}: hujan ${risk.rain_score} + bobot drainase ${risk.report_weight}. Warga dalam radius 1 km diminta waspada.`,
        severity: "siaga", risk_score: risk.risk_score, triggered_by: "otomatis",
        created_at: new Date(now.getTime() - 5 * 60_000).toISOString(), zone_name: zone.name,
      });
    }
  }
  const zoneHistory: ZoneRiskHistoryPoint[] = [];
  for (const zone of zones) {
    // Seed 8 lightweight demo history points spanning the past 24 hours so trend charts render immediately in local mode.
    const baseHours = [21, 18, 15, 12, 9, 6, 3, 0];
    baseHours.forEach((hoursAgo, idx) => {
      const wave = idx === baseHours.length - 1 ? 0 : Math.round(Math.sin(idx * 0.9 + zone.risk_score) * 1);
      const rain = Math.max(1, Math.min(5, zone.effective_rain_score + (idx < 3 ? -1 : wave)));
      const weight = idx === baseHours.length - 1 ? zone.report_weight : Math.max(0, zone.report_weight - (idx < 2 ? 1 : 0));
      const score = rain + weight;
      const status = score >= 6 ? "siaga" : score >= 4 ? "waspada" : "aman";
      zoneHistory.push({
        id: `40000000-0000-4000-8000-${zone.id.slice(-4)}${String(idx).padStart(8, "0")}`,
        zone_id: zone.id,
        rain_score: rain,
        report_weight: weight,
        risk_score: score,
        status,
        source: "seed_demo",
        recorded_at: new Date(now.getTime() - hoursAgo * 60 * 60_000).toISOString(),
      });
    });
  }
  return { version: 1, mediaSecret, statusTransitions, zones, reports, alerts, zoneHistory, deliveries: [] };
}
