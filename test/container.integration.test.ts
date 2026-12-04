import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CONTAINER_MCP_COMMAND, CONTAINER_UID, containerIdentity, type HarnessArchive, LEVERET_IMAGE, LEVERET_PACKAGE_DIR, resolveSandbox, startContainer, type Container, type ContainerRuntime } from "../src/runner/container.js";
import { HARNESS_IDS, type Harness } from "../src/runner/harness.js";
import { HARNESS_INSTALL, latestArchives } from "../src/runner/harness-install.js";
import { startLeveretMcp, type LeveretMcp } from "../src/runner/mcp-server.js";
import { HARNESS_CLI_PATHS, HARNESS_INSTRUCTIONS_FILE, HARNESS_SETTINGS_DIR, HARNESS_WRITABLE_HOME } from "../src/runner/harness-env.js";
import { prepareRun, type RunDir } from "../src/runner/run-dir.js";

// Needs Docker or Podman, the harness image (`npm run container:build`), the harnesses (`leveret-harness install`) and the built package (`npm run build`).
function available(): { runtime?: string; skip?: string } {
  let runtime: string;
  try {
    const choice = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
    if (choice.sandbox !== "container") return { skip: "no container runtime" };
    runtime = choice.runtime;
  } catch (error) { return { skip: String(error) }; }
  if (!existsSync(join(LEVERET_PACKAGE_DIR, "dist/runner/mcp-stdio-proxy.js"))) return { skip: "Leveret is not built (npm run build)" };
  return { runtime };
}
const { runtime, skip } = available();
/** Only a harness that is not installed skips; any other failure to read the archives fails the run. */
const notInstalled = (error: Error): undefined => { if (/harness is not installed/.test(error.message)) return undefined; throw error; };
const imageBuilt = Boolean(runtime) && spawnSync(runtime!, ["image", "inspect", LEVERET_IMAGE], { stdio: "ignore" }).status === 0;
const archives: Partial<Record<Harness["id"], HarnessArchive>> = {};
if (imageBuilt) {
  for (const harness of HARNESS_IDS) {
    const found = await latestArchives(runtime as ContainerRuntime, [harness]).catch(notInstalled);
    if (found) archives[harness] = found[harness];
  }
}
const built = Object.keys(archives) as Harness["id"][];
const unbuilt = HARNESS_IDS.filter((harness) => !built.includes(harness));
if (skip || unbuilt.length) console.warn(`container integration tests skipped: ${skip ?? (imageBuilt ? `harnesses not installed: ${unbuilt.join(", ")} (leveret-harness install)` : `${LEVERET_IMAGE} not built (npm run container:build)`)}`);

let run: RunDir;
let mcp: LeveretMcp;
let container: Container;

/** Runs a command in the container as the harness would and collects its output. */
function inContainer(command: string, args: string[], env: Record<string, string> = {}, stdin = ""): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const child = container.launcher.spawn(command, args, { cwd: run.harness.cwd, env: { HOME: run.harness.home, ...env } });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => { stdout += d; });
  child.stderr.setEncoding("utf8").on("data", (d: string) => { stderr += d; });
  child.stdin.end(stdin);
  return new Promise((resolve) => child.on("close", (code) => resolve({ code, stdout, stderr })));
}

const node = (script: string) => inContainer("node", ["-e", script]);

