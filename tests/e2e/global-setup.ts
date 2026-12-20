import { rm } from "node:fs/promises";
import path from "node:path";

export default async function resetE2eData() {
  const directory = path.resolve(process.env.DERAS_TEST_DATA_DIR || ".data-e2e");
  const basename = path.basename(directory).toLowerCase();
  if (basename !== ".data-e2e" && !basename.startsWith(".data-e2e-")) {
    throw new Error(`Refusing to remove unexpected test data path: ${directory}`);
  }
  await rm(directory, { recursive: true, force: true });
}
