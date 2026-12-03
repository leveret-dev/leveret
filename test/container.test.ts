import { lstat, mkdtemp, readFile, readlink, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { containerLauncher, execArgs, netLockArgs, resolveSandbox, runArgs, type ContainerSpec } from "../src/runner/container.js";
import { harnessEnv } from "../src/runner/harness-env.js";
import { localLauncher } from "../src/runner/harness.js";
import { prepareRun, type RunDir } from "../src/runner/run-dir.js";

const runs: RunDir[] = [];
afterAll(async () => { for (const run of runs) await run.remove(); });

describe("harnessEnv", () => {
  const host = {
    PATH: "/usr/bin", HOME: "/root", LANG: "C.UTF-8", TZ: "UTC", GITHUB_TOKEN: "ghs_secret", LEVERET_TEST_SENTINEL: "leak",
    ANTHROPIC_API_KEY: "a", CLAUDE_CODE_OAUTH_TOKEN: "o", CODEX_API_KEY: "c", OPENAI_API_KEY: "x", XAI_API_KEY: "g", GEMINI_API_KEY: "m", AWS_SECRET_ACCESS_KEY: "s",
  };

  it("passes only PATH, LANG, TZ and the harness's own login variables", () => {
    expect(harnessEnv("claude", host)).toEqual({ PATH: "/usr/bin", LANG: "C.UTF-8", TZ: "UTC", ANTHROPIC_API_KEY: "a", CLAUDE_CODE_OAUTH_TOKEN: "o" });
    expect(harnessEnv("codex", host)).toEqual({ PATH: "/usr/bin", LANG: "C.UTF-8", TZ: "UTC", CODEX_API_KEY: "c", OPENAI_API_KEY: "x" });
    expect(harnessEnv("grok", host)).toEqual({ PATH: "/usr/bin", LANG: "C.UTF-8", TZ: "UTC", XAI_API_KEY: "g" });
    expect(harnessEnv("antigravity", host)).toEqual({ PATH: "/usr/bin", LANG: "C.UTF-8", TZ: "UTC", GEMINI_API_KEY: "m" });
  });

  it("never passes GITHUB_TOKEN, the host HOME or an unknown variable", () => {
    for (const id of ["claude", "codex", "grok", "antigravity"] as const) {
      const env = harnessEnv(id, host);
      expect(Object.values(env)).not.toContain("ghs_secret");
      expect(Object.values(env)).not.toContain("leak");
      expect(env).not.toHaveProperty("HOME");
    }
  });

  it("skips unset and empty variables", () => {
    expect(harnessEnv("claude", { PATH: "/bin", ANTHROPIC_API_KEY: "" })).toEqual({ PATH: "/bin" });
  });
});

describe("prepareRun", () => {
  it("creates a private run directory with Leveret's AGENTS.md, a home and mount points, without copying the checkout", async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-checkout-"));
    const docs = await mkdtemp(join(tmpdir(), "leveret-docs-"));
    const run = await prepareRun({ checkout, agentsMd: "# Leveret\n", docs: { node: docs }, sandbox: "container" });
    runs.push(run);
    expect((await stat(run.dir)).mode & 0o777).toBe(0o700);
    expect((await stat(run.home)).mode & 0o777).toBe(0o700);
    expect(await readFile(join(run.dir, "AGENTS.md"), "utf8")).toBe("# Leveret\n");
    expect((await lstat(join(run.dir, "project"))).isDirectory()).toBe(true);
    expect((await lstat(join(run.dir, "docs", "node"))).isDirectory()).toBe(true);
    expect(run).toMatchObject({ checkout, docs: { node: docs }, socketPath: join(run.dir, "mcp.sock") });
    expect(run.harness).toEqual({ cwd: "/run/leveret", home: "/run/leveret/home", socketPath: "/run/leveret/mcp.sock" });
  });

  it("links project/ and docs to the host paths with --sandbox=none", async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-checkout-"));
    const docs = await mkdtemp(join(tmpdir(), "leveret-docs-"));
    const run = await prepareRun({ checkout, agentsMd: "x", docs: { node: docs }, sandbox: "none" });
    runs.push(run);
    expect(await readlink(join(run.dir, "project"))).toBe(checkout);
    expect(await readlink(join(run.dir, "docs", "node"))).toBe(docs);
    expect(run.harness).toEqual({ cwd: run.dir, home: run.home, socketPath: run.socketPath });
  });

  it("rejects a docs name that would leave docs/ and a checkout that is not a directory", async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-checkout-"));
    for (const name of ["..", ".", "a/b", "../x", ""]) {
      await expect(prepareRun({ checkout, agentsMd: "x", docs: { [name]: checkout }, sandbox: "container" })).rejects.toThrow(/invalid docs name/);
    }
    await expect(prepareRun({ checkout: join(checkout, "missing"), agentsMd: "x", sandbox: "container" })).rejects.toThrow(/not a directory/);
  });
});

