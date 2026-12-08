import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { configReloader, loadServerConfig } from "../src/app/config.js";
import { checkEffortCap } from "../src/runner/experiment.js";

// #137: one host-owned file for the server and runner settings, applied over the environment.

let dir: string;
let path: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "leveret-config-")); path = join(dir, "config.yml"); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });
const load = async (yaml: string, env: NodeJS.ProcessEnv = {}) => { await writeFile(path, yaml); return loadServerConfig(path, env); };

describe("loadServerConfig", () => {
  it("treats a missing file as no configuration", async () => {
    expect(await loadServerConfig(path, {})).toEqual({ path, sha256: null, config: null, env: {}, routing: null });
  });

  it("maps each setting onto the variable the App and runner read", async () => {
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
    expect(loaded.routing).toEqual({
      schema: "leveret.model-routing/v2",
      mode: "routed",
      routes: {
        correctness: { harness: "codex", model: "gpt-6.2-sol", effort: "medium" },
        "test-honesty": { harness: "codex", model: "gpt-6.2-sol", effort: "medium" },
        "contract-operability": { harness: "codex", model: "gpt-6.2-sol", effort: "medium" },
        verifier: { harness: "claude", model: "claude-opus-5-5", effort: "high" },
      },
    });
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
    await expect(load("schema: leveret.server-config/v1\nreview:\n  routes: { verifier: { harness: codex, model: m, effort: low } }\n")).rejects.toThrow("needs review.discovery.mode specialized/v1");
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
    await expect(load("schema: leveret.server-config/v1\nreview: { maxEffort: low }\n", { LEVERET_RUNNER_EFFORT: "medium", LEVERET_RUNNER_MODEL: "m" }))
      .rejects.toThrow("above the host's maximum effort low");
  });
});

describe("checkEffortCap", () => {
  it("passes routes at or below the cap and names the first above it", () => {
    const route = (effort: "low" | "medium" | "high") => ({ harness: "codex" as const, model: "m", effort });
    expect(() => checkEffortCap({ a: route("low"), b: route("medium") }, "medium")).not.toThrow();
    expect(() => checkEffortCap({ a: route("high") }, undefined)).not.toThrow();
    expect(() => checkEffortCap({ b: route("high") }, "medium")).toThrow("b effort high is above");
    expect(() => checkEffortCap({}, "extreme")).toThrow("LEVERET_MAX_EFFORT must be one of");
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

  it("refuses to start on a file that does not load", async () => {
    await writeFile(path, "schema: leveret.server-config/v2\n");
    await expect(configReloader(path, {}, { loaded: () => {}, rejected: () => {} }).start()).rejects.toThrow(path);
  });
});
