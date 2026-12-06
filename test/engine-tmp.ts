import { chmodSync, mkdtempSync } from "node:fs";

/** A temporary checkout the engine sandbox can read: as root it runs engines as another uid, which a 0700 directory shuts out. */
export function engineTmp(prefix: string): string {
  const dir = mkdtempSync(prefix);
  chmodSync(dir, 0o755);
  return dir;
}