describe("resolveSandbox", () => {
  const has = (...names: string[]) => (name: string) => names.includes(name);

  it("runs without a container only with --sandbox=none", () => {
    expect(resolveSandbox({ sandbox: "none" }, has())).toEqual({ sandbox: "none" });
    expect(() => resolveSandbox({}, has())).toThrow(/No container runtime found.*--sandbox=none/);
  });

  it("prefers podman, falls back to docker and honours --container-runtime", () => {
    expect(resolveSandbox({}, has("docker", "podman"))).toEqual({ sandbox: "container", runtime: "podman" });
    expect(resolveSandbox({}, has("docker"))).toEqual({ sandbox: "container", runtime: "docker" });
    expect(resolveSandbox({ runtime: "docker" }, has("docker", "podman"))).toEqual({ sandbox: "container", runtime: "docker" });
    expect(() => resolveSandbox({ runtime: "podman" }, has("docker"))).toThrow(/podman is not on PATH/);
    expect(() => resolveSandbox({ runtime: "lxc" }, has("lxc"))).toThrow(/docker or podman/);
  });
});

describe("container argv", () => {
  const run = {
    dir: "/tmp/leveret-run-1", checkout: "/src/repo", home: "/tmp/leveret-run-1/home", docs: { node: "/docs/node" },
    socketPath: "/tmp/leveret-run-1/mcp.sock", harness: { cwd: "/run/leveret", home: "/run/leveret/home", socketPath: "/run/leveret/mcp.sock" },
    remove: async () => {},
  };
  const spec: ContainerSpec = {
    runtime: "docker", name: "leveret-abc", image: "leveret-harness:1", user: "1000:1000", run, packageDir: "/opt/pkg",
    mounts: [{ source: "/home/u/.codex/auth.json", target: "/run/leveret/home/.codex/auth.json" }],
  };

  it("runs the harness container without capabilities, read-only, with only the run's mounts", () => {
    expect(runArgs(spec)).toEqual([
      "run", "-d", "--rm", "--init", "--pull", "never", "--name", "leveret-abc",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", "1000:1000",
      "--read-only", "--tmpfs", "/tmp",
      "-v", "/tmp/leveret-run-1:/run/leveret:ro",
      "-v", "/src/repo:/run/leveret/project:ro",
      "-v", "/tmp/leveret-run-1/home:/run/leveret/home",
      "-v", "/docs/node:/run/leveret/docs/node:ro",
      "-v", "/opt/pkg:/opt/leveret:ro",
      "-v", "/home/u/.codex/auth.json:/run/leveret/home/.codex/auth.json",
      "leveret-harness:1", "sleep", "infinity",
    ]);
    expect(runArgs({ ...spec, runtime: "podman", keepId: true })).toContain("keep-id");
  });

  it("refuses a mount path containing ':'", () => {
    expect(() => runArgs({ ...spec, run: { ...run, checkout: "/src/a:b" } })).toThrow(/':'/);
  });

  it("locks the network from a helper that alone holds NET_ADMIN", () => {
    expect(netLockArgs(spec, ["203.0.113.5"])).toEqual([
      "run", "--rm", "--pull", "never", "--network", "container:leveret-abc",
      "--cap-drop", "ALL", "--cap-add", "NET_ADMIN", "--cap-add", "NET_RAW", "--security-opt", "no-new-privileges", "--user", "0:0",
      "leveret-harness:1", "sh", "/opt/net-lock.sh", "203.0.113.5",
    ]);
  });

  it("execs with variable names only, never their values, and keeps the image's PATH", () => {
    const env = { PATH: "/host/bin", HOME: "/run/leveret/home", ANTHROPIC_API_KEY: "sk-secret", LEVERET_MCP_TOKEN: "tok" };
    const { argv, env: clientEnv } = execArgs(spec, "claude", ["--print"], { cwd: "/run/leveret", env }, "/tmp/p.pid");
    expect(argv).toEqual([
      "exec", "-i", "--user", "1000:1000", "-w", "/run/leveret",
      "-e", "HOME=/run/leveret/home", "-e", "ANTHROPIC_API_KEY", "-e", "LEVERET_MCP_TOKEN",
      "leveret-abc", "sh", "-c", 'echo $$ > "$0" && exec "$@"', "/tmp/p.pid", "claude", "--print",
    ]);
    expect(argv.join(" ")).not.toMatch(/sk-secret|tok\b|\/host\/bin/);
    expect(clientEnv).toMatchObject({ ANTHROPIC_API_KEY: "sk-secret", LEVERET_MCP_TOKEN: "tok" });
    expect(clientEnv.PATH).toBe(process.env.PATH);
  });

  it("marks the container launcher as contained and the local one as not", () => {
    expect(containerLauncher(spec).contained).toBe(true);
    expect(localLauncher.contained).toBe(false);
  });
});
