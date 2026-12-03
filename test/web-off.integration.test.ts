import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EGRESS_PROXY_ENV, EGRESS_PROXY_PORT, LEVERET_IMAGES, LEVERET_PACKAGE_DIR, PROXY_UID, resolveSandbox, startContainer, type Container } from "../src/runner/container.js";
import { prepareRun, type RunDir } from "../src/runner/run-dir.js";

// Needs Docker or Podman, the Claude Code image (`npm run container:build claude`) and the built package (`npm run build`).
function available(): { runtime?: "docker" | "podman"; skip?: string } {
  try {
    const choice = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
    if (choice.sandbox !== "container") return { skip: "no container runtime" };
    if (!existsSync(join(LEVERET_PACKAGE_DIR, "dist/runner/egress-proxy.js"))) return { skip: "Leveret is not built (npm run build)" };
    if (spawnSync(choice.runtime, ["image", "inspect", LEVERET_IMAGES.claude], { stdio: "ignore" }).status !== 0) return { skip: `${LEVERET_IMAGES.claude} not built (npm run container:build claude)` };
    return { runtime: choice.runtime };
  } catch (error) { return { skip: String(error) }; }
}
const { runtime, skip } = available();
if (skip) console.warn(`web-off container integration tests skipped: ${skip}`);

let run: RunDir;
let checkout: string;
let container: Container;

/** A Node script run as the harness user inside the container; its stdout is JSON. */
function node(script: string, env: Record<string, string> = {}): Promise<unknown> {
  const child = container.launcher.spawn("node", ["-e", script], { cwd: run.harness.cwd, env: { HOME: run.harness.home, ...env } });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => { stdout += d; });
  child.stderr.setEncoding("utf8").on("data", (d: string) => { stderr += d; });
  child.stdin.end();
  return new Promise((resolve, reject) => child.on("close", () => {
    try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`no JSON from the container: ${stdout} ${stderr}`)); }
  }));
}

/** Sends one CONNECT to the egress proxy and returns its status line. */
const CONNECT = (target: string) => `
  const socket = require("node:net").connect(${EGRESS_PROXY_PORT}, "127.0.0.1", () => socket.write("CONNECT ${target} HTTP/1.1\\r\\nHost: ${target}\\r\\n\\r\\n"));
  let data = "";
  socket.setTimeout(10000, () => { console.log(JSON.stringify("timeout")); process.exit(0); });
  socket.on("data", (chunk) => { data += chunk; if (data.includes("\\r\\n")) { console.log(JSON.stringify(data.split("\\r\\n")[0])); process.exit(0); } });
  socket.on("error", (e) => { console.log(JSON.stringify(e.code)); process.exit(0); });
  socket.on("end", () => { console.log(JSON.stringify(data.split("\\r\\n")[0] || "closed")); process.exit(0); });
`;

describe.skipIf(!runtime)("a container without web access", () => {
  beforeAll(async () => {
    checkout = await mkdtemp(join(tmpdir(), "leveret-checkout-"));
    await chmod(checkout, 0o755);
    await writeFile(join(checkout, "README.md"), "hello\n");
    run = await prepareRun({ harness: "claude", checkout, sandbox: "container", web: "off" });
    // 169.254.169.254 is allowlisted here only to show that the proxy cannot reach it either.
    container = await startContainer({ runtime: runtime!, harness: "claude", run, web: "off", allow: ["169.254.169.254:80"] });
  }, 60_000);

  afterAll(async () => {
    await container?.stop();
    await run?.remove();
    if (checkout) await rm(checkout, { recursive: true, force: true });
  });

  it("gives the harness user neither direct web access nor DNS", async () => {
    const result = await node(`
      const net = require("node:net");
      const probe = (host, port) => new Promise((resolve) => {
        const socket = net.connect({ host, port, timeout: 5000 });
        const done = (outcome) => { socket.destroy(); resolve(outcome); };
        socket.on("connect", () => done("open")).on("timeout", () => done("timeout")).on("error", (e) => done(e.code));
      });
      (async () => {
        const web = await fetch("https://example.com").then((r) => r.status, (e) => e.cause?.code ?? String(e));
        const ip = await probe("1.1.1.1", 443);
        const dns = await require("node:dns").promises.lookup("example.com").then(() => "resolved", (e) => e.code);
        console.log(JSON.stringify({ web, ip, dns }));
      })();
    `) as { web: unknown; ip: string; dns: string };
    expect(result.web).not.toBe(200);
    expect(result.ip).not.toBe("open");
    expect(result.dns).not.toBe("resolved");
  });

  it("tunnels only allowlisted provider hosts through the proxy, and the proxy reaches no private address", async () => {
    expect(await node(CONNECT("api.anthropic.com:443"))).toMatch(/^HTTP\/1\.1 200 /);
    expect(await node(CONNECT("example.com:443"))).toMatch(/^HTTP\/1\.1 403 /);
    expect(await node(CONNECT("api.anthropic.com:80"))).toMatch(/^HTTP\/1\.1 403 /);
    // Allowlisted, but the network lock still rejects the proxy's own connection to it.
    expect(await node(CONNECT("169.254.169.254:80"))).toMatch(/^HTTP\/1\.1 502 /);
  });

  it("lets Node's fetch reach an allowlisted host through the proxy with the harness environment, and nothing else", async () => {
    const result = await node(`
      (async () => {
        const status = (url) => fetch(url, { signal: AbortSignal.timeout(15000) }).then((r) => r.status, (e) => "failed: " + (e.cause?.message ?? e));
        console.log(JSON.stringify({ provider: await status("https://api.anthropic.com/"), other: await status("https://example.com/") }));
      })();
    `, { ...EGRESS_PROXY_ENV }) as { provider: unknown; other: unknown };
    // Any HTTP status from the provider proves the tunnel; the other host never answers.
    expect(typeof result.provider).toBe("number");
    expect(result.other).toMatch(/^failed: /);
  });

  it("keeps the proxy uid out of the harness user's reach", async () => {
    const result = await node(`
      let setuid; try { process.setuid(${PROXY_UID}); setuid = "changed"; } catch (e) { setuid = e.code; }
      // The proxy's process is another user's: its environment and memory are closed to the harness.
      const fs = require("node:fs");
      const proxy = fs.readdirSync("/proc").filter((p) => /^[0-9]+$/.test(p)).find((p) => { try { return fs.statSync("/proc/" + p).uid === ${PROXY_UID}; } catch { return false; } });
      console.log(JSON.stringify({ uid: process.getuid(), setuid, proxyVisible: proxy !== undefined }));
    `) as { uid: number; setuid: string; proxyVisible: boolean };
    expect(result.uid).not.toBe(PROXY_UID);
    expect(result.setuid).toBe("EPERM");
    // The sidecar has its own PID namespace: the harness cannot even see the proxy process.
    expect(result.proxyVisible).toBe(false);
  });
});
