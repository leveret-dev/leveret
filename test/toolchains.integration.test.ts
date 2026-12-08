import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { availableToolchains, LEVERET_IMAGE, LEVERET_PACKAGE_DIR, resolveSandbox, startContainer, TOOLS_VOLUME, type Container, type ContainerRuntime } from "../src/runner/container.js";
import { prepareRun, type RunDir } from "../src/runner/run-dir.js";

// Needs Docker or Podman, the harness image (`npm run container:build`), the built package (`npm run build`) and the
// tools volume (`leveret-serena install`); each toolchain's check runs only when the volume holds it.
function available(): { runtime?: ContainerRuntime; skip?: string } {
  let runtime: ContainerRuntime;
  try {
    runtime = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
  } catch (error) { return { skip: String(error) }; }
  if (!existsSync(join(LEVERET_PACKAGE_DIR, "dist/runner/mcp-stdio-proxy.js"))) return { skip: "Leveret is not built (npm run build)" };
  if (spawnSync(runtime, ["image", "inspect", LEVERET_IMAGE], { stdio: "ignore" }).status !== 0) return { skip: `${LEVERET_IMAGE} not built (npm run container:build)` };
  if (spawnSync(runtime, ["volume", "inspect", TOOLS_VOLUME], { stdio: "ignore" }).status !== 0) return { skip: `no ${TOOLS_VOLUME} volume (leveret-serena install)` };
  return { runtime };
}
const { runtime, skip } = available();
const toolchains = runtime ? await availableToolchains(runtime) : [];
if (skip) console.warn(`toolchain integration tests skipped: ${skip}`);
else console.warn(`toolchains in ${TOOLS_VOLUME}: ${toolchains.join(", ") || "none"}`);

let run: RunDir;
let container: Container;

/** Runs a shell command in the container as the harness user, from the harness's working directory. */
function sh(script: string): Promise<{ code: number | null; output: string }> {
  const child = container.launcher.spawn("sh", ["-c", script], { cwd: run.harness.cwd, env: { HOME: run.harness.home } });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => { output += d; });
  child.stderr.setEncoding("utf8").on("data", (d: string) => { output += d; });
  child.stdin.end();
  return new Promise((resolve) => child.on("close", (code) => resolve({ code, output })));
}

describe.skipIf(!runtime)("toolchains in a harness container", () => {
  beforeAll(async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-checkout-"));
    await chmod(checkout, 0o755);
    run = await prepareRun({ harness: "codex", checkout });
    container = await startContainer({ runtime: runtime!, harness: "codex", run });
  });

  afterAll(async () => {
    await container?.stop();
    await run?.remove();
  });

  it("mounts the tools volume read-only", async () => {
    const result = await sh("touch /lsp/leveret-write-test || touch /lsp/bin/leveret-write-test || mkdir /lsp/toolchains/leveret-write-test");
    expect(result.code, result.output).not.toBe(0);
    expect(result.output).toMatch(/Read-only file system/);
  });

  it.skipIf(!toolchains.includes("python"))("runs python3, and builds a virtual environment under /tmp", async () => {
    const result = await sh("python3 -c 'print(1)' && python3 -m venv /tmp/venv && /tmp/venv/bin/python -c 'import sys; print(sys.version_info[:2])' && uv --version");
    expect(result.code, result.output).toBe(0);
    expect(result.output).toMatch(/^1\n\(3, 13\)\nuv /);
  });

  it.skipIf(!toolchains.includes("go"))("keeps the toolchains on PATH in a login shell", async () => {
    const result = await sh("bash -lc 'command -v go'");
    expect(result.output.trim()).toBe("/lsp/toolchains/go/bin/go");
  });

  it.skipIf(!toolchains.includes("java"))("runs java", async () => {
    const result = await sh("java -version");
    expect(result.code, result.output).toBe(0);
    expect(result.output).toMatch(/version "21/);
  });

  it.skipIf(!toolchains.includes("go"))("runs go, and go test from /tmp", async () => {
    const result = await sh(`go version && mkdir -p /tmp/m && cd /tmp/m && printf 'module m\\n\\ngo 1.22\\n' > go.mod
printf 'package m\\n\\nimport "testing"\\n\\nfunc TestOne(t *testing.T) {}\\n' > m_test.go && go test ./...`);
    expect(result.code, result.output).toBe(0);
    expect(result.output).toMatch(/^go version go1\.[\s\S]*ok\s+m\s/);
  });
});
