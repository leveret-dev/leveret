import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

// A blue/green peer sees this server's reviews only through its instance API: a server that cannot serve it would
// review a pull request its peer may review too, so it does not start.

// how startup ended: the exit code, or "listening" once the webhook listener opens
const { exited } = vi.hoisted(() => ({ exited: Promise.withResolvers<unknown>() }));

vi.mock("node:http", async (original) => ({
  ...await original<typeof import("node:http")>(),
  createServer: () => ({ listen: () => exited.resolve("listening") }),
}));
vi.mock("../src/app/instance-api.js", async (original) => ({
  ...await original<typeof import("../src/app/instance-api.js")>(),
  listenForInstance: async () => { throw new Error("listen EADDRINUSE: path too long"); },
}));

it("refuses to start when its instance API cannot listen", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-instance-"));
  const signals = new Set([...process.listeners("SIGHUP"), ...process.listeners("SIGTERM")]);
  onTestFinished(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const signal of ["SIGHUP", "SIGTERM"] as const) for (const listener of process.listeners(signal)) if (!signals.has(listener)) process.off(signal, listener);
    await rm(dir, { recursive: true, force: true });
  });
  const key = join(dir, "key.pem");
  await writeFile(key, "fixture key");
  vi.stubEnv("LEVERET_DATA", join(dir, "data"));
  vi.stubEnv("LEVERET_CONFIG", join(dir, "absent.yml"));
  vi.stubEnv("LEVERET_APP_ID", "1");
  vi.stubEnv("LEVERET_PRIVATE_KEY_PATH", key);
  vi.stubEnv("LEVERET_WEBHOOK_SECRET", "fixture secret");
  vi.stubEnv("LEVERET_RUNNER", "true");
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  vi.spyOn(process, "exit").mockImplementation(((code?: number) => { exited.resolve(code); }) as typeof process.exit);
  await import("../src/app/server.js");
  expect(await exited.promise).toBe(1);
  expect(stderr.mock.calls.join("")).toContain("path too long");
});
