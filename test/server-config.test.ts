import { LENS_NAMES } from "../src/runner/lenses.js";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIG_VARIABLES, configReloader, loadServerConfig, routingOverlay } from "../src/app/config.js";
import { checkEffortCap, loadModelRouting } from "../src/runner/experiment.js";

// #137: one host-owned file for the server and runner settings, applied over the environment.

let dir: string;
let path: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "leveret-config-")); path = join(dir, "config.yml"); });
afterEach(async () => { vi.unstubAllEnvs(); await rm(dir, { recursive: true, force: true }); });
const load = async (yaml: string, env: NodeJS.ProcessEnv = {}) => { await writeFile(path, yaml); return loadServerConfig(path, env); };

describe("loadServerConfig", () => {
  it("treats a missing file as no configuration", async () => {
    expect(await loadServerConfig(path, {})).toEqual({ path, sha256: null, env: {}, routing: null });
  });

  it("maps each setting onto the variable the App and runner read", async () => {
    // the named runtime must be on PATH: a stand-in keeps the test off the host's container runtimes
    await mkdir(join(dir, "bin"));
    await writeFile(join(dir, "bin", "docker"), "#!/bin/sh\n");
    await chmod(join(dir, "bin", "docker"), 0o755);
    vi.stubEnv("PATH", join(dir, "bin"));
    const loaded = await load(`
schema: leveret.server-config/v1
server: { port: 8090, publicUrl: https://leveret.example.test }
runner:
  command: node /opt/leveret/dist/runner/runner.js
  timeout: 100m
  phaseMaxTime: 30m
  containerRuntime: docker
  containerMemory: 8g
  containerCpus: 2
  requireIndexes: false
review:
  harness: codex
  model: gpt-6.2-sol
  effort: medium
  maxEffort: medium
  discovery: { mode: specialized/v1, scheduler: bounded-concurrent/v1, concurrency: 3 }
  web: on
  webAgents: { correctness: off, verifier: on }
  cache: true
`);
    expect(loaded.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(loaded.routing).toBeNull();
    expect(loaded.env).toEqual({
      PORT: "8090",
      LEVERET_PUBLIC_URL: "https://leveret.example.test",
      LEVERET_RUNNER: "node /opt/leveret/dist/runner/runner.js",
      LEVERET_RUNNER_TIMEOUT_MS: String(100 * 60_000),
      LEVERET_RUNNER_MAX_TIME: "30m",
      LEVERET_CONTAINER_RUNTIME: "docker",
      LEVERET_CONTAINER_MEMORY: "8g",
      LEVERET_CONTAINER_CPUS: "2",
      LEVERET_REQUIRE_INDEXES: "0",
      LEVERET_RUNNER_HARNESS: "codex",
      LEVERET_RUNNER_MODEL: "gpt-6.2-sol",
      LEVERET_RUNNER_EFFORT: "medium",
      LEVERET_MAX_EFFORT: "medium",
      LEVERET_DISCOVERY_MODE: "specialized/v1",
      LEVERET_DISCOVERY_SCHEDULER: "bounded-concurrent/v1",
      LEVERET_DISCOVERY_CONCURRENCY: "3",
      LEVERET_WEB: "on",
      LEVERET_WEB_AGENTS: "correctness=off,verifier=on",
      LEVERET_CACHE: "1",
    });
  });

  it("fills unrouted phases with the default route", async () => {
    const loaded = await load(`
schema: leveret.server-config/v1
review:
  harness: codex
  model: gpt-6.2-sol
  effort: medium
  discovery: { mode: specialized/v1 }
  routes:
    verifier: { harness: claude, model: claude-opus-5-5, effort: high }
`);
    expect(loaded.routing?.routes).toEqual({
        correctness: { harness: "codex", model: "gpt-6.2-sol", effort: "medium" },
        "test-honesty": { harness: "codex", model: "gpt-6.2-sol", effort: "medium" },
        "contract-operability": { harness: "codex", model: "gpt-6.2-sol", effort: "medium" },
        verifier: { harness: "claude", model: "claude-opus-5-5", effort: "high" },
    });
    // the runner accepts the file the App hands it, under the digest it is handed
    const handed = await routingOverlay(loaded, dir);
    const fallback = { harness: "codex" as const, model: "gpt-6.2-sol", effort: "medium" as const };
    const routing = await loadModelRouting(process.cwd(), handed.LEVERET_MODEL_ROUTING, handed.LEVERET_MODEL_ROUTING_SHA256, fallback);
    expect(routing.routes).toMatchObject(loaded.routing!.routes);
    // a lens without a route runs on the runner's default route, the same as the file's default
    expect(routing.routes.security).toEqual(fallback);
  });

  it("routes each lens and sets its web access, and caps the concurrent lenses", async () => {
    const loaded = await load(`
schema: leveret.server-config/v1
review:
  harness: codex
  model: gpt-6.2-sol
  effort: medium
  discovery: { mode: lenses/v1, concurrency: 8 }
  webAgents: { external-contracts: on, security: off }
  routes:
    security: { harness: claude, model: claude-opus-5-5, effort: high }
    select: { harness: claude, model: haiku, effort: low }
    prewalk: { harness: claude, model: haiku, effort: low }
`);
    expect(loaded.env).toMatchObject({ LEVERET_DISCOVERY_MODE: "lenses/v1", LEVERET_DISCOVERY_CONCURRENCY: "8", LEVERET_WEB_AGENTS: "external-contracts=on,security=off" });
    expect(loaded.routing?.routes.security).toEqual({ harness: "claude", model: "claude-opus-5-5", effort: "high" });
    // a lens without a route is left to the runner's default, so a file that routes no lens keeps its digest
    expect(loaded.routing?.routes).not.toHaveProperty("cleanup");
    await expect(load("schema: leveret.server-config/v1\nreview: { discovery: { mode: lenses/v1, concurrency: 17 } }\n")).rejects.toThrow("from 1 through 16");
    // selection and the pre-walk scouts have routes of their own, held to the maximum effort like any other
    const steps = await load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  routes: { select: { harness: codex, model: luna, effort: low }, prewalk: { harness: claude, model: haiku, effort: low } }\n");
    expect(steps.routing?.routes).toMatchObject({ select: { harness: "codex", model: "luna", effort: "low" }, prewalk: { harness: "claude", model: "haiku", effort: "low" } });
    await expect(load("schema: leveret.server-config/v1\nreview:\n  effort: low\n  maxEffort: medium\n  discovery: { mode: lenses/v1 }\n  routes: { select: { harness: codex, model: luna, effort: low }, prewalk: { harness: claude, model: haiku, effort: high } }\n")).rejects.toThrow("prewalk effort high is above the host's maximum effort medium");
    // without step routes, the steps take the harness's small model; a harness with none loads only when they are routed
    await expect(load("schema: leveret.server-config/v1\nreview:\n  harness: claude\n  model: claude-opus-5-5\n  discovery: { mode: lenses/v1 }\n")).resolves.toBeDefined();
    await expect(load("schema: leveret.server-config/v1\nreview:\n  harness: codex\n  discovery: { mode: lenses/v1 }\n  routes: { select: { harness: codex, model: luna, effort: low } }\n")).rejects.toThrow("lenses/v1 needs review.routes for prewalk: codex has no small model");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  routes: { no-such-lens: { harness: codex, model: m, effort: low } }\n")).rejects.toThrow(/no-such-lens/);
    // a lens on Antigravity needs the web, as any agent there does; a lens that does not run in the mode is not held to it
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  webAgents: { security: off }\n  routes: { security: { harness: antigravity, model: m, effort: high }, select: { harness: claude, model: haiku, effort: low }, prewalk: { harness: claude, model: haiku, effort: low } }\n")).rejects.toThrow("security runs on antigravity");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  webAgents: { security: off }\n  routes: { security: { harness: antigravity, model: m, effort: high } }\n")).resolves.toBeDefined();
  });

  it("refuses a setting the environment also makes", async () => {
    await expect(load("schema: leveret.server-config/v1\nreview: { effort: low }\n", { LEVERET_RUNNER_EFFORT: "medium" }))
      .rejects.toThrow("both set LEVERET_RUNNER_EFFORT: keep one");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { harness: codex, model: m, effort: low } }\n", { LEVERET_MODEL_ROUTING: "/x.json" }))
      .rejects.toThrow("both set LEVERET_MODEL_ROUTING");
  });

  it("refuses unknown keys and values the runner would refuse", async () => {
    await expect(load("schema: leveret.server-config/v1\nreview: { efort: low }\n")).rejects.toThrow(/efort/);
    await expect(load("schema: leveret.server-config/v1\nreview: { discovery: { scheduler: fastest/v9 } }\n")).rejects.toThrow("invalid discovery scheduler");
    await expect(load("schema: leveret.server-config/v1\nreview: { harness: claude, effort: minimal }\n")).rejects.toThrow("claude takes effort");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  routes: { verifier: { harness: codex, model: m, effort: low } }\n")).rejects.toThrow("needs review.discovery.mode specialized/v1 or lenses/v1");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { harness: claude, model: m, effort: minimal } }\n")).rejects.toThrow("review.routes.verifier: claude takes effort");
    await expect(load("schema: leveret.server-config/v1\nrunner: { timeout: 0m }\n")).rejects.toThrow(/timeout/);
    await expect(load("schema: leveret.server-config/v1\nrunner: { command: '  ' }\n")).rejects.toThrow(/command/);
    await expect(load("schema: leveret.server-config/v1\nrunner: { containerRuntime: dokcer }\n")).rejects.toThrow(/dokcer|docker/);
    await expect(load("schema: leveret.server-config/v1\nreview: { harness: antigravity, model: m, effort: high, web: off }\n")).rejects.toThrow("cannot run without web access");
    await expect(load("schema: leveret.server-config/v1\nreview: { bad: [\n")).rejects.toThrow(path);
  });

  it("holds every phase to the maximum effort, from the file or the environment", async () => {
    await expect(load("schema: leveret.server-config/v1\nreview: { harness: codex, model: gpt-6.2-sol, effort: high, maxEffort: medium }\n"))
      .rejects.toThrow("effort high is above the host's maximum effort medium");
    await expect(load(`
schema: leveret.server-config/v1
review:
  harness: codex
  model: gpt-6.2-sol
  effort: low
  maxEffort: medium
  discovery: { mode: specialized/v1 }
  routes: { verifier: { harness: codex, model: gpt-6.2-sol, effort: xhigh } }
`)).rejects.toThrow("verifier effort xhigh is above the host's maximum effort medium");
    // only the agents the mode runs: lenses left on the default route do not hold back a review whose legs are all routed
    const leg = "{ harness: codex, model: gpt-6.2-sol, effort: medium }";
    await expect(load(`schema: leveret.server-config/v1\nreview:\n  harness: codex\n  model: gpt-6.2-sol\n  effort: high\n  maxEffort: medium\n  discovery: { mode: specialized/v1 }\n  routes: { correctness: ${leg}, test-honesty: ${leg}, contract-operability: ${leg}, verifier: ${leg} }\n`)).resolves.toBeDefined();
    // in lens mode the legs other than the verifier never run: their default route is not held to the cap
    const lensRoutes = [...LENS_NAMES, "select", "prewalk", "verifier"].map((agent) => `${agent}: ${leg}`).join(", ");
    await expect(load(`schema: leveret.server-config/v1\nreview:\n  harness: codex\n  model: gpt-6.2-sol\n  effort: high\n  maxEffort: medium\n  discovery: { mode: lenses/v1 }\n  routes: { ${lensRoutes} }\n`)).resolves.toBeDefined();
    await expect(load("schema: leveret.server-config/v1\nreview: { maxEffort: low }\n", { LEVERET_RUNNER_EFFORT: "medium", LEVERET_RUNNER_MODEL: "m" }))
      .rejects.toThrow("above the host's maximum effort low");
    // a routing file from the environment holds its own routes, checked by the runner at each review
    await expect(load("schema: leveret.server-config/v1\nreview: { maxEffort: low }\n", { LEVERET_RUNNER_EFFORT: "medium", LEVERET_RUNNER_MODEL: "m", LEVERET_MODEL_ROUTING: "/r.json" }))
      .resolves.toMatchObject({ env: { LEVERET_MAX_EFFORT: "low" } });
    // and so does its harness choice, which the runner holds to the web policy at each review
    await expect(load("schema: leveret.server-config/v1\nreview: { web: off, discovery: { mode: specialized/v1 } }\n", { LEVERET_RUNNER_HARNESS: "antigravity", LEVERET_RUNNER_MODEL: "m", LEVERET_MODEL_ROUTING: "/r.json" }))
      .resolves.toMatchObject({ env: { LEVERET_WEB: "off" } });
  });

  it("lists every variable the file can set", () => {
    expect(CONFIG_VARIABLES).toEqual(expect.arrayContaining(["PORT", "LEVERET_RUNNER_EFFORT", "LEVERET_MAX_EFFORT", "LEVERET_CACHE"]));
  });
});

