"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  LogOut,
  PencilLine,
  RefreshCw,
  ScrollText,
  Settings2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import type {
  AdminAuditEntry,
  AdminDashboardSummary,
  OfficerAccount,
  OfficerRole,
  OfficerSession,
  OfficerSessionResponse,
  OperationalSettings,
} from "@/types/deras";
import { formatDateTime, readApiError } from "@/features/radar/formatters";
import styles from "./admin.module.css";

function resolveConfiguredMainSiteUrl(path: string): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return `${configured}${path}`;
  }
  return path;
}

type AdminTab = "ringkasan" | "petugas" | "pengaturan" | "audit";

export function AdminPortal({ initialRadarUrl = "/dashboard" }: { initialRadarUrl?: string }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [session, setSession] = useState<OfficerSession | null>(null);
  const [authMode, setAuthMode] = useState<"supabase" | "key" | "demo-open">("demo-open");
  const [keyRequired, setKeyRequired] = useState(false);

  const [tab, setTab] = useState<AdminTab>("ringkasan");
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [officers, setOfficers] = useState<OfficerAccount[]>([]);
  const [auditLog, setAuditLog] = useState<AdminAuditEntry[]>([]);
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const dataReqRef = useRef<AbortController | null>(null);
  const radarUrl = initialRadarUrl || resolveConfiguredMainSiteUrl("/dashboard");

  const handleUnauthorized = useCallback(() => {
    setSession(null);
    setSummary(null);
    setOfficers([]);
    setAuditLog([]);
    setAuthError("Sesi admin telah berakhir. Silakan masuk kembali.");
  }, []);

  const loadSession = useCallback(async () => {
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/auth/session", { cache: "no-store" });
      if (!res.ok) {
        setAuthError("Gagal memeriksa sesi admin. Coba muat ulang halaman.");
        return;
      }
      const body = (await res.json()) as OfficerSessionResponse;
      setSession(body.session);
      setAuthMode(body.authMode);
      setKeyRequired(body.keyRequired);
    } catch {
      setAuthError("Tidak dapat terhubung ke server autentikasi admin.");
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    dataReqRef.current?.abort();
    const controller = new AbortController();
    dataReqRef.current = controller;
    setDataLoading(true);
    setDataError(null);
    try {
      const [overviewRes, officersRes, auditRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store", signal: controller.signal }),
        fetch("/api/admin/officers", { cache: "no-store", signal: controller.signal }),
        fetch("/api/admin/audit?limit=80", { cache: "no-store", signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      if (overviewRes.status === 401 || officersRes.status === 401 || auditRes.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!overviewRes.ok) throw new Error(await readApiError(overviewRes));
      if (!officersRes.ok) throw new Error(await readApiError(officersRes));
      if (!auditRes.ok) throw new Error(await readApiError(auditRes));
      const [overviewBody, officersBody, auditBody] = await Promise.all([
        overviewRes.json() as Promise<AdminDashboardSummary>,
        officersRes.json() as Promise<OfficerAccount[]>,
        auditRes.json() as Promise<AdminAuditEntry[]>,
      ]);
      if (controller.signal.aborted) return;
      setSummary(overviewBody);
      setOfficers(officersBody);
      setAuditLog(auditBody);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setDataError(reason instanceof Error ? reason.message : "Gagal memuat data konsol admin.");
    } finally {
      if (!controller.signal.aborted) setDataLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadSession(), 0);
    return () => {
      window.clearTimeout(timer);
      dataReqRef.current?.abort();
    };
  }, [loadSession]);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => void loadAdminData(), 0);
    return () => window.clearTimeout(timer);
  }, [session, loadAdminData]);

  const handleLogout = async () => {
    dataReqRef.current?.abort();
    const res = await fetch("/api/admin/auth/logout", { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      setDataError("Gagal mengakhiri sesi di server. Silakan coba lagi.");
      return;
    }
    setSession(null);
    setSummary(null);
    setOfficers([]);
    setAuditLog([]);
    void loadSession();
  };

  if (authLoading) {
    return (
      <div className={styles.shell}>
        <main className={styles.loginWrap}>
          <p className={styles.eyebrow}>Memeriksa sesi admin...</p>
        </main>
      </div>
    );
  }

  if (!session) {
    return (
      <div className={styles.shell}>
        <AdminLoginView
          authMode={authMode}
          keyRequired={keyRequired}
          sessionError={authError}
          onSuccess={() => void loadSession()}
        />
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <div className={styles.brandMark}><ShieldCheck size={18} aria-hidden="true" /></div>
          <div>
            <strong>DERAS Admin</strong>
            <span>Subdomain Konsol Operasional</span>
          </div>
        </div>
        <div className={styles.headerRight}>
          <a className={styles.secondaryBtn} href={radarUrl}>
            Radar <ExternalLink size={13} aria-hidden="true" />
          </a>
          <button type="button" className={styles.secondaryBtn} onClick={() => { setSettingsVersion((v) => v + 1); void loadAdminData(); }} disabled={dataLoading}>
            <RefreshCw size={13} className={dataLoading ? "animate-spin" : ""} aria-hidden="true" />
            Muat ulang
          </button>
          <span className={styles.sessionChip}>
            <ShieldCheck size={13} aria-hidden="true" />
            {session.name}
          </span>
          <button type="button" className={styles.secondaryBtn} onClick={() => void handleLogout()}>
            <LogOut size={13} aria-hidden="true" />
            Keluar
          </button>
        </div>
      </header>

      <main className={styles.main}>
        <h1 className="sr-only">Konsol Operasional Admin DERAS</h1>
        <nav className={styles.navStrip} role="tablist" aria-label="Navigasi panel admin">
          <button type="button" role="tab" aria-selected={tab === "ringkasan"} className={tab === "ringkasan" ? styles.navBtnActive : styles.navBtn} onClick={() => setTab("ringkasan")}>
            <Activity size={15} aria-hidden="true" /> Ringkasan
          </button>
          <button type="button" role="tab" aria-selected={tab === "petugas"} className={tab === "petugas" ? styles.navBtnActive : styles.navBtn} onClick={() => setTab("petugas")}>
            <Users size={15} aria-hidden="true" /> Akun Petugas ({officers.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === "pengaturan"} className={tab === "pengaturan" ? styles.navBtnActive : styles.navBtn} onClick={() => setTab("pengaturan")}>
            <Settings2 size={15} aria-hidden="true" /> Pengaturan
          </button>
          <button type="button" role="tab" aria-selected={tab === "audit"} className={tab === "audit" ? styles.navBtnActive : styles.navBtn} onClick={() => setTab("audit")}>
            <ScrollText size={15} aria-hidden="true" /> Log Audit ({auditLog.length})
          </button>
        </nav>

        {dataError && <p className={styles.msgErr} role="alert">{dataError}</p>}
        {dataLoading && !summary && <p className={styles.eyebrow} role="status">Memuat data konsol admin...</p>}

        {tab === "ringkasan" && summary && (
          <div role="tabpanel" aria-label="Ringkasan"><OverviewTab summary={summary} radarUrl={radarUrl} /></div>
        )}
        {tab === "petugas" && (
          <div role="tabpanel" aria-label="Akun Petugas">
            <OfficersTab
              officers={officers}
              currentSessionId={session.sub}
              onUnauthorized={handleUnauthorized}
              onChanged={() => void loadAdminData()}
            />
          </div>
        )}
        {tab === "pengaturan" && summary && (
          <div role="tabpanel" aria-label="Pengaturan">
            <SettingsTab
              key={settingsVersion}
              initial={summary.settings}
              onUnauthorized={handleUnauthorized}
              onSaved={() => void loadAdminData()}
            />
          </div>
        )}
        {tab === "audit" && (
          <div role="tabpanel" aria-label="Log Audit"><AuditTab entries={auditLog} /></div>
        )}
      </main>
    </div>
  );
}

function AdminLoginView({
  authMode,
  keyRequired,
  sessionError,
  onSuccess,
}: {
  authMode: "supabase" | "key" | "demo-open";
  keyRequired: boolean;
  sessionError?: string | null;
  onSuccess: () => void;
}) {
  const [tab, setTab] = useState<"key" | "supabase" | "local-account">(
    authMode === "supabase" ? "supabase" : keyRequired ? "key" : "local-account",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload =
        tab === "supabase"
          ? { mode: "supabase", email: email.trim(), password }
          : tab === "local-account" && email.trim()
            ? { mode: "local-account", email: email.trim(), password }
            : tab === "local-account"
              ? { mode: "demo", name: name.trim() || undefined }
              : { mode: keyRequired ? "key" : "demo", name: name.trim() || undefined, password: password || undefined };
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await readApiError(res));
      onSuccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal masuk ke konsol admin.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.loginWrap}>
      <div className={styles.loginCard}>
        <div className={styles.loginHeader}>
          <p className={styles.eyebrow}>DERAS Admin Subdomain</p>
          <h1>Masuk Konsol Admin</h1>
          <p>Kelola akun petugas, pengaturan risiko, dan jejak audit operasional.</p>
        </div>
        <form className={styles.form} onSubmit={handleSubmit}>
          {(authMode === "supabase" ? keyRequired : !keyRequired) && (
            <div className={styles.tabs} role="tablist" aria-label="Metode masuk admin">
              {authMode === "supabase" ? (
                <button type="button" role="tab" aria-selected={tab === "supabase"} className={tab === "supabase" ? styles.tabBtnActive : styles.tabBtn} onClick={() => { setError(null); setTab("supabase"); }}>
                  Supabase Auth
                </button>
              ) : (
                <button type="button" role="tab" aria-selected={tab === "local-account"} className={tab === "local-account" ? styles.tabBtnActive : styles.tabBtn} onClick={() => { setError(null); setTab("local-account"); }}>
                  Akun / Demo
                </button>
              )}
              <button type="button" role="tab" aria-selected={tab === "key"} className={tab === "key" ? styles.tabBtnActive : styles.tabBtn} onClick={() => { setError(null); setTab("key"); }}>
                Kunci Admin
              </button>
            </div>
          )}

          {tab === "supabase" ? (
            <>
              <label className={styles.field}>
                <span>Email admin</span>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@instansi.go.id" autoComplete="email" />
              </label>
              <label className={styles.field}>
                <span>Kata sandi</span>
                <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </label>
            </>
          ) : tab === "local-account" ? (
            <>
              <label className={styles.field}>
                <span>Email admin (opsional di mode demo)</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Kosongkan untuk masuk demo lokal" autoComplete="email" />
              </label>
              {email.trim() ? (
                <label className={styles.field}>
                  <span>Kata sandi</span>
                  <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
                </label>
              ) : (
                <label className={styles.field}>
                  <span>Nama tampilan admin demo</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Koordinator Kota" maxLength={60} />
                </label>
              )}
              <p className={styles.hint}>
                Jika ADMIN_API_KEY belum diset di development lokal, kamu dapat masuk langsung dalam mode demo untuk membuat dan menguji akun petugas.
              </p>
            </>
          ) : (
            <>
              <label className={styles.field}>
                <span>Nama tampilan admin</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Admin Utama" maxLength={60} />
              </label>
              <label className={styles.field}>
                <span>{keyRequired ? "Kunci admin (ADMIN_API_KEY)" : "Kunci admin (opsional di mode demo)"}</span>
                <input required={keyRequired} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
              </label>
            </>
          )}

          {(error || sessionError) && <p className={styles.msgErr} role="alert">{error || sessionError}</p>}
          <button type="submit" className={styles.primaryBtn} disabled={busy}>
            {busy ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <KeyRound size={15} aria-hidden="true" />}
            Masuk Admin
          </button>
        </form>
      </div>
    </main>
  );
}

function OverviewTab({ summary, radarUrl }: { summary: AdminDashboardSummary; radarUrl: string }) {
  const integrationLabels: Array<[string, boolean]> = [
    ["Supabase (DB/Auth/Storage)", summary.integrations.supabase],
    ["Gemini Vision AI", summary.integrations.gemini],
    ["Prakiraan Cuaca BMKG", summary.integrations.bmkg],
    ["Telegram Bot", summary.integrations.telegram],
    ["Upstash Redis (Rate Limit)", summary.integrations.upstashRedis],
    ["CRON_SECRET (BMKG Cron)", summary.integrations.cronSecret],
    ["OFFICER_API_KEY", summary.integrations.officerKey],
    ["ADMIN_API_KEY", summary.integrations.adminKey],
    ["DEMO_SIMULATION_KEY", summary.integrations.demoKey],
  ];

  return (
    <>
      <section className={styles.statsGrid} aria-label="Statistik operasional">
        <div className={styles.statCard}><span>Akun petugas aktif</span><strong>{summary.counts.activeOfficers}</strong></div>
        <div className={styles.statCard}><span>Total akun admin</span><strong>{summary.counts.admins}</strong></div>
        <div className={styles.statCard}><span>Zona pemantauan</span><strong>{summary.counts.zones}</strong></div>
        <div className={styles.statCard}><span>Laporan terverifikasi</span><strong>{summary.counts.verifiedReports}</strong></div>
        <div className={styles.statCard}><span>Antrean perlu tinjauan</span><strong>{summary.counts.reviewQueue}</strong></div>
        <div className={styles.statCard}><span>Riwayat alert</span><strong>{summary.counts.alerts}</strong></div>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <div>
            <h2>Status Integrasi &amp; Mode Server</h2>
            <p>Mode penyimpanan: <strong>{summary.mode}</strong> · Autentikasi: <strong>{summary.authMode}</strong> (hanya menampilkan status ada/tidaknya konfigurasi, bukan isi kunci rahasia).</p>
          </div>
          <a href={radarUrl} className={styles.secondaryBtn}>Buka Radar &amp; Triage</a>
        </div>
        <div className={styles.flagsGrid}>
          {integrationLabels.map(([label, enabled]) => (
            <div key={label} className={styles.flagRow}>
              <span>{label}</span>
              <span className={enabled ? styles.flagOn : styles.flagOff}>{enabled ? "Aktif" : "Belum diset"}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function OfficersTab({
  officers,
  currentSessionId,
  onUnauthorized,
  onChanged,
}: {
  officers: OfficerAccount[];
  currentSessionId: string;
  onUnauthorized: () => void;
  onChanged: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OfficerRole>("petugas");
  const [password, setPassword] = useState("");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setEmail("");
    setRole("petugas");
    setPassword("");
    setActive(true);
  };

  const startEdit = (officer: OfficerAccount) => {
    setEditingId(officer.id);
    setName(officer.name);
    setEmail(officer.email);
    setRole(officer.role);
    setActive(officer.active);
    setPassword("");
    setFeedback(null);
    window.setTimeout(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      nameInputRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
      nameInputRef.current?.focus({ preventScroll: true });
    }, 0);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const endpoint = editingId ? `/api/admin/officers/${editingId}` : "/api/admin/officers";
      const payload = editingId
        ? { name: name.trim(), email: email.trim(), role, active, ...(password ? { password } : {}) }
        : { name: name.trim(), email: email.trim(), role, active, password };
      const res = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res));
      const body = (await res.json()) as { message: string };
      setFeedback({ kind: "ok", text: body.message });
      resetForm();
      onChanged();
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal menyimpan akun." });
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (officer: OfficerAccount) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/officers/${officer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ active: !officer.active }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res));
      setFeedback({ kind: "ok", text: `${officer.name} ${officer.active ? "dinonaktifkan" : "diaktifkan"}.` });
      onChanged();
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal mengubah status akun." });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/officers/${id}`, { method: "DELETE" });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res));
      setConfirmDeleteId(null);
      if (editingId === id) resetForm();
      setFeedback({ kind: "ok", text: "Akun petugas dihapus." });
      onChanged();
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal menghapus akun." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <div>
            <h2>{editingId ? "Edit Akun Petugas" : "Tambah Akun Petugas Baru"}</h2>
            <p>Kata sandi di-hash dengan scrypt + salt acak (mode lokal) atau disimpan langsung di Supabase Auth.</p>
          </div>
        </div>
        <form className={styles.form} style={{ padding: 0 }} onSubmit={handleSubmit}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span>Nama lengkap</span>
              <input ref={nameInputRef} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Raka Pratama" maxLength={60} />
            </label>
            <label className={styles.field}>
              <span>Email</span>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="raka@kelurahan.go.id" maxLength={120} />
            </label>
            <label className={styles.field}>
              <span>Peran</span>
              <select value={role} onChange={(e) => setRole(e.target.value as OfficerRole)}>
                <option value="petugas">Petugas (Radar &amp; Tindak Lanjut)</option>
                <option value="admin">Admin (Konsol Subdomain)</option>
              </select>
            </label>
            <label className={styles.field}>
              <span>{editingId ? "Reset kata sandi (opsional)" : "Kata sandi awal (min. 8 karakter)"}</span>
              <input
                required={!editingId}
                minLength={8}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editingId ? "Kosongkan bila tidak diganti" : "Minimal 8 karakter"}
                autoComplete="new-password"
              />
            </label>
          </div>
          <label className={styles.checkboxRow}>
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Akun aktif (diizinkan masuk)
          </label>
          <div className={styles.rowActions}>
            <button type="submit" className={styles.primaryBtn} disabled={busy}>
              {busy ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <UserPlus size={14} aria-hidden="true" />}
              {editingId ? "Simpan perubahan" : "Buat akun"}
            </button>
            {editingId && (
              <button type="button" className={styles.secondaryBtn} onClick={resetForm} disabled={busy}>Batal edit</button>
            )}
            {feedback && <p className={feedback.kind === "ok" ? styles.msgOk : styles.msgErr} role={feedback.kind === "ok" ? "status" : "alert"}>{feedback.text}</p>}
          </div>
        </form>
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHead}>
          <div>
            <h2>Daftar Akun Terdaftar ({officers.length})</h2>
            <p>Petugas yang dibuat di sini bisa langsung masuk lewat tombol Masuk Petugas di Radar.</p>
          </div>
        </div>
        {officers.length === 0 ? (
          <div className={styles.emptyState}>Belum ada akun petugas terdaftar. Tambahkan akun pertama lewat form di atas.</div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Email</th>
                  <th>Peran</th>
                  <th>Status</th>
                  <th>Login terakhir</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((officer) => (
                  <tr key={officer.id}>
                    <td><strong>{officer.name}</strong></td>
                    <td>{officer.email}</td>
                    <td><span className={styles.badgeRole}>{officer.role}</span></td>
                    <td><span className={officer.active ? styles.badgeActive : styles.badgeInactive}>{officer.active ? "Aktif" : "Nonaktif"}</span></td>
                    <td>{officer.last_login_at ? formatDateTime(officer.last_login_at) : "Belum pernah"}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button type="button" className={styles.secondaryBtn} onClick={() => startEdit(officer)} disabled={busy} aria-label={`Edit akun ${officer.name}`}>
                          <PencilLine size={13} aria-hidden="true" /> Edit
                        </button>
                        <button type="button" className={styles.secondaryBtn} onClick={() => void toggleActive(officer)} disabled={busy || officer.id === currentSessionId} aria-label={`${officer.active ? "Nonaktifkan" : "Aktifkan"} akun ${officer.name}`}>
                          {officer.active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        {confirmDeleteId === officer.id ? (
                          <>
                            <button type="button" className={styles.dangerBtn} onClick={() => void handleDelete(officer.id)} disabled={busy} aria-label={`Konfirmasi hapus akun ${officer.name}`}>Ya, hapus</button>
                            <button type="button" className={styles.secondaryBtn} onClick={() => setConfirmDeleteId(null)} disabled={busy} aria-label={`Batal hapus akun ${officer.name}`}>Batal</button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={styles.dangerBtn}
                            onClick={() => setConfirmDeleteId(officer.id)}
                            disabled={busy || officer.id === currentSessionId}
                            aria-label={`Hapus akun ${officer.name}`}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function SettingsTab({
  initial,
  onUnauthorized,
  onSaved,
}: {
  initial: OperationalSettings;
  onUnauthorized: () => void;
  onSaved: () => void;
}) {
  const [defaultRadius, setDefaultRadius] = useState(String(initial.default_zone_radius_meters));
  const [waspada, setWaspada] = useState(String(initial.waspada_threshold));
  const [siaga, setSiaga] = useState(String(initial.siaga_threshold));
  const [cacheMinutes, setCacheMinutes] = useState(String(initial.weather_cache_minutes));
  const [rateMax, setRateMax] = useState(String(initial.report_rate_limit_max));
  const [redact, setRedact] = useState(initial.public_redact_reporter);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (Number(siaga) <= Number(waspada)) {
      setFeedback({ kind: "error", text: "Ambang SIAGA harus lebih tinggi dari ambang WASPADA." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          default_zone_radius_meters: Number(defaultRadius),
          waspada_threshold: Number(waspada),
          siaga_threshold: Number(siaga),
          weather_cache_minutes: Number(cacheMinutes),
          report_rate_limit_max: Number(rateMax),
          public_redact_reporter: redact,
        }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res));
      setFeedback({ kind: "ok", text: "Pengaturan operasional disimpan." });
      onSaved();
    } catch (reason) {
      setFeedback({ kind: "error", text: reason instanceof Error ? reason.message : "Gagal menyimpan pengaturan." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>Pengaturan Operasional</h2>
          <p>Default radius zona baru, ambang risiko, caching cuaca, rate limit, dan privasi publik.</p>
        </div>
      </div>
      <form className={styles.form} style={{ padding: 0 }} onSubmit={handleSubmit}>
        <div className={styles.formGrid}>
          <label className={styles.field}>
            <span>Default radius zona (meter)</span>
            <input type="number" min={100} max={5000} required value={defaultRadius} onChange={(e) => setDefaultRadius(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Ambang WASPADA</span>
            <input type="number" min={2} max={10} required value={waspada} onChange={(e) => setWaspada(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Ambang SIAGA</span>
            <input type="number" min={3} max={20} required value={siaga} onChange={(e) => setSiaga(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Cache cuaca BMKG (menit)</span>
            <input type="number" min={1} max={180} required value={cacheMinutes} onChange={(e) => setCacheMinutes(e.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Batas kirim laporan / 10 mnt</span>
            <input type="number" min={1} max={300} required value={rateMax} onChange={(e) => setRateMax(e.target.value)} />
          </label>
        </div>
        <label className={styles.checkboxRow}>
          <input type="checkbox" checked={redact} onChange={(e) => setRedact(e.target.checked)} />
          Samarkan nama pribadi pelapor untuk pengunjung publik
        </label>
        <div className={styles.rowActions}>
          <button type="submit" className={styles.primaryBtn} disabled={busy}>
            {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
            Simpan pengaturan
          </button>
          {feedback && <p className={feedback.kind === "ok" ? styles.msgOk : styles.msgErr} role={feedback.kind === "ok" ? "status" : "alert"}>{feedback.text}</p>}
        </div>
      </form>
    </section>
  );
}

function AuditTab({ entries }: { entries: AdminAuditEntry[] }) {
  const [visibleCount, setVisibleCount] = useState(25);
  const visibleEntries = entries.slice(0, visibleCount);
  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>Log Audit Admin</h2>
          <p>Mencatat aktivitas login admin, pengelolaan akun petugas, pengelolaan zona, dan perubahan pengaturan sistem.</p>
        </div>
      </div>
      {entries.length === 0 ? (
        <div className={styles.emptyState}>Belum ada aktivitas admin tercatat.</div>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Aktor</th>
                  <th>Aksi</th>
                  <th>Ringkasan</th>
                </tr>
              </thead>
              <tbody>
                {visibleEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{formatDateTime(entry.created_at)}</td>
                    <td><strong>{entry.actor_name}</strong></td>
                    <td><span className={styles.badgeRole}>{entry.action}</span></td>
                    <td>{entry.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {entries.length > visibleCount && (
            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setVisibleCount((c) => c + 25)}
              >
                Tampilkan lebih banyak ({entries.length - visibleCount} tersisa)
              </button>
            </div>
          )}
          {entries.length >= 80 && (
            <p className={styles.hint} style={{ marginTop: 8 }}>Menampilkan maksimal 80 entri log audit terbaru.</p>
          )}
        </>
      )}
    </section>
  );
}
