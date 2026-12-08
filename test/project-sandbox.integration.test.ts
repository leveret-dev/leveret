import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditConfig, createAuditRun, withAuditTrace } from "../src/audit.js";
import type { ChangeEvidence } from "../src/change-evidence.js";
import { runProjectCommand } from "../src/engines/sandbox.js";
import { availableToolchains, containerIdentity, LEVERET_IMAGE, resolveSandbox, TOOLS_VOLUME, type ContainerRuntime } from "../src/runner/container.js";
import { buildEvidenceTools } from "./evidence-tools.js";
import { engineTmp } from "./engine-tmp.js";

// Needs Docker or Podman, the harness image (`npm run container:build`) and the tools volume (`leveret-serena install`).
function available(): { runtime?: ContainerRuntime; skip?: string } {
  let runtime: ContainerRuntime;
  try {
    runtime = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
  } catch (error) { return { skip: String(error) }; }
  if (spawnSync(runtime, ["image", "inspect", LEVERET_IMAGE], { stdio: "ignore" }).status !== 0) return { skip: `${LEVERET_IMAGE} not built (npm run container:build)` };
  if (spawnSync(runtime, ["volume", "inspect", TOOLS_VOLUME], { stdio: "ignore" }).status !== 0) return { skip: `no ${TOOLS_VOLUME} volume (leveret-serena install)` };
  return { runtime };
}
const { runtime, skip } = available();
if (skip) console.warn(`project sandbox integration tests skipped: ${skip}`);
const toolchains = runtime ? await availableToolchains(runtime) : [];

const evidence: ChangeEvidence = {
  manifest: { schema: 1, base: "0".repeat(40), head: "1".repeat(40), range: "", files: [], errors: [], truncated: false },
  async retrieve() { throw new Error("unused"); },
  async auditPatch() { throw new Error("unused"); },
};

function payload(result: { content: readonly { type: string; text?: string }[] }): Record<string, any> {
  return JSON.parse(result.content.find((item) => item.text?.startsWith("{"))!.text!);
}