describe("checkEffortCap", () => {
  it("passes routes at or below the cap and names the first above it", () => {
    const route = (effort: "low" | "medium" | "high") => ({ harness: "codex" as const, model: "m", effort });
    expect(() => checkEffortCap({ a: route("low"), b: route("medium") }, "medium")).not.toThrow();
    expect(() => checkEffortCap({ a: route("high") }, undefined)).not.toThrow();
    expect(() => checkEffortCap({ b: route("high") }, "medium")).toThrow("b effort high is above");
    expect(() => checkEffortCap({}, "extreme")).toThrow("LEVERET_MAX_EFFORT must be one of");
    expect(() => checkEffortCap({}, "")).toThrow("LEVERET_MAX_EFFORT must be one of");
  });
});

describe("configReloader", () => {
  it("applies an edit on reload, and keeps the last good configuration when an edit does not load", async () => {
    const events: string[] = [];
    const reloader = configReloader(path, {}, {
      loaded: (next) => events.push(`loaded ${next.env.LEVERET_RUNNER_EFFORT}`),
      rejected: (error, kept) => events.push(`rejected (${String(error).includes("efort")}) kept ${kept.env.LEVERET_RUNNER_EFFORT}`),
    });
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: low }\n");
    expect((await reloader.start()).env.LEVERET_RUNNER_EFFORT).toBe("low");
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: medium }\n");
    expect((await reloader.reload()).env.LEVERET_RUNNER_EFFORT).toBe("medium");
    expect((await reloader.reload()).env.LEVERET_RUNNER_EFFORT).toBe("medium");
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { efort: high }\n");
    expect((await reloader.reload()).env.LEVERET_RUNNER_EFFORT).toBe("medium");
    expect(reloader.current.env.LEVERET_RUNNER_EFFORT).toBe("medium");
    expect(events).toEqual(["loaded medium", "rejected (true) kept medium"]);
  });

  it("keeps the last good configuration when the file goes away", async () => {
    const rejected: string[] = [];
    const reloader = configReloader(path, {}, { loaded: () => {}, rejected: (error) => rejected.push(String(error)) });
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: low }\n");
    await reloader.start();
    await rm(path);
    expect((await reloader.reload()).env.LEVERET_RUNNER_EFFORT).toBe("low");
    expect(rejected).toEqual([expect.stringContaining("is missing")]);
  });

  it("applies reloads in the order they were asked for, however long each read takes", async () => {
    // the first read is the slow one: run side by side, it would land last and put the older file back
    const reads = [200, 0];
    const config = (effort: string, sha256: string) => ({ path, sha256, env: { LEVERET_RUNNER_EFFORT: effort }, routing: null });
    const slowFirst = async () => {
      const [delay, effort] = reads.length === 2 ? [reads.shift()!, "low"] : [reads.shift()!, "high"];
      await new Promise((resolve) => setTimeout(resolve, delay));
      return config(effort, effort === "low" ? "a".repeat(64) : "b".repeat(64));
    };
    const reloader = configReloader(path, {}, { loaded: () => {}, rejected: () => {} }, slowFirst);
    await Promise.all([reloader.reload(), reloader.reload()]);
    expect(reloader.current.env.LEVERET_RUNNER_EFFORT).toBe("high");
  });

  it("keeps reloading after a reload failed outright", async () => {
    let fail = true;
    const reloader = configReloader(path, {}, {
      loaded: () => {},
      rejected: () => { if (fail) { fail = false; throw new Error("log write failed"); } },
    });
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { efort: high }\n");
    await expect(reloader.reload()).rejects.toThrow("log write failed");
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: high }\n");
    expect((await reloader.reload()).env.LEVERET_RUNNER_EFFORT).toBe("high");
  });

  it("refuses to start on a file that does not load", async () => {
    await writeFile(path, "schema: leveret.server-config/v2\n");
    await expect(configReloader(path, {}, { loaded: () => {}, rejected: () => {} }).start()).rejects.toThrow(path);
  });
});
