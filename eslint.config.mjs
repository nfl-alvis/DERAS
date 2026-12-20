import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    ".next/**",
    ".next-*/",
    "node_modules/**",
    "android/**",
    "out/**",
    "public/sw.js",
    "next-env.d.ts",
    "test-results/**",
    "validation-screenshots/**",

  ]),
]);
