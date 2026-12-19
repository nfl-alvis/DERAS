import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-24 text-white">
      <section className="w-full max-w-4xl">
        <p className="mb-4 text-sm font-bold uppercase tracking-[0.25em] text-cyan-400">Deteksi Risiko Air & Saluran</p>
        <h1 className="max-w-3xl text-5xl font-extrabold tracking-tight sm:text-7xl">DERAS</h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">Radar Drainase & Peringatan Dini Banjir Hiper-Lokal Berbasis AI.</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <Link className="rounded-2xl border border-slate-700 bg-slate-900 p-6 transition hover:border-cyan-500" href="/dashboard">
            <span className="text-sm text-cyan-400">Web Command Center</span>
            <strong className="mt-2 block text-2xl">DERAS Radar →</strong>
            <span className="mt-3 block text-sm leading-6 text-slate-400">Pantau risiko kelurahan, laporan terverifikasi, dan simulasi cuaca ekstrem.</span>
          </Link>
          <Link className="rounded-2xl border border-cyan-500 bg-cyan-500/10 p-6 transition hover:bg-cyan-500/20" href="/app">
            <span className="text-sm text-cyan-300">Mobile PWA / APK</span>
            <strong className="mt-2 block text-2xl">DERAS Lapor →</strong>
            <span className="mt-3 block text-sm leading-6 text-slate-300">Foto saluran atau genangan, lampirkan GPS, dan kirim dalam satu alur cepat.</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
