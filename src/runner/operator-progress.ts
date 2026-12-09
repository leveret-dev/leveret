import { renameSync, writeFileSync } from "node:fs";
import { liveContainerNames } from "./container.js";

/** Publishes only phase and container names in the App's private work directory. */
export function operatorProgress(path: string | undefined) {
  const phases = new Map<string, number>();
  const flush = () => {
    if (!path) return;
    try {
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify({ phases: [...phases.keys()], containers: liveContainerNames() }), { mode: 0o600 });
      renameSync(tmp, path);
    } catch {
      // Operator visibility never determines whether a review can run.
    }
  };
  const timer = path ? setInterval(flush, 1000).unref() : undefined;
  flush();
  return {
    async phase<T>(name: string, work: () => Promise<T>): Promise<T> {
      if (!path) return work();
      phases.set(name, (phases.get(name) ?? 0) + 1);
      flush();
      try { return await work(); }
      finally {
        const remaining = phases.get(name)! - 1;
        if (remaining > 0) phases.set(name, remaining);
        else phases.delete(name);
        flush();
      }
    },
    close(): void { clearInterval(timer); flush(); },
  };
}
