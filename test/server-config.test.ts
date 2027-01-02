import { LENS_NAMES } from "../src/runner/lenses.js";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PRICES } from "../src/app/prices.js";
import { CONFIG_VARIABLES, configReloader, dashboardSessionDays, loadServerConfig, routingOverlay, runnerArgv } from "../src/app/config.js";
import { loadProfile } from "../src/profile.js";
import { effortCap, loadModelRouting } from "../src/runner/experiment.js";

// #137: one host-owned file for the server and runner settings, applied over the environment.

let dir: string;
let path: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "leveret-config-")); path = join(dir, "config.yml"); });
afterEach(async () => { vi.unstubAllEnvs(); await rm(dir, { recursive: true, force: true }); });
const load = async (yaml: string, env: NodeJS.ProcessEnv = {}) => { await writeFile(path, yaml); return loadServerConfig(path, env); };

describe("loadServerConfig", () => {
  it("treats a missing file as no configuration", async () => {
    expect(await loadServerConfig(path, {})).toEqual({ path, sha256: null, env: {}, route: {}, routing: null, autoReview: true, historyDays: 30, prices: DEFAULT_PRICES, local: null });
    // without a file, the environment alone must still pass the checks a review makes
    await expect(loadServerConfig(path, { LEVERET_DISCOVERY_MODE: "lenses/v1", LEVERET_DISCOVERY_CONCURRENCY: "9" })).rejects.toThrow("removed for lenses/v1");
  });

  it("validates custom Codex routes while loading the App configuration", async () => {
    const env = { LEVERET_CODEX_BASE_URL: "https://gateway.example/v1", GATEWAY_KEY: "test-key" };
    await expect(loadServerConfig(path, env)).rejects.toThrow("requires an explicit Codex model");
    await expect(loadServerConfig(path, { LEVERET_CODEX_BASE_URL: "invalid" })).rejects.toThrow("must be an HTTP(S) base URL");
    const config = (member: string, accountVariable = "LEVERET_CODEX_API_KEY") => `
schema: leveret.server-config/v1
review:
  harness: grok
  discovery: { mode: single }
  routes:
    verifier: { strategy: failover, routes: [{ harness: codex, effort: medium${member} }] }
accounts:
  named: { harness: codex, variable: ${accountVariable}, env: GATEWAY_KEY }
`;
    await expect(load(config(""), env)).rejects.toThrow("requires an explicit Codex model");
    await expect(load(config(", model: vendor/model, account: named", "OPENAI_API_KEY"), env)).rejects.toThrow("requires variable: LEVERET_CODEX_API_KEY");
    await expect(load(config(", model: vendor/model, account: named"), { GATEWAY_KEY: "test-key" })).rejects.toThrow("requires LEVERET_CODEX_BASE_URL");
    await expect(load(config(", model: vendor/model, account: named"), { ...env, LEVERET_CODEX_BASE_URL: "http://gateway.example/v1" })).rejects.toThrow("requires an HTTPS endpoint");
    expect((await load(config(", model: vendor/model, account: named"), env)).routing).not.toBeNull();
  });

  it("defaults to automatic reviews and accepts an explicit opt-out", async () => {
    const schema = "schema: leveret.server-config/v1\n";
    expect((await load(schema)).autoReview).toBe(true);
    expect((await load(`${schema}review: { auto: false }\n`)).autoReview).toBe(false);
    expect((await load(`${schema}review: { auto: true }\n`)).autoReview).toBe(true);
    await expect(load(`${schema}review: { auto: \"true\" }\n`)).rejects.toThrow("review.auto");
  });

  it("reads how long a dashboard session lasts, in whole days, without the App's checks", async () => {
    const schema = "schema: leveret.server-config/v1\n";
    const days = async (body: string) => {
      await writeFile(path, body);
      return dashboardSessionDays(path);
    };
    expect(await dashboardSessionDays(join(dir, "missing.yml"))).toBeUndefined();
    expect(await days(schema)).toBeUndefined();
    // an account whose variable only the App's environment sets: the App's loader refuses it, the dashboard does not care
    const app = `${schema}accounts: { claude: { env: LEVERET_TEST_UNSET_SECRET } }\n`;
    await expect(load(app)).rejects.toThrow();
    expect(await days(`${app}dashboard: { sessionDays: 3 }\n`)).toBe(3);
    await expect(days(`${schema}dashboard: { sessionDays: 0 }\n`)).rejects.toThrow("sessionDays");
    expect((await load(`${schema}dashboard: { sessionDays: 3 }\n`)).autoReview).toBe(true);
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
  accountConcurrency: 6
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
      LEVERET_MAX_EFFORT: "medium",
      LEVERET_DISCOVERY_MODE: "specialized/v1",
      LEVERET_DISCOVERY_SCHEDULER: "bounded-concurrent/v1",
      LEVERET_DISCOVERY_CONCURRENCY: "3",
      LEVERET_ACCOUNT_CONCURRENCY: "6",
      LEVERET_WEB: "on",
      LEVERET_WEB_AGENTS: "correctness=off,verifier=on",
      LEVERET_CACHE: "1",
    });
    // the default route reaches the runner as its flags, never as variables
    expect(loaded.route).toEqual({ harness: "codex", model: "gpt-6.2-sol", effort: "medium" });
    expect(runnerArgv("node /opt/leveret/dist/runner/runner.js", loaded)).toEqual(["node", "/opt/leveret/dist/runner/runner.js", "--harness", "codex", "--model", "gpt-6.2-sol", "--effort", "medium"]);
  });

  it("hands the runner only the route settings the file makes: no model leaves the harness its own default", async () => {
    const loaded = await load("schema: leveret.server-config/v1\nreview: { harness: claude }\n");
    expect(runnerArgv("runner", loaded)).toEqual(["runner", "--harness", "claude"]);
    expect(runnerArgv("runner", await load("schema: leveret.server-config/v1\n"))).toEqual(["runner"]);
    // a route without a model is a route on the harness's default
    const routed = await load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { strategy: failover, routes: [{ harness: claude, effort: high }] } }\n");
    expect(routed.routing?.routes.verifier).toEqual({ strategy: "failover", routes: [{ harness: "claude", effort: "high" }] });
    expect(routed.routing?.routes.correctness).toEqual({ strategy: "failover", routes: [{ harness: "codex", effort: "medium" }] });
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
    verifier: { strategy: failover, routes: [{ harness: claude, model: claude-opus-5-5, effort: high }] }
`);
    const fallback = { strategy: "failover", routes: [{ harness: "codex", model: "gpt-6.2-sol", effort: "medium" }] };
    expect(loaded.routing?.routes).toEqual({
        correctness: fallback,
        "test-honesty": fallback,
        "contract-operability": fallback,
        verifier: { strategy: "failover", routes: [{ harness: "claude", model: "claude-opus-5-5", effort: "high" }] },
    });
    // the runner accepts the file the App hands it, under the digest it is handed
    const handed = await routingOverlay(loaded, dir);
    const defaults = { harness: "codex" as const, model: "gpt-6.2-sol", effort: "medium" as const };
    const routing = await loadModelRouting(process.cwd(), handed.LEVERET_MODEL_ROUTING, handed.LEVERET_MODEL_ROUTING_SHA256, defaults);
    expect(routing.pools).toMatchObject(loaded.routing!.routes);
    // a lens without a route runs on the runner's default route, the same as the file's default
    expect(routing.pools.security).toEqual({ strategy: "failover", routes: [defaults] });
  });

  it("routes each lens and sets its web access, and refuses a cap on the concurrent lenses", async () => {
    const loaded = await load(`
schema: leveret.server-config/v1
review:
  harness: codex
  model: gpt-6.2-sol
  effort: medium
  discovery: { mode: lenses/v1 }
  webAgents: { contracts: on, security: off }
  routes:
    security: { strategy: failover, routes: [{ harness: claude, model: claude-opus-5-5, effort: high }] }
    select: { strategy: failover, routes: [{ harness: claude, model: haiku, effort: low }] }
`);
    expect(loaded.env).toMatchObject({ LEVERET_DISCOVERY_MODE: "lenses/v1", LEVERET_WEB_AGENTS: "contracts=on,security=off" });
    expect(loaded.routing?.routes.security).toEqual({ strategy: "failover", routes: [{ harness: "claude", model: "claude-opus-5-5", effort: "high" }] });
    // a lens without a route is left to the runner's default, so a file that routes no lens keeps its digest
    expect(loaded.routing?.routes).not.toHaveProperty("architecture");
    await expect(load("schema: leveret.server-config/v1\nreview: { discovery: { mode: specialized/v1, scheduler: bounded-concurrent/v1, concurrency: 17 } }\n")).rejects.toThrow("from 1 through 16");
    // a lens merged into another fails with its successor's name, in web settings and routes alike
    await expect(load("schema: leveret.server-config/v1\nreview: { webAgents: { local-logic: off } }\n")).rejects.toThrow("unknown agent local-logic (merged into failure-paths)");
    await expect(load("schema: leveret.server-config/v1\nreview: { routes: { sibling-parity: { strategy: failover, routes: [{ harness: codex }] } } }\n")).rejects.toThrow("unknown agent sibling-parity (merged into architecture)");
    // lens discovery has no per-review cap: a file or environment that still sets one fails to load
    await expect(load("schema: leveret.server-config/v1\nreview: { discovery: { mode: lenses/v1, concurrency: 8 } }\n")).rejects.toThrow("(review.discovery.concurrency) was removed for lenses/v1");
    await expect(load("schema: leveret.server-config/v1\nreview: { discovery: { mode: lenses/v1 } }\n", { LEVERET_DISCOVERY_CONCURRENCY: "8" })).rejects.toThrow("LEVERET_DISCOVERY_CONCURRENCY");
    for (const value of ["0", "1.5", "many"]) await expect(load(`schema: leveret.server-config/v1\nreview: { accountConcurrency: ${value} }\n`)).rejects.toThrow("accountConcurrency");
    // selection has a pool of its own
    const steps = await load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  routes: { select: { strategy: failover, routes: [{ harness: codex, model: luna, effort: low }] } }\n");
    expect(steps.routing?.routes).toMatchObject({ select: { strategy: "failover", routes: [{ harness: "codex", model: "luna", effort: "low" }] } });
    await expect(load("schema: leveret.server-config/v1\nreview:\n  effort: low\n  maxEffort: medium\n  discovery: { mode: lenses/v1 }\n  routes: { select: { strategy: failover, routes: [{ harness: claude, model: haiku, effort: low }, { harness: claude, model: haiku, effort: high }] } }\n")).resolves.toBeDefined();
    // without a pool, selection takes the harness's small model; a harness with none loads only when it is routed
    await expect(load("schema: leveret.server-config/v1\nreview:\n  harness: claude\n  model: claude-opus-5-5\n  discovery: { mode: lenses/v1 }\n")).resolves.toBeDefined();
    await expect(load("schema: leveret.server-config/v1\nreview:\n  harness: grok\n  discovery: { mode: lenses/v1 }\n")).rejects.toThrow("lenses/v1 needs review.routes for select: grok has no small model");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  routes: { no-such-lens: { strategy: failover, routes: [{ harness: codex, model: m, effort: low }] } }\n")).rejects.toThrow(/no-such-lens/);
    // a bare route is not a pool, for a lens or a step as for any other phase
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  routes: { select: { harness: codex, model: luna, effort: low } }\n")).rejects.toThrow(/strategy/);
    // a lens on Antigravity needs the web, as any agent there does; a lens that does not run in the mode is not held to it
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  webAgents: { security: off }\n  routes: { security: { strategy: failover, routes: [{ harness: antigravity, model: m, effort: high }] }, select: { strategy: failover, routes: [{ harness: claude, model: haiku, effort: low }] } }\n")).rejects.toThrow("security runs on antigravity");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  webAgents: { security: off }\n  routes: { security: { strategy: failover, routes: [{ harness: antigravity, model: m, effort: high }] } }\n")).resolves.toBeDefined();
    // the merge and the probe take routes of their own, or else the verifier's route and web policy
    const merge = await load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  routes: { merge: { strategy: failover, routes: [{ harness: claude, model: haiku, effort: low }] } }\n");
    expect(merge.routing?.routes.merge).toEqual({ strategy: "failover", routes: [{ harness: "claude", model: "haiku", effort: "low" }] });
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  webAgents: { verifier: off }\n  routes: { probe: { strategy: failover, routes: [{ harness: antigravity, model: m, effort: high }] } }\n")).rejects.toThrow("probe runs on antigravity");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: lenses/v1 }\n  webAgents: { merge: off }\n  routes: { verifier: { strategy: failover, routes: [{ harness: antigravity, model: m, effort: high }] } }\n")).rejects.toThrow("merge runs on antigravity");
  });

  it("refuses a setting the environment also makes", async () => {
    await expect(load("schema: leveret.server-config/v1\nreview: { maxEffort: high }\n", { LEVERET_MAX_EFFORT: "medium" }))
      .rejects.toThrow("both set LEVERET_MAX_EFFORT: keep one");
  });

  it("refuses to start with a removed variable set, naming the key that replaced it, with or without a file", async () => {
    const removed = {
      LEVERET_RUNNER_HARNESS: "review.harness",
      LEVERET_RUNNER_MODEL: "review.model",
      LEVERET_RUNNER_EFFORT: "review.effort",
      LEVERET_MODEL_ROUTING: "review.routes",
      LEVERET_MODEL_ROUTING_SHA256: "review.routes",
    };
    for (const [name, key] of Object.entries(removed)) {
      await expect(loadServerConfig(path, { [name]: "x" })).rejects.toThrow(`${name} was removed: set ${key} in ${path} instead`);
      await expect(load("schema: leveret.server-config/v1\n", { [name]: "x" })).rejects.toThrow(`${name} was removed`);
    }
    expect(CONFIG_VARIABLES).not.toEqual(expect.arrayContaining(["LEVERET_RUNNER_HARNESS"]));
  });

  it("refuses an unknown Codex, Claude or Grok driver at startup, with or without a file", async () => {
    await expect(loadServerConfig(path, { LEVERET_CODEX_DRIVER: "appserver" })).rejects.toThrow("LEVERET_CODEX_DRIVER must be exec or app-server");
    await expect(load("schema: leveret.server-config/v1\n", { LEVERET_CODEX_DRIVER: "appserver" })).rejects.toThrow("LEVERET_CODEX_DRIVER must be exec or app-server");
    await expect(loadServerConfig(path, { LEVERET_CLAUDE_DRIVER: "sdk" })).rejects.toThrow("LEVERET_CLAUDE_DRIVER must be print or stream");
    await expect(load("schema: leveret.server-config/v1\n", { LEVERET_GROK_DRIVER: "ACP" })).rejects.toThrow("LEVERET_GROK_DRIVER must be print or acp");
  });

  it("refuses route flags in the runner command, from the file or the environment: the file names the route", async () => {
    await expect(load("schema: leveret.server-config/v1\nrunner: { command: node runner.js --model=gpt-x }\n")).rejects.toThrow("the runner command sets --model: set review.model in the file instead");
    await expect(load("schema: leveret.server-config/v1\n", { LEVERET_RUNNER: "node runner.js --harness claude" })).rejects.toThrow("sets --harness: set review.harness");
    // without a file as well
    await expect(loadServerConfig(join(dir, "missing.yml"), { LEVERET_RUNNER: "node runner.js --effort low" })).rejects.toThrow("sets --effort: set review.effort");
    await expect(load("schema: leveret.server-config/v1\n", { LEVERET_RUNNER: "node runner.js --max-time 20m --docs node=/d" })).resolves.toBeDefined();
  });

  it("refuses discovery flags in the runner command: they would beat review.discovery, and lenses/v1 refuses two at each review", async () => {
    const lenses = "schema: leveret.server-config/v1\nreview: { discovery: { mode: lenses/v1 } }\n";
    await expect(load(lenses, { LEVERET_RUNNER: "node runner.js --discovery-concurrency 4" })).rejects.toThrow("the runner command sets --discovery-concurrency: set review.discovery.concurrency in the file instead");
    await expect(load(lenses, { LEVERET_RUNNER: "node runner.js --discovery-scheduler=serial/v1" })).rejects.toThrow("sets --discovery-scheduler: set review.discovery.scheduler");
    await expect(loadServerConfig(join(dir, "missing.yml"), { LEVERET_RUNNER: "node runner.js --discovery-mode lenses/v1" })).rejects.toThrow("sets --discovery-mode: set review.discovery.mode");
  });

  it("lays the file's model prices over the shipped ones, per model, and refuses a price without every field", async () => {
    const schema = "schema: leveret.server-config/v1\n";
    const { prices } = await load(`${schema}prices:\n  claude-opus-5-5: { input: 3, cacheRead: 0.1, cacheWrite: 6, output: 15 }\n  my-model: { input: 1, cacheRead: 0.1, cacheWrite: 1, output: 2, longContext: { above: 200000, input: 2, cacheRead: 0.2, cacheWrite: 2, output: 4 } }\n`);
    expect(prices["claude-opus-5-5"]).toEqual({ input: 3, cacheRead: 0.1, cacheWrite: 6, output: 15 });
    expect(prices["my-model"]?.longContext?.above).toBe(200000);
    expect(prices["gpt-6.2-sol"]).toEqual(DEFAULT_PRICES["gpt-6.2-sol"]);
    await expect(load(`${schema}prices: { m: { input: 1, output: 2 } }\n`)).rejects.toThrow(/cacheRead/);
    await expect(load(`${schema}prices: { m: { input: -1, cacheRead: 0, cacheWrite: 0, output: 2 } }\n`)).rejects.toThrow(/input/);
  });

  it("refuses unknown keys and values the runner would refuse", async () => {
    await expect(load("schema: leveret.server-config/v1\nreview: { efort: low }\n")).rejects.toThrow(/efort/);
    await expect(load("schema: leveret.server-config/v1\nreview: { discovery: { scheduler: fastest/v9 } }\n")).rejects.toThrow("invalid discovery scheduler");
    await expect(load("schema: leveret.server-config/v1\nreview: { effort: extreme }\n")).rejects.toThrow(/extreme|effort/);
    // a level the harness does not take loads: the runner maps it to the nearest one it does
    await expect(load("schema: leveret.server-config/v1\nreview: { harness: claude, effort: minimal }\n")).resolves.toBeDefined();
    await expect(load("schema: leveret.server-config/v1\nreview:\n  routes: { correctness: { strategy: failover, routes: [{ harness: codex, model: m, effort: low }] } }\n")).rejects.toThrow("needs review.discovery.mode specialized/v1 or lenses/v1");
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { strategy: failover, routes: [{ harness: claude, model: m, effort: minimal }] } }\n")).resolves.toBeDefined();
    // no single-route shorthand, no empty pool, no other strategy
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { harness: codex, model: m, effort: low } }\n")).rejects.toThrow(/strategy/);
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { strategy: failover, routes: [] } }\n")).rejects.toThrow(/routes/);
    await expect(load("schema: leveret.server-config/v1\nreview:\n  discovery: { mode: specialized/v1 }\n  routes: { verifier: { strategy: least-recently-limited, routes: [{ harness: codex, model: m, effort: low }] } }\n")).rejects.toThrow(/strategy/);
    await expect(load("schema: leveret.server-config/v1\nrunner: { timeout: 0m }\n")).rejects.toThrow(/timeout/);
    await expect(load("schema: leveret.server-config/v1\nrunner: { command: '  ' }\n")).rejects.toThrow(/command/);
    await expect(load("schema: leveret.server-config/v1\nrunner: { containerRuntime: dokcer }\n")).rejects.toThrow(/dokcer|docker/);
    await expect(load("schema: leveret.server-config/v1\nreview: { harness: antigravity, model: m, effort: high, web: off }\n")).rejects.toThrow("cannot run without web access");
    // on any member of a pool, not only its first
    await expect(load("schema: leveret.server-config/v1\nreview:\n  web: off\n  routes: { verifier: { strategy: failover, routes: [{ harness: codex, model: m, effort: low }, { harness: antigravity, model: m, effort: high }] } }\n")).rejects.toThrow("cannot run without web access");
    await expect(load("schema: leveret.server-config/v1\nreview: { bad: [\n")).rejects.toThrow(path);
  });

  it("loads routes above the maximum effort, which the runner caps at launch, and refuses an unknown cap", async () => {
    await expect(load("schema: leveret.server-config/v1\nreview: { harness: codex, model: gpt-6.2-sol, effort: high, maxEffort: medium }\n")).resolves.toBeDefined();
    await expect(load("schema: leveret.server-config/v1\nreview: { maxEffort: extreme }\n")).rejects.toThrow(/extreme|maxEffort/);
    await expect(load("schema: leveret.server-config/v1\n", { LEVERET_MAX_EFFORT: "extreme" })).rejects.toThrow("LEVERET_MAX_EFFORT must be one of");
  });

  it("lists every variable the file can set", () => {
    expect(CONFIG_VARIABLES).toEqual(expect.arrayContaining(["PORT", "LEVERET_MAX_EFFORT", "LEVERET_CACHE"]));
  });
});

describe("pools and accounts", () => {
  const pools = () => `
schema: leveret.server-config/v1
review:
  harness: codex
  model: gpt-6.2-sol
  effort: low
  routes:
    verifier:
      strategy: round-robin
      routes:
        - { harness: claude, model: opus, effort: high, account: claude-brait }
        - { harness: claude, model: opus, effort: high, account: claude-work }
        - { harness: codex, model: gpt-6.2-sol, effort: low, account: codex-main }
accounts:
  claude-brait: { harness: claude, variable: CLAUDE_CODE_OAUTH_TOKEN, env: BRAIT_TOKEN }
  claude-work: { harness: claude, variable: CLAUDE_CODE_OAUTH_TOKEN, file: ${join(dir, "work.token")} }
  codex-main: { harness: codex, login: ${join(dir, "codex.json")} }
`;
  const secrets = async () => {
    await writeFile(join(dir, "work.token"), "t", { mode: 0o600 });
    await writeFile(join(dir, "codex.json"), "{}");
  };

  it("hands the runner the pool and its accounts by reference, and the runner accepts them", async () => {
    await secrets();
    const loaded = await load(pools(), { BRAIT_TOKEN: "s3cret" });
    const handed = await routingOverlay(loaded, dir);
    const routing = await loadModelRouting(process.cwd(), handed.LEVERET_MODEL_ROUTING, handed.LEVERET_MODEL_ROUTING_SHA256);
    // single discovery runs every phase on the verifier's route
    expect(routing.config.mode).toBe("fixed");
    expect(routing.pools.correctness.strategy).toBe("round-robin");
    expect(routing.pools.correctness.routes.map((member) => member.account)).toEqual(["claude-brait", "claude-work", "codex-main"]);
    expect(routing.accounts["claude-brait"]).toEqual({ harness: "claude", variable: "CLAUDE_CODE_OAUTH_TOKEN", env: "BRAIT_TOKEN" });
    expect(await readFile(handed.LEVERET_MODEL_ROUTING!, "utf8")).not.toContain("s3cret");
  });

  it("never takes routes or accounts from the reviewed checkout's .leveret.yml", async () => {
    const profile = join(dir, ".leveret.yml");
    await writeFile(profile, "review:\n  web: off\n");
    const plain = await loadProfile(profile);
    await writeFile(profile, `review:\n  web: off\n  routes: { verifier: { strategy: failover, routes: [{ harness: claude, model: opus, effort: max, account: mine }] } }\n  effort: max\naccounts:\n  mine: { harness: claude, variable: ANTHROPIC_API_KEY, env: HOME }\n`);
    expect(await loadProfile(profile)).toEqual(plain);
  });

  it("refuses an account or secret that is not there", async () => {
    await expect(load(pools(), { BRAIT_TOKEN: "s" })).rejects.toThrow(/accounts.claude-work: .*work.token/);
    await secrets();
    await expect(load(pools())).rejects.toThrow("accounts.claude-brait: BRAIT_TOKEN is not set");
    await chmod(join(dir, "work.token"), 0o640);
    await expect(load(pools(), { BRAIT_TOKEN: "s" })).rejects.toThrow("must be readable by its owner only (mode 0600)");
    await chmod(join(dir, "work.token"), 0o600);
    await expect(load(pools().replace("account: codex-main", "account: claude-work"), { BRAIT_TOKEN: "s" })).rejects.toThrow("account claude-work is a claude account, not codex");
    await expect(load(pools().replace("account: codex-main", "account: nobody"), { BRAIT_TOKEN: "s" })).rejects.toThrow("account nobody is not defined");
    await expect(load(pools().replace("model: opus, effort: high, account: claude-work", "model: opus, effort: minimal, account: claude-work"), { BRAIT_TOKEN: "s" })).resolves.toBeDefined();
    await expect(load(pools().replace("  effort: low\n", "  effort: low\n  maxEffort: medium\n"), { BRAIT_TOKEN: "s" })).resolves.toBeDefined();
    // paths are absolute (the runner reads them from another directory), and a login is a file
    await expect(load(pools().replace(join(dir, "codex.json"), "codex.json"), { BRAIT_TOKEN: "s" })).rejects.toThrow("an absolute path");
    await expect(load(pools().replace(join(dir, "codex.json"), dir), { BRAIT_TOKEN: "s" })).rejects.toThrow(`${dir} is not a file`);
  });
});

describe("effortCap", () => {
  it("returns the host's cap, none when unset, and refuses a word off Leveret's scale", () => {
    expect(effortCap("medium")).toBe("medium");
    expect(effortCap(undefined)).toBeUndefined();
    expect(() => effortCap("extreme")).toThrow("LEVERET_MAX_EFFORT must be one of");
    expect(() => effortCap("")).toThrow("LEVERET_MAX_EFFORT must be one of");
  });
});

describe("configReloader", () => {
  it("applies an edit on reload, and keeps the last good configuration when an edit does not load", async () => {
    const events: string[] = [];
    const reloader = configReloader(path, {}, {
      loaded: (next) => events.push(`loaded ${next.route.effort}`),
      rejected: (error, kept) => events.push(`rejected (${String(error).includes("efort")}) kept ${kept.route.effort}`),
    });
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: low }\n");
    expect((await reloader.start()).route.effort).toBe("low");
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: medium, auto: false }\n");
    expect(await reloader.reload()).toMatchObject({ route: { effort: "medium" }, autoReview: false });
    expect((await reloader.reload()).route.effort).toBe("medium");
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { efort: high }\n");
    expect(await reloader.reload()).toMatchObject({ route: { effort: "medium" }, autoReview: false });
    expect(reloader.current.route.effort).toBe("medium");
    expect(events).toEqual(["loaded medium", "rejected (true) kept medium"]);
  });

  it("keeps the last good configuration when the file goes away", async () => {
    const rejected: string[] = [];
    const reloader = configReloader(path, {}, { loaded: () => {}, rejected: (error) => rejected.push(String(error)) });
    await writeFile(path, "schema: leveret.server-config/v1\nreview: { harness: codex, model: m, effort: low }\n");
    await reloader.start();
    await rm(path);
    expect((await reloader.reload()).route.effort).toBe("low");
    expect(rejected).toEqual([expect.stringContaining("is missing")]);
  });

  it("applies reloads in the order they were asked for, however long each read takes", async () => {
    // the first read is the slow one: run side by side, it would land last and put the older file back
    const reads = [200, 0];
    const config = (effort: string, sha256: string) => ({ path, sha256, autoReview: true, historyDays: 30, prices: DEFAULT_PRICES, env: {}, route: { effort } as const, routing: null });
    const slowFirst = async () => {
      const [delay, effort] = reads.length === 2 ? [reads.shift()!, "low"] : [reads.shift()!, "high"];
      await new Promise((resolve) => setTimeout(resolve, delay));
      return config(effort, effort === "low" ? "a".repeat(64) : "b".repeat(64));
    };
    const reloader = configReloader(path, {}, { loaded: () => {}, rejected: () => {} }, slowFirst);
    await Promise.all([reloader.reload(), reloader.reload()]);
    expect(reloader.current.route.effort).toBe("high");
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
    expect((await reloader.reload()).route.effort).toBe("high");
  });

  it("refuses to start on a file that does not load", async () => {
    await writeFile(path, "schema: leveret.server-config/v2\n");
    await expect(configReloader(path, {}, { loaded: () => {}, rejected: () => {} }).start()).rejects.toThrow(path);
  });
});

describe("local mode settings", () => {
  const schema = "schema: leveret.server-config/v1\n";
  it("reads the repositories, triggers and publication, and checks where the token lives", async () => {
    const loaded = await load(`${schema}local:\n  publish: draft\n  poll: 2m\n  token: { env: GH_PAT }\n  repositories:\n    - repo: acme/api\n    - { repo: acme/web, trigger: requested }\n`, { GH_PAT: "t" });
    expect(loaded.local).toEqual({ publish: "draft", poll: "2m", token: { env: "GH_PAT" }, repositories: [{ repo: "acme/api" }, { repo: "acme/web", trigger: "requested" }] });
    await expect(load(`${schema}local:\n  token: { env: GH_PAT }\n  repositories: [{ repo: acme/api }]\n`)).rejects.toThrow("local.token: GH_PAT is not set");
    const token = join(dir, "token");
    await writeFile(token, "t\n");
    // explicit: writeFile's mode is masked by the umask
    await chmod(token, 0o644);
    await expect(load(`${schema}local:\n  token: { file: ${token} }\n  repositories: [{ repo: acme/api }]\n`)).rejects.toThrow("local.token: ");
    await chmod(token, 0o600);
    expect((await load(`${schema}local:\n  token: { file: ${token} }\n  repositories: [{ repo: acme/api }]\n`)).local?.token).toEqual({ file: token });
    await expect(load(`${schema}local:\n  repositories: [{ repo: "acme" }]\n`)).rejects.toThrow("owner/name");
    await expect(load(`${schema}local:\n  repositories: []\n`)).rejects.toThrow("local.repositories");
    await expect(load(`${schema}local:\n  publish: silent\n  repositories: [{ repo: acme/api }]\n`)).rejects.toThrow("local.publish");
    // a timer past 2^31 ms fires at once: a long interval would poll without pause
    await expect(load(`${schema}local:\n  poll: 720h\n  repositories: [{ repo: acme/api }]\n`)).rejects.toThrow("from 10s to 24h");
    await expect(load(`${schema}local:\n  poll: 5s\n  repositories: [{ repo: acme/api }]\n`)).rejects.toThrow("from 10s to 24h");
  });
});
