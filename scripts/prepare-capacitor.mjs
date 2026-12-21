import { mkdir, writeFile } from "node:fs/promises";

const target = process.env.CAPACITOR_SERVER_URL || "http://10.0.2.2:3000/lapor";
const parsed = new URL(target);
if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
  throw new Error(`CAPACITOR_SERVER_URL harus menggunakan http:// atau https://, diterima: ${parsed.protocol}`);
}
const safeTarget = parsed.toString();
const escapedTarget = safeTarget
  .replaceAll("&", "&amp;")
  .replaceAll('"', "&quot;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;");

const html = `<!doctype html>
<html lang="id">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DERAS Lapor</title></head>
  <body style="font-family:system-ui;padding:24px;background:#0b1012;color:#f1f5f9">
    <h1>DERAS Lapor</h1>
    <p>Shell web disediakan oleh Next.js server. Halaman statis ini hanya fallback Capacitor.</p>
    <p><a style="color:#7dd3fc" href="${escapedTarget}">Buka DERAS Lapor</a></p>
    <noscript>Aktifkan JavaScript dan pastikan Next.js server dapat diakses dari perangkat.</noscript>
    <script>window.location.replace(${JSON.stringify(safeTarget)});</script>
  </body>
</html>
`;

await mkdir("out", { recursive: true });
await writeFile("out/index.html", html, "utf8");
console.log(`Capacitor webDir disiapkan untuk ${safeTarget}`);