// `each` needs a case even when every image is missing; that case is skipped.
describe.skipIf(built.length === 0).each(built.length ? built : (["claude"] as const))("%s harness container", (harness) => {
  beforeAll(async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-checkout-"));
    await chmod(checkout, 0o755);
    await writeFile(join(checkout, "README.md"), "hello\n");
    run = await prepareRun({ harness, checkout, sandbox: "container" });
    const ping = { name: "leveret_ping", description: "Returns pong.", inputSchema: { type: "object", properties: {} }, async execute() { return { content: [{ type: "text" as const, text: "pong" }], details: {} }; } };
    mcp = await startLeveretMcp({ tools: [ping], socketPath: run.socketPath });
    container = await startContainer({ runtime: runtime as "docker" | "podman", harness, run, archive: archives[harness] });
  });

  afterAll(async () => {
    await container?.stop();
    await mcp?.close();
    await run?.remove();
  });

  it("blocks the gateway, link-local metadata, private ranges, IPv6 and the resolver's other ports quickly, and reaches the web", async () => {
    const result = await node(`
      const net = require("node:net");
      const hex = require("node:fs").readFileSync("/proc/net/route", "utf8").split("\\n").map((l) => l.split("\\t")).find((f) => f[1] === "00000000")[2];
      const gateway = [3, 2, 1, 0].map((i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16)).join(".");
      const probe = (host, port) => new Promise((resolve) => {
        const started = Date.now();
        const socket = net.connect({ host, port, timeout: 5000 });
        const done = (outcome) => { socket.destroy(); resolve({ host, outcome, ms: Date.now() - started }); };
        socket.on("connect", () => done("open")).on("timeout", () => done("timeout")).on("error", (e) => done(e.code));
      });
      (async () => {
        const out = [];
        // A resolver at a local address stays reachable on port 53 only.
        const resolvers = [...require("node:fs").readFileSync("/etc/resolv.conf", "utf8").matchAll(/^nameserver\\s+(\\S+)/gm)].map((m) => m[1]).filter((ns) => /^(10|127|172\\.(1[6-9]|2[0-9]|3[01])|192\\.168|100\\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])|169\\.254)\\./.test(ns) || ns === gateway);
        const targets = [[gateway, 80], ["169.254.169.254", 80], ["10.0.0.1", 80], ["192.168.0.1", 80], ["172.16.0.1", 80], ["100.64.0.1", 80],
          ["2606:4700:4700::1111", 443], ["fe80::1", 80], ["fd00::1", 80], ...resolvers.filter((ns) => !ns.startsWith("127.")).map((ns) => [ns, 80])];
        for (const [h, p] of targets) out.push(await probe(h, p));
        const web = await fetch("https://example.com").then((r) => r.status, (e) => String(e));
        console.log(JSON.stringify({ out, web }));
      })();
    `);
    const { out, web } = JSON.parse(result.stdout) as { out: Array<{ host: string; outcome: string; ms: number }>; web: number | string };
    for (const probe of out) {
      expect(probe.outcome, probe.host).not.toBe("open");
      expect(probe.ms, probe.host).toBeLessThan(2_000);
    }
    expect(web).toBe(200);
  });

  it("runs as the container user (never root unless that is the host user) without the capability to change the rules", async () => {
    const id = await inContainer("sh", ["-c", "id -u; id -g"]);
    const { user } = await containerIdentity(runtime as ContainerRuntime);
    expect(id.stdout.trim().split("\n")).toEqual(user.split(":"));
    if (process.getuid!() === 0 && user !== "0:0") expect(user).toBe(`${CONTAINER_UID}:${CONTAINER_UID}`);
    // Every capability dropped, whichever user runs: none to hold, gain or keep.
    const caps = (await inContainer("sh", ["-c", "grep -E '^Cap(Bnd|Eff|Prm):' /proc/self/status"])).stdout.split("\n").filter(Boolean);
    expect(caps).toHaveLength(3);
    for (const line of caps) expect(line.split(/\s+/)[1], line).toBe("0000000000000000");
  });

  it("bounds the processes the harness can start, its memory with no swap, its CPUs and the size of /tmp", async () => {
    expect((await inContainer("cat", ["/sys/fs/cgroup/pids.max"])).stdout.trim()).toBe("1024");
    expect((await inContainer("cat", ["/sys/fs/cgroup/memory.max"])).stdout.trim()).toBe(String(4 * 1024 ** 3));
    // Without swap accounting in the kernel the file is absent, and there is no swap to bound.
    expect((await inContainer("sh", ["-c", "f=/sys/fs/cgroup/memory.swap.max; if test -e $f; then cat $f; else echo 0; fi"])).stdout.trim()).toBe("0");
    // A rootful runtime bounds CPUs by default: two, or the daemon's count when lower.
    const { cpus } = await containerIdentity(runtime as "docker" | "podman");
    if (cpus) {
      expect((await inContainer("cat", ["/sys/fs/cgroup/cpu.max"])).stdout.trim()).toBe(`${Math.min(2, cpus) * 100000} 100000`);
    }
    const tmp = (await inContainer("sh", ["-c", "awk '$2 == \"/tmp\" { print $4 }' /proc/self/mounts"])).stdout;
    expect(tmp).toMatch(/(^|,)size=1048576k(,|$)/m);
  });

  it("serves the host's MCP tools to leveret-mcp-stdio through the mounted socket", async () => {
    const lines = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "leveret_ping", arguments: {} } },
    ];
    const child = container.launcher.spawn(CONTAINER_MCP_COMMAND.command, CONTAINER_MCP_COMMAND.args, {
      cwd: run.harness.cwd, env: { HOME: run.harness.home, LEVERET_MCP_SOCKET: run.harness.socketPath, LEVERET_MCP_TOKEN: mcp.token },
    });
    const responses = new Map<number, { result?: { tools?: Array<{ name: string }>; content?: Array<{ text: string }> } }>();
    let buffer = "";
    const done = new Promise<void>((resolve) => child.stdout.setEncoding("utf8").on("data", (data: string) => {
      buffer += data;
      for (let i = buffer.indexOf("\n"); i >= 0; i = buffer.indexOf("\n")) {
        const message = JSON.parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (typeof message.id === "number") responses.set(message.id, message);
        if (message.id === 1) for (const line of lines.slice(1)) child.stdin.write(`${JSON.stringify(line)}\n`);
        if (responses.has(2) && responses.has(3)) resolve();
      }
    }));
    child.stdin.write(`${JSON.stringify(lines[0])}\n`);
    await done;
    child.stdin.end();
    expect(responses.get(2)!.result!.tools!.map((t) => t.name)).toEqual(["leveret_ping"]);
    expect(responses.get(3)!.result!.content!.map((c) => c.text)).toContain("pong");
  });

  it("starts in work/ under the home, mounts work/, project/, the socket directory and /opt/leveret read-only and the home writable", async () => {
    const writable = HARNESS_WRITABLE_HOME[harness];
    const write = (path: string) => inContainer("sh", ["-c", 'echo x > "$1"', "sh", path]);
    expect((await inContainer("sh", ["-c", 'pwd; echo "$HOME"'])).stdout).toBe("/home/leveret/work\n/home/leveret\n");
    expect((await inContainer("cat", ["project/README.md"])).stdout).toBe("hello\n");
    const instructions = HARNESS_INSTRUCTIONS_FILE[harness]?.startsWith("work/") ? HARNESS_INSTRUCTIONS_FILE[harness]!.slice(5) : undefined;
    expect((await inContainer("ls", ["-A"])).stdout.split("\n").filter(Boolean)).toEqual(instructions ? [instructions, "project"] : ["project"]);
    expect((await write("/home/leveret/work/project/README.md")).code).not.toBe(0);
    if (instructions) expect((await write(`/home/leveret/work/${instructions}`)).code).not.toBe(0);
    expect((await write("/home/leveret/work/new")).code).not.toBe(0);
    expect((await write("/run/leveret/new")).code).not.toBe(0);
    expect((await write("/opt/leveret/package.json")).code).not.toBe(0);
    // The root filesystem is mounted read-only, whatever the container user may write.
    expect((await inContainer("sh", ["-c", "awk '$2 == \"/\" { print $4 }' /proc/self/mounts"])).stdout.split(",")[0]).toBe("ro");
    // Only Leveret's package is mounted: no sources or tests.
    expect((await inContainer("ls", ["/opt/leveret"])).stdout.split("\n").filter(Boolean)).toEqual(["dist", "node_modules", "package.json"]);
    // A home that later turns could load instructions from is read-only, but for what the harness must write.
    expect((await write("/home/leveret/note")).code !== 0).toBe(writable !== undefined);
    for (const path of writable?.files ?? []) expect((await inContainer("sh", ["-c", 'echo x >> "$1"', "sh", `/home/leveret/${path}`])).code, path).toBe(0);
    for (const path of writable?.dirs ?? []) expect((await write(`/home/leveret/${path}/note`)).code, path).toBe(0);
    // The CLI's mount points leave the rest of a writable home's ~/.local to the harness (Claude keeps state there).
    if (!writable) expect((await inContainer("mkdir", ["-p", "/home/leveret/.local/state/x"])).code).toBe(0);
    // Only this harness's settings directory and its CLI (from the archive, linked in ~/.local/bin) are in the home.
    expect((await inContainer("ls", ["-A", "/home/leveret"])).stdout.split("\n").filter((name) => name.startsWith(".")).sort()).toEqual([HARNESS_SETTINGS_DIR[harness], ".local"].sort());
    expect((await inContainer(HARNESS_INSTALL[harness].bin, ["--version"])).code).toBe(0);
    // The CLI is mounted read-only: a checkout script the harness runs can neither replace it nor put a command on PATH.
    for (const path of HARNESS_CLI_PATHS[harness]) expect((await write(`/home/leveret/${path}/node`)).code, path).not.toBe(0);
    // Nor can it carry a CLI mount away by renaming an ancestor and plant a command in its place.
    for (const path of HARNESS_CLI_PATHS[harness]) {
      const parts = path.split("/");
      for (let depth = 1; depth < parts.length; depth++) {
        const ancestor = parts.slice(0, depth).join("/");
        // Into its own parent, so the rename stays on one mount (across mounts, mv copies and cannot move a mount).
        await inContainer("mv", [`/home/leveret/${ancestor}`, `/home/leveret/${[...parts.slice(0, depth - 1), "moved"].join("/")}`]);
        expect((await inContainer("test", ["-d", `/home/leveret/${path}`])).code, ancestor).toBe(0);
        expect((await write(`/home/leveret/${path}/node`)).code, ancestor).not.toBe(0);
      }
    }
  });

  it("stops the process inside the container when the launched process is killed", async () => {
    const child = container.launcher.spawn("node", ["-e", "/* KILL_ME */ process.on('SIGTERM', () => {}); console.log('up'); setInterval(() => {}, 1000)"], { cwd: run.harness.cwd, env: {} });
    await new Promise((resolve) => child.stdout.once("data", resolve));
    const closed = new Promise((resolve) => child.on("close", resolve));
    child.kill("SIGTERM");
    // It ignores SIGTERM: the exec stays up until SIGKILL reaches the process inside.
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(child.exitCode).toBeNull();
    child.kill("SIGKILL");
    await closed;
    const left = await node(`
      const fs = require("node:fs");
      const mark = "KILL" + "_ME";
      console.log(fs.readdirSync("/proc").filter((p) => /^[0-9]+$/.test(p)).filter((p) => { try { return fs.readFileSync("/proc/" + p + "/cmdline", "utf8").includes(mark); } catch { return false; } }).length);
    `);
    expect(left.stdout.trim()).toBe("0");
  });
});
