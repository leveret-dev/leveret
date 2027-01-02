import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  configurationSha256,
  discoveryScheduler,
  experimentManifestSchema,
  loadModelRouting,
  LENS_STEPS,
  runScheduled,
} from "../src/runner/experiment.js";

const hash = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const route = { harness: "codex" as const, model: "gpt-5.6-sol", effort: "high" as const };
function deferred() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }

describe("experiment scheduler and routing", () => {
  it("runs the same fixed inputs once with stable outputs and separate wall/worker accounting", async () => {
    const inputs = ["correctness", "test-honesty", "contract-operability"];
    const serialCalls: string[] = [];
    const serial = await runScheduled(inputs, discoveryScheduler("serial/v1", undefined), async (input) => { serialCalls.push(input); return `out:${input}`; });
    expect(serial.outputs).toEqual(inputs.map((input) => `out:${input}`));
    expect(serialCalls).toEqual(inputs);

    const gates = inputs.map(deferred);
    const concurrentCalls: string[] = [];
    let active = 0;
    let peak = 0;
    const pending = runScheduled(inputs, discoveryScheduler("bounded-concurrent/v1", "2"), async (input, index) => {
      concurrentCalls.push(input);
      active++;
      peak = Math.max(peak, active);
      await gates[index]!.promise;
      active--;
      return `out:${input}`;
    });
    await Promise.resolve();
    expect(concurrentCalls).toEqual(inputs.slice(0, 2));
    gates[0]!.resolve(); gates[1]!.resolve();
    await Promise.resolve(); await Promise.resolve();
    expect(concurrentCalls).toEqual(inputs);
    gates[2]!.resolve();
    const concurrent = await pending;
    expect(concurrent.outputs).toEqual(serial.outputs);
    expect(peak).toBe(2);
    expect(concurrent.worker_duration_ms).toHaveLength(3);
    expect(concurrent.summed_worker_compute_ms).toBe(concurrent.worker_duration_ms.reduce((sum, value) => sum + value, 0));
    expect(concurrent.wall_duration_ms).toBeGreaterThanOrEqual(Math.max(...concurrent.worker_duration_ms));
  });
  it("stops starting queued required legs after failure and signals in-flight work", async () => {
    const started: string[] = [];
    const signaled: string[] = [];
    await expect(runScheduled(["a", "b", "c"], discoveryScheduler("bounded-concurrent/v1", "2"), async (input, _index, signal) => {
      started.push(input);
      if (input === "a") throw new Error("required leg failed");
      const aborted = deferred();
      signal.addEventListener("abort", () => { signaled.push(input); aborted.resolve(); }, { once: true });
      await aborted.promise;
      return input;
    })).rejects.toThrow("required leg failed");
    expect(started).toEqual(["a", "b"]);
    expect(signaled).toEqual(["b"]);
  });

  it("uses the selected Codex model for default lens steps on a custom provider", async () => {
    const custom = { ...route, model: "vendor/custom-model" };
    const routing = await loadModelRouting(process.cwd(), undefined, undefined, custom, { LEVERET_CODEX_BASE_URL: "https://gateway.example/v1" });
    for (const step of LENS_STEPS) expect(routing.routes[step]).toEqual(custom);
  });

  it("loads only an outside-checkout hash-pinned host route naming a harness per route", async () => {
    const root = mkdtempSync(join(tmpdir(), "leveret-routing-"));
    const path = join(root, "routing.json");
    const one = (member: object) => ({ strategy: "failover", routes: [member] });
    const config = { schema: "leveret.model-routing/v3", mode: "fixed", route: one(route) };
    const bytes = Buffer.from(JSON.stringify(config));
    writeFileSync(path, bytes);
    try {
      const loaded = await loadModelRouting(process.cwd(), path, hash(bytes), route);
      expect(loaded).toMatchObject({ source: "host-file", routes: { correctness: route, verifier: route } });
      await expect(loadModelRouting(process.cwd(), path, "0".repeat(64), route)).rejects.toThrow(/SHA-256 mismatch/);
      await expect(loadModelRouting(process.cwd(), path, undefined, route)).rejects.toThrow(/supplied together/);
      expect(await loadModelRouting(process.cwd(), undefined, undefined, route)).toMatchObject({ source: "runner-default", config: { schema: "leveret.model-routing/v3", mode: "fixed", route: one(route) } });

      const routed = { schema: "leveret.model-routing/v3", mode: "routed", routes: { correctness: one({ ...route, harness: "claude", model: "opus" }), "test-honesty": one(route), "contract-operability": one({ ...route, harness: "grok", model: "grok-code" }), verifier: one(route) } };
      const routedBytes = Buffer.from(JSON.stringify(routed));
      writeFileSync(path, routedBytes);
      expect((await loadModelRouting(process.cwd(), path, hash(routedBytes), route)).routes.correctness.harness).toBe("claude");
      // a phase on a pool starts on its first member
      const pool = { strategy: "round-robin", routes: [{ ...route, model: "first", account: "a" }, route] };
      const pooled = { ...routed, routes: { ...routed.routes, verifier: pool }, accounts: { a: { harness: "codex", login: "/srv/codex.json" } } };
      const pooledBytes = Buffer.from(JSON.stringify(pooled));
      writeFileSync(path, pooledBytes);
      expect(await loadModelRouting(process.cwd(), path, hash(pooledBytes), route)).toMatchObject({
        routes: { verifier: { ...route, model: "first" } },
        pools: { verifier: pool, "test-honesty": { strategy: "failover", routes: [route] } },
        accounts: pooled.accounts,
      });
      for (const [bad, message] of [
        [{ ...config, route: one({ ...route, harness: "pi" }) }, /harness/],
        // a level a harness does not take loads (it is mapped at launch); a word off Leveret's scale does not
        [{ ...config, route: one({ ...route, effort: "extreme" }) }, /effort/],
        [{ ...config, route: one({ provider: "openai", model: "m", effort: "high" }) }, /./],
        // no single-route shorthand: every entry is a pool
        [{ ...config, route }, /./],
        [{ schema: "leveret.model-routing/v1", mode: "fixed", route: { provider: "openai", model: "m", effort: "high" } }, /rewrite it as leveret.model-routing\/v3/],
        [{ schema: "leveret.model-routing/v2", mode: "fixed", route }, /rewrite it as leveret.model-routing\/v3, with every entry a pool/],
        [{ ...config, route: { strategy: "failover", routes: [] } }, /./],
        [{ ...config, route: { strategy: "least-recently-limited", routes: [route] } }, /./],
        [{ ...config, route: { strategy: "failover", routes: [{ ...route, account: "absent" }] } }, /account absent is not defined/],
        [{ ...config, route: { strategy: "failover", routes: [{ ...route, account: "a" }] }, accounts: { a: { harness: "claude", variable: "CLAUDE_CODE_OAUTH_TOKEN", env: "A" } } }, /account a is a claude account, not codex/],
        [{ ...config, route: { strategy: "failover", routes: [{ ...route, account: "a" }] }, accounts: { a: { harness: "codex", variable: "PATH", env: "A" } } }, /codex reads CODEX_API_KEY or OPENAI_API_KEY or LEVERET_CODEX_API_KEY, not PATH/],
        [{ ...config, route: { strategy: "failover", routes: [{ ...route, account: "a" }] }, accounts: { a: { harness: "codex", login: "relative.json" } } }, /an absolute path/],
        // a lens merged into another names its successor
        [{ schema: "leveret.model-routing/v3", mode: "routed", routes: { correctness: one(route), "test-honesty": one(route), "contract-operability": one(route), verifier: one(route), cleanup: one(route) } }, /unknown agent cleanup \(merged into project-rules\)/],
      ] as const) {
        const badBytes = Buffer.from(JSON.stringify(bad));
        writeFileSync(path, badBytes);
        await expect(loadModelRouting(process.cwd(), path, hash(badBytes), route)).rejects.toThrow(message);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("requires an exact five-trial, cold-first, hash-bound experiment configuration", () => {
    const withoutHash = {
      id: "candidate",
      context_mode: "diff-only" as const,
      discovery_mode: "specialized/v1" as const,
      scheduler: { id: "serial/v1" as const, concurrency_bound: 1 },
      routing: { schema: "leveret.model-routing/v3" as const, sha256: "1".repeat(64) },
      identities: { prompt_sha256: "2".repeat(64), tool_sha256: "3".repeat(64), policy_sha256: "4".repeat(64), card_sha256: "5".repeat(64), rule_sha256: "6".repeat(64), cache_sha256: "7".repeat(64) },
      reference_hardware: "fixture",
      trial_ids: ["t1", "t2", "t3", "t4", "t5"],
      cold_trial_id: "t1",
    };
    const configuration = { ...withoutHash, configuration_sha256: configurationSha256(withoutHash) };
    expect(experimentManifestSchema.parse({ schema: "leveret.replay-experiment/v1", corpus: { schema: "leveret.replay-corpus/v1", sha256: "8".repeat(64) }, candidate_configuration_id: "candidate", configurations: [configuration] }).configurations[0]?.trial_ids).toHaveLength(5);
    expect(() => experimentManifestSchema.parse({ schema: "leveret.replay-experiment/v1", corpus: { schema: "leveret.replay-corpus/v1", sha256: "8".repeat(64) }, candidate_configuration_id: "candidate", configurations: [{ ...configuration, trial_ids: ["t1", "t2", "t3", "t4"] }] })).toThrow();
    // lens discovery takes no scheduler: a lens configuration names none, and every other mode still names one
    const manifest = (changes: object) => {
      const changed = { ...withoutHash, ...changes };
      return { schema: "leveret.replay-experiment/v1", corpus: { schema: "leveret.replay-corpus/v1", sha256: "8".repeat(64) }, candidate_configuration_id: "candidate", configurations: [{ ...changed, configuration_sha256: configurationSha256(changed as typeof withoutHash) }] };
    };
    expect(experimentManifestSchema.parse(manifest({ discovery_mode: "lenses/v1", scheduler: null })).configurations[0]?.scheduler).toBeNull();
    expect(() => experimentManifestSchema.parse(manifest({ discovery_mode: "lenses/v1" }))).toThrow("lenses/v1 takes no scheduler");
    expect(() => experimentManifestSchema.parse(manifest({ scheduler: null }))).toThrow("needs a scheduler");
  });
});
