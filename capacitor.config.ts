import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL || "http://10.0.2.2:3000/lapor";
if (!/^https?:\/\//i.test(serverUrl)) {
  throw new Error(`CAPACITOR_SERVER_URL harus menggunakan skema http:// atau https://, diterima: ${serverUrl}`);
}

const config: CapacitorConfig = {
  appId: "id.deras.app",
  appName: "DERAS Lapor",
  webDir: "out",
  server: {
    url: serverUrl,
    cleartext: serverUrl.toLowerCase().startsWith("http://"),
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    CapacitorHttp: { enabled: true },
  },
};

export default config;
