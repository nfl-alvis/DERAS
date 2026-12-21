import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "id.deras.app",
  appName: "DERAS Lapor",
  webDir: "out",
  server: {
    url: process.env.CAPACITOR_SERVER_URL || "http://10.0.2.2:3000/lapor",
    cleartext: process.env.NODE_ENV !== "production",
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    CapacitorHttp: { enabled: true },
  },
};

export default config;
