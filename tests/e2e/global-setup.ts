import { rm } from "node:fs/promises";
import path from "node:path";

export default async function resetE2eData() {
  const directory = path.resolve(".data-e2e");
  if (!directory.endsWith(`${path.sep}.data-e2e`)) {
    throw new Error("Refusing to remove unexpected test data path");
  }
  await rm(directory, { recursive: true, force: true });
}