describe.skipIf(!runtime)("leveret_probe in the project container", () => {
  let repo: string;
  let probe: (id: string, params: unknown) => ReturnType<Awaited<ReturnType<typeof buildEvidenceTools>>["tools"][number]["execute"]>;
  let outcomes: Map<string, { timedOut: boolean; nonzeroExit: boolean }>;
  let close: () => Promise<void>;
  const priorSecret = process.env.OPENAI_API_KEY;

  beforeAll(async () => {
    repo = engineTmp(join(tmpdir(), "leveret-project-"));
    mkdirSync(join(repo, "sub"), { mode: 0o755 });
    writeFileSync(join(repo, "sub", "run.sh"), "#!/bin/sh\necho \"ran $1 in $(pwd)\"\n", { mode: 0o755 });
    writeFileSync(join(repo, "test_it.py"), "def test_ok():\n    assert 1 + 1 == 2\n", { mode: 0o644 });
    process.env.OPENAI_API_KEY = "must-not-leak";
    outcomes = new Map();
    const bundle = await buildEvidenceTools({
      repo, base: "HEAD", profilePath: join(repo, ".profile.yml"), rulesRoot: repo, memoryRepo: repo, sandboxed: true, evidence, runtime,
      onToolOutcome: (id, outcome) => outcomes.set(id, outcome),
    });
    probe = bundle.tools.find((tool) => tool.name === "leveret_probe")!.execute;
    close = bundle.close;
  });

  afterAll(async () => {
    if (priorSecret === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = priorSecret;
    await close?.();
    rmSync(repo, { recursive: true, force: true });
  });

  it("runs checkout scripts in a writable copy that each call gets fresh, leaving the checkout untouched", async () => {
    const ran = payload(await probe("p1", { command: "./run.sh", args: ["a"], cwd: "sub" }));
    expect(ran).toMatchObject({ outcome: "exited", code: 0, stdout: "ran a in /tmp/project/sub\n" });
    const wrote = payload(await probe("p2", { command: "sh", args: ["-c", "echo x > made.txt && cat made.txt"] }));
    expect(wrote).toMatchObject({ code: 0, stdout: "x\n" });
    expect(existsSync(join(repo, "made.txt"))).toBe(false);
    const fresh = payload(await probe("p3", { command: "sh", args: ["-c", "test ! -e made.txt"] }));
    expect(fresh).toMatchObject({ code: 0 });
  });

  it("has no credentials, MCP socket, network, capabilities or writable root", async () => {
    const env = payload(await probe("env", { command: "node", args: ["-e", "console.log(process.env.OPENAI_API_KEY ?? 'safe')"] }));
    expect(env).toMatchObject({ code: 0, stdout: "safe\n" });
    // No MCP socket directory, and the image's harness home is empty: no run directory or login copy is mounted.
    const mcp = payload(await probe("mcp", { command: "sh", args: ["-c", "test ! -e /run/leveret && ls -A /home/leveret"] }));
    expect(mcp).toMatchObject({ code: 0, stdout: "" });
    const net = payload(await probe("net", {
      command: "node",
      args: ["-e", "require('net').connect(443, '1.1.1.1').on('connect', () => process.exit(0)).on('error', (e) => { console.log(e.code); process.exit(3); })"],
    }));
    expect(net).toMatchObject({ code: 3 });
    const root = payload(await probe("root", { command: "sh", args: ["-c", "touch /etc/leveret-x; grep CapEff /proc/self/status"] }));
    expect(root.stderr).toMatch(/Read-only file system/);
    expect(root.stdout).toMatch(/CapEff:\s+0+\n/);
  });

  it("is bounded in processes, memory and CPUs", async () => {
    const limits = payload(await probe("limits", { command: "cat", args: ["/sys/fs/cgroup/pids.max", "/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/cpu.max"] }));
    const [pids, memory, cpu] = (limits.stdout as string).trim().split("\n");
    expect(pids).toBe("512");
    expect(memory).toBe(String(4 * 1024 ** 3));
    // A rootless runtime cannot limit CPUs: then it stays unbounded, as the harness containers do.
    if ((await containerIdentity(runtime!)).cpus === undefined) return;
    expect(cpu).toMatch(/^\d+ 100000$/);
  });

  it("drops the proxies the runtime would pass in, which can carry credentials", async () => {
    const config = engineTmp(join(tmpdir(), "leveret-docker-config-"));
    const prior = { DOCKER_CONFIG: process.env.DOCKER_CONFIG, HTTP_PROXY: process.env.HTTP_PROXY };
    writeFileSync(join(config, "config.json"), JSON.stringify({ proxies: { default: { httpProxy: "http://user:proxy-secret@proxy:3128", httpsProxy: "http://user:proxy-secret@proxy:3128" } } }));
    process.env.DOCKER_CONFIG = config;
    process.env.HTTP_PROXY = "http://user:proxy-secret@proxy:3128";
    try {
      const env = payload(await probe("proxy", { command: "env" }));
      expect(env.code).toBe(0);
      expect(env.stdout).not.toContain("proxy-secret");
    } finally {
      for (const [key, value] of Object.entries(prior)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      rmSync(config, { recursive: true, force: true });
    }
  });

  it("copies a clone's git state writable, borrowing its objects, and mounts no linked worktree's shared one", async () => {
    const root = engineTmp(join(tmpdir(), "leveret-project-git-"));
    const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" }).toString();
    try {
      const main = join(root, "main");
      mkdirSync(main, { mode: 0o755 });
      git(main, "init", "-q");
      writeFileSync(join(main, "f"), "x\n", { mode: 0o644 });
      git(main, "add", "f");
      git(main, "commit", "-qm", "c");
      git(main, "config", "http.https://github.com/.extraheader", "AUTHORIZATION: basic FAKE");
      git(main, "worktree", "add", "-q", join(root, "wt"));
      execFileSync("chmod", ["-R", "a+rX", root]);
      const head = git(main, "rev-parse", "HEAD").trim();
      const script = "git rev-parse HEAD && echo y >> f && git -c user.name=t -c user.email=t@t commit -qam c2 && git cat-file -t HEAD~1 && test ! -L .git";
      const clone = await runProjectCommand(main, { command: "sh", args: ["-c", script], cwd: "", timeoutMs: 30_000, maxBuffer: 1 << 20, reportMaxBytes: 1 }, runtime);
      expect(clone.result).toMatchObject({ code: 0, stdout: `${head}\ncommit\n` });
      expect(git(main, "rev-parse", "HEAD").trim()).toBe(head);
      const worktree = await runProjectCommand(join(root, "wt"), { command: "sh", args: ["-c", `cat ${join(main, ".git", "config")}; git config --get-regexp extraheader; cat f`], cwd: "", timeoutMs: 30_000, maxBuffer: 1 << 20, reportMaxBytes: 1 }, runtime);
      expect(worktree.result.stdout).toBe("x\n");
      expect(worktree.result.stderr).not.toContain("FAKE");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // As root, commands run as another uid, which cannot read a 0600 file.
  it.skipIf(process.getuid?.() !== 0)("skips what the sandbox's uid cannot read, and says so", async () => {
    writeFileSync(join(repo, "private.key"), "k\n", { mode: 0o600 });
    try {
      const result = payload(await probe("unreadable", { command: "sh", args: ["-c", "test ! -e private.key && test -x sub/run.sh"] }));
      expect(result).toMatchObject({ code: 0, copy_errors: expect.stringContaining("private.key") });
    } finally {
      rmSync(join(repo, "private.key"));
    }
  });

  it("removes the container when the call is aborted", async () => {
    // other probes share the name prefix: only a new container over this test's checkout counts
    const projectContainers = () => new Set(execFileSync(runtime!, ["ps", "-aq", "--filter", "name=leveret-project-"]).toString().split("\n").filter(Boolean));
    const before = projectContainers();
    const ours = (id: string) => execFileSync(runtime!, ["inspect", "--format", "{{range .Mounts}}{{.Source}}\n{{end}}", id]).toString().split("\n").includes(realpathSync(repo));
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 1_000);
    const started = Date.now();
    await expect(runProjectCommand(repo, { command: "sleep", args: ["60"], cwd: "", timeoutMs: 60_000, maxBuffer: 1 << 20, reportMaxBytes: 1, signal: controller.signal }, runtime)).rejects.toThrow(/aborted/);
    expect(Date.now() - started).toBeLessThan(20_000);
    expect([...projectContainers()].filter((id) => !before.has(id)).filter((id) => { try { return ours(id); } catch { return false; } })).toEqual([]);
  });

  it("returns exit, timeout and bounded output as evidence, and the report the command wrote", async () => {
    const failed = await probe("fail", { command: "sh", args: ["-c", "echo out; echo err >&2; mkdir -p r && echo '<testsuite failures=\"1\"/>' > r/junit.xml; exit 1"], report: "r/junit.xml" });
    expect(failed.content[0]).toMatchObject({ text: "evidence_id: fail" });
    expect(payload(failed)).toMatchObject({
      outcome: "exited", code: 1, stdout: "out\n", stderr: "err\n", timed_out: false,
      truncated: { stdout: false, stderr: false },
      report: { path: "r/junit.xml", bytes: 26, content: "<testsuite failures=\"1\"/>\n", truncated: false },
    });
    expect(outcomes.get("fail")).toEqual({ timedOut: false, nonzeroExit: true });
    const long = payload(await probe("long", { command: "sh", args: ["-c", "yes x | head -c 70000 > big.xml"], report: "big.xml" }));
    expect(long.report).toMatchObject({ path: "big.xml", truncated: true });
    expect(long.report.content).toHaveLength(64 * 1024);
    expect(payload(await probe("noreport", { command: "true", report: "missing.xml" })).report).toMatchObject({ path: "missing.xml", error: "no such file" });

    const timeout = payload(await probe("timeout", { command: "sleep", args: ["30"], timeout_ms: 500 }));
    expect(timeout).toMatchObject({ outcome: "timed-out", timed_out: true });
    expect(outcomes.get("timeout")).toMatchObject({ timedOut: true });

    const big = payload(await probe("big", { command: "node", args: ["-e", "process.stdout.write('x'.repeat(131072)); process.stderr.write('y'.repeat(131072))"] }));
    expect(Buffer.byteLength(big.stdout)).toBe(64 * 1024);
    expect(big.truncated).toEqual({ stdout: true, stderr: true });
  });

  it("keeps the full output in the private audit only", async () => {
    const root = engineTmp(join(tmpdir(), "leveret-project-audit-"));
    try {
      const audit = (await createAuditRun(auditConfig(root, { LEVERET_TRACE_ROOT: join(root, "runs"), LEVERET_TRACE_SINKS: "private", LEVERET_TRACE_BLOB_BYTES: "1024" }), "00000000-0000-4000-8000-000000000000"))!;
      await withAuditTrace(audit, () => probe("00000000-0000-4000-8000-000000000001", { command: "node", args: ["-e", "process.stdout.write('x'.repeat(131072))"] }));
      const runDir = (await audit.finalize("complete")).runDir!;
      const captured = readFileSync(join(runDir, "app.ndjson"), "utf8").trim().split("\n").map((line) => JSON.parse(line))
        .filter((entry) => entry.category === "subprocess")
        .map((entry) => JSON.parse(readFileSync(join(runDir, "blobs", "sha256", entry.payload_ref.sha256), "utf8")))
        .find((blob) => typeof blob.stdout === "string" && blob.stdout.length > 65536);
      expect(captured.stdout).toBe("x".repeat(131072));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.skipIf(!toolchains.includes("python"))("runs the project's Python tests with the tools volume's toolchain, offline", async () => {
    const imported = payload(await probe("py2", { command: "python3", args: ["-c", "import test_it; test_it.test_ok(); print('ok')"] }));
    expect(imported).toMatchObject({ code: 0, stdout: "ok\n" });
  });
});
