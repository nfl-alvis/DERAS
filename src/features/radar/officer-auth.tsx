"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { KeyRound, LoaderCircle, LogOut, ShieldCheck, X } from "lucide-react";
import type { OfficerSession, OfficerSessionResponse } from "@/types/deras";
import { readApiError } from "./formatters";
import styles from "./radar.module.css";

export function useOfficerSession() {
  const [session, setSession] = useState<OfficerSession | null>(null);
  const [authMode, setAuthMode] = useState<"supabase" | "key" | "demo-open">("demo-open");
  const [keyRequired, setKeyRequired] = useState(false);
  const [hasLocalAccounts, setHasLocalAccounts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as OfficerSessionResponse;
      setSession(body.session);
      setAuthMode(body.authMode);
      setKeyRequired(body.keyRequired);
      setHasLocalAccounts(Boolean(body.hasLocalAccounts));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    const res = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (!res?.ok) return;
    setSession(null);
    void refresh();
  }, [refresh]);

  const openModal = useCallback(() => setModalOpen(true), []);
  const closeModal = useCallback(() => setModalOpen(false), []);

  return {
    session,
    authenticated: Boolean(session),
    authMode,
    keyRequired,
    hasLocalAccounts,
    loading,
    modalOpen,
    openModal,
    closeModal,
    refresh,
    logout,
  };
}

interface OfficerAuthButtonProps {
  session: OfficerSession | null;
  loading: boolean;
  onOpen: () => void;
  onLogout: () => void;
}

export function OfficerAuthButton({ session, loading, onOpen, onLogout }: OfficerAuthButtonProps) {
  if (loading) return null;
  if (session) {
    return (
      <div className={styles.officerBadge}>
        <span><ShieldCheck size={15} aria-hidden="true" />{session.name}</span>
        <button type="button" onClick={() => void onLogout()} aria-label="Keluar dari sesi petugas" title="Keluar">
          <LogOut size={15} aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <button type="button" className={styles.officerLoginBtn} onClick={onOpen}>
      <KeyRound size={15} aria-hidden="true" />
      <span>Masuk Petugas</span>
    </button>
  );
}

interface OfficerLoginModalProps {
  authMode: "supabase" | "key" | "demo-open";
  keyRequired: boolean;
  hasLocalAccounts?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function OfficerLoginModal({ authMode, keyRequired, hasLocalAccounts = false, onClose, onSuccess }: OfficerLoginModalProps) {
  const [tab, setTab] = useState<"key" | "supabase" | "local-account">(
    authMode === "supabase" ? "supabase" : hasLocalAccounts ? "local-account" : "key",
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const busyRef = useRef(false);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const firstInput = dialogRef.current?.querySelector<HTMLElement>("input:not([disabled])");
    (firstInput ?? closeRef.current)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        if (!busyRef.current) onCloseRef.current();
      }
      if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus?.focus();
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload =
        tab === "supabase"
          ? { mode: "supabase", email: email.trim(), password }
          : tab === "local-account"
            ? { mode: "local-account", email: email.trim(), password }
            : { mode: keyRequired ? "key" : "demo", name: name.trim() || undefined, password: password || undefined };
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await readApiError(response));
      onSuccess();
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal masuk sebagai petugas.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.modalBackdrop} style={{ zIndex: 3100 }} onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div ref={dialogRef} className={styles.authDialog} role="dialog" aria-modal="true" aria-labelledby="officer-login-title">
        <header className={styles.dialogHeader}>
          <div>
            <p className={styles.eyebrow}>Akses Operasional</p>
            <h2 id="officer-login-title">Masuk Petugas DERAS</h2>
          </div>
          <button ref={closeRef} type="button" className={styles.dialogClose} onClick={onClose} aria-label="Tutup dialog masuk petugas">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <form className={styles.authForm} onSubmit={handleSubmit}>
          <div className={styles.authTabs} role="tablist" aria-label="Metode masuk petugas">
            {authMode === "supabase" ? (
              <button type="button" role="tab" aria-selected={tab === "supabase"} className={tab === "supabase" ? styles.authTabActive : styles.authTab} onClick={() => { setError(null); setTab("supabase"); }}>
                Akun Supabase
              </button>
            ) : (
              <button type="button" role="tab" aria-selected={tab === "local-account"} className={tab === "local-account" ? styles.authTabActive : styles.authTab} onClick={() => { setError(null); setTab("local-account"); }}>
                Akun Petugas
              </button>
            )}
            {(keyRequired || authMode !== "supabase") && (
              <button type="button" role="tab" aria-selected={tab === "key"} className={tab === "key" ? styles.authTabActive : styles.authTab} onClick={() => { setError(null); setTab("key"); }}>
                {keyRequired ? "Kunci Petugas" : "Mode Demo"}
              </button>
            )}
          </div>

          {tab === "supabase" || tab === "local-account" ? (
            <>
              <label>
                <span>Email petugas</span>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="petugas@kelurahan.go.id" autoComplete="email" />
              </label>
              <label>
                <span>Kata sandi</span>
                <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </label>
              {tab === "local-account" && !hasLocalAccounts && (
                <p className={styles.authHint}>Belum ada akun petugas. Buat akun terlebih dahulu lewat konsol admin DERAS.</p>
              )}
            </>
          ) : (
            <>
              <label>
                <span>Nama tampilan petugas</span>
                <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Contoh: Raka (RW 04)" maxLength={60} />
              </label>
              {keyRequired ? (
                <label>
                  <span>Kunci petugas (OFFICER_API_KEY)</span>
                  <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
                </label>
              ) : (
                <p className={styles.authHint}>
                  Mode demo lokal aktif: kunci petugas belum diwajibkan. Nama ini dicatat di riwayat perubahan status laporan.
                </p>
              )}
            </>
          )}

          {error && <p className={styles.statusFeedbackError} role="alert">{error}</p>}
          <div className={styles.authActions}>
            <button type="submit" className={styles.simulateButton} disabled={busy}>
              {busy && <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />}
              Masuk
            </button>
            <button type="button" className={styles.resetButton} onClick={onClose} disabled={busy}>
              Batal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
