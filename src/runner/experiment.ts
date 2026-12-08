import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { pathIsInside } from "../path.js";
import { HARNESS_IDS } from "./harness.js";
import { checkEffort, HARNESS_LOGIN_VARS, SMALL_MODELS } from "./harness-env.js";
import { LENS_NAMES } from "./lenses.js";

export const DISCOVERY_SCHEDULERS = ["serial/v1", "bounded-concurrent/v1"] as const;
export type DiscoverySchedulerId = typeof DISCOVERY_SCHEDULERS[number];
export interface DiscoveryScheduler { id: DiscoverySchedulerId; concurrency_bound: number }
/** The host's cap on concurrent discovery sessions, and so on live lens containers. */
export const MAX_DISCOVERY_CONCURRENCY = 16;

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const effort = z.enum(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);

/** A route names the harness that runs the phase; the harness implies the model provider. Without a model, the harness runs its own default. */
export const routeSchema = z.object({ harness: z.enum(HARNESS_IDS), model: z.string().min(1).optional(), effort }).strict();

/**
 * An account names where a harness's secret lives, never the secret: a variable of the host environment or a file
 * readable by its owner only, handed to the harness as one of its login variables, or a subscription login file
 * the harness gets a copy of (Claude Code has none: it takes a token).
 */
// absolute: the server checks the path from its directory, the runner reads it from its own
const hostPath = z.string().refine(isAbsolute, "an absolute path");
export const accountSchema = z.union([
  z.object({ harness: z.enum(HARNESS_IDS), variable: z.string().min(1), env: z.string().min(1) }).strict(),
  z.object({ harness: z.enum(HARNESS_IDS), variable: z.string().min(1), file: hostPath }).strict(),
  z.object({ harness: z.enum(HARNESS_IDS).exclude(["claude"]), login: hostPath }).strict(),
]).superRefine((account, ctx) => {
  if ("variable" in account && !HARNESS_LOGIN_VARS[account.harness].includes(account.variable)) {
    ctx.addIssue({ code: "custom", path: ["variable"], message: `${account.harness} reads ${HARNESS_LOGIN_VARS[account.harness].join(" or ")}, not ${account.variable}` });
  }
});
export type Account = z.infer<typeof accountSchema>;
/** A pool member: a route, run on an account (or, without one, on the host's default login for its harness). */
export const poolMemberSchema = routeSchema.extend({ account: z.string().min(1).optional() }).strict();
export type PoolMember = z.infer<typeof poolMemberSchema>;
/**
 * How a pool picks the member for each session, skipping members a rate limit (or a failed start) took out:
 * `failover` the first, `round-robin` the next in turn, `load-balance` the one with the fewest sessions in flight.
 */
export const POOL_STRATEGIES = ["failover", "round-robin", "load-balance"] as const;
/** Every route is a pool: a strategy and at least one member. */
export const poolSchema = z.object({ strategy: z.enum(POOL_STRATEGIES), routes: z.array(poolMemberSchema).min(1) }).strict();
export type RoutePool = z.infer<typeof poolSchema>;
/** A route without a member's account. */
export const routeOf = ({ harness, model, effort }: ModelRoute): ModelRoute => ({ harness, ...(model ? { model } : {}), effort });
/** A single route as the one-member pool it stands for. */
export const onePool = (route: ModelRoute): RoutePool => ({ strategy: "failover", routes: [routeOf(route)] });

/** The accounts pool members name that are missing or of another harness. */
export function accountIssues(pools: RoutePool[], accounts: Record<string, Account>): string[] {
  return pools.flatMap((pool) => pool.routes.flatMap(({ account: id, harness }) => {
    if (id === undefined) return [];
    const account = accounts[id];
    return !account ? [`account ${id} is not defined`] : account.harness !== harness ? [`account ${id} is a ${account.harness} account, not ${harness}`] : [];
  }));
}

export const MODEL_ROUTING_SCHEMA = "leveret.model-routing/v3";
const entrySchema = poolSchema;
const accountsField = { accounts: z.record(z.string().min(1), accountSchema).optional() };
/** The phases of single and specialized/v1 discovery, which a routed file must all name. */
export const LEG_PHASES = ["correctness", "test-honesty", "contract-operability", "verifier"] as const;
/** The steps of lens discovery before each lens: selection, then a pre-walk scout per lens. */
export const LENS_STEPS = ["select", "prewalk"] as const;
/** Every agent a route or a web policy can name: the legs, the verifier, the lens steps and each lens (a lens may share a leg's name). */
export const ROUTED_PHASES: readonly string[] = [...new Set([...LEG_PHASES, ...LENS_STEPS, ...LENS_NAMES])];
export type RoutedPhase = string;
const routingSchema = z.discriminatedUnion("mode", [
  z.object({ schema: z.literal(MODEL_ROUTING_SCHEMA), mode: z.literal("fixed"), route: entrySchema, ...accountsField }).strict(),
  z.object({
    schema: z.literal(MODEL_ROUTING_SCHEMA),
    mode: z.literal("routed"),
    // a lens without a route runs on the runner's default route
    routes: z.object({ correctness: entrySchema, "test-honesty": entrySchema, "contract-operability": entrySchema, verifier: entrySchema })
      .catchall(entrySchema)
      .superRefine((routes, ctx) => {
        for (const name of Object.keys(routes)) if (!ROUTED_PHASES.includes(name)) ctx.addIssue({ code: "custom", path: [name], message: `unknown agent ${name}` });
      }),
    ...accountsField,
  }).strict(),
]).superRefine((config, ctx) => {
  const entries = config.mode === "fixed" ? [config.route] : Object.values(config.routes);
  for (const message of accountIssues(entries, config.accounts ?? {})) ctx.addIssue({ code: "custom", path: ["accounts"], message });
});
export type ModelRoute = z.infer<typeof routeSchema>;
/** The agents a discovery mode launches: single discovery runs its review phase as the verifier. */
export function discoveryAgents(mode: string): readonly RoutedPhase[] {
  return mode === "single" ? ["verifier"] : mode === "lenses/v1" ? [...LENS_NAMES, ...LENS_STEPS, "verifier"] : LEG_PHASES;
}
/** The agents whose routes a review holds to the harness's efforts and the host's cap: the legs as before, but in lens mode only what it launches. */
export function checkedAgents(mode: string): readonly RoutedPhase[] {
  return mode === "lenses/v1" ? discoveryAgents(mode) : LEG_PHASES;
}
export type ModelRoutingConfig = z.infer<typeof routingSchema>;

/** Effort levels, least first. */
export const EFFORT_LEVELS = effort.options;

/** The host's effort cap (`LEVERET_MAX_EFFORT`): no route may think harder than it. */
export function checkEffortCap(routes: Record<string, ModelRoute>, cap: string | undefined): void {
  // unset is no cap; a blank value is a typo, refused like any other unknown level
  if (cap === undefined) return;
  const limit = EFFORT_LEVELS.indexOf(cap as ModelRoute["effort"]);
  if (limit < 0) throw new Error(`LEVERET_MAX_EFFORT must be one of ${EFFORT_LEVELS.join(", ")}, not ${cap}`);
  for (const [phase, route] of Object.entries(routes)) {
    if (EFFORT_LEVELS.indexOf(route.effort) > limit) throw new Error(`${phase} effort ${route.effort} is above the host's maximum effort ${cap}`);
  }
}

export function discoveryScheduler(value: string | undefined, boundValue: string | undefined, fallback: DiscoverySchedulerId = "serial/v1"): DiscoveryScheduler {
  const id = value ?? fallback;
  if (!DISCOVERY_SCHEDULERS.includes(id as DiscoverySchedulerId)) throw new Error(`invalid discovery scheduler: ${id}`);
  const bound = id === "serial/v1" ? 1 : Number(boundValue ?? "3");
  if (!Number.isSafeInteger(bound) || bound < 1 || bound > MAX_DISCOVERY_CONCURRENCY) throw new Error(`discovery concurrency bound must be an integer from 1 through ${MAX_DISCOVERY_CONCURRENCY}`);
  return { id: id as DiscoverySchedulerId, concurrency_bound: bound };
}

export interface ScheduledResult<T> { outputs: T[]; worker_duration_ms: number[]; wall_duration_ms: number; summed_worker_compute_ms: number }

/** Runs the fixed input list once, returns in input order, and signals in-flight work after the first failure. */
export async function runScheduled<T, R>(inputs: readonly T[], scheduler: DiscoveryScheduler, invoke: (input: T, index: number, signal: AbortSignal) => Promise<R>): Promise<ScheduledResult<R>> {
  const started = performance.now();
  const outputs = new Array<R>(inputs.length);
  const durations = new Array<number>(inputs.length).fill(0);
  const controller = new AbortController();
  let next = 0;
  let failure: unknown;
  const worker = async () => {
    while (!controller.signal.aborted) {
      const index = next++;
      if (index >= inputs.length) return;
      const workerStarted = performance.now();
      try {
        outputs[index] = await invoke(inputs[index]!, index, controller.signal);
      } catch (error) {
        failure ??= error;
        controller.abort(error);
      } finally {
        durations[index] = Math.max(0, performance.now() - workerStarted);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(inputs.length, scheduler.concurrency_bound) }, worker));
  if (failure) throw failure;
  return {
    outputs,
    worker_duration_ms: durations,
    wall_duration_ms: Math.max(0, performance.now() - started),
    summed_worker_compute_ms: durations.reduce((sum, duration) => sum + duration, 0),
  };
}

function digest(value: string | Buffer): string { return createHash("sha256").update(value).digest("hex"); }
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  return JSON.stringify(value);
}
export function stableSha256(value: unknown): string { return digest(stable(value)); }

export interface LoadedRouting {
  config: ModelRoutingConfig;
  sha256: string;
  source: "runner-default" | "host-file";
  /** The route each agent starts on when no member is limited: its pool's first member. */
  routes: Record<RoutedPhase, ModelRoute>;
  /** Each agent's pool; a lens step has none when its harness has no small model Leveret knows and no pool names it. */
  pools: Partial<Record<RoutedPhase, RoutePool>>;
  accounts: Record<string, Account>;
}

/** Every route a phase may run on: its pool's members. */
export function phaseRoutes(routing: Pick<LoadedRouting, "pools">, phase: RoutedPhase): ModelRoute[] {
  return routing.pools[phase]?.routes.map(routeOf) ?? [];
}

/** A step's route when none is given: its harness's small model, at low effort; none when Leveret knows no small model for the harness. */
export function stepDefault(harness: ModelRoute["harness"]): ModelRoute | undefined {
  const small = SMALL_MODELS[harness];
  return small ? { harness, model: small, effort: "low" } : undefined;
}

export async function loadModelRouting(
  repo: string,
  path: string | undefined,
  expectedSha256: string | undefined,
  fallback: ModelRoute,
  /** The agents the discovery mode launches: only their routes are checked, so an unused fallback never fails a review. */
  agents: readonly string[] = ROUTED_PHASES,
): Promise<LoadedRouting> {
  if (Boolean(path) !== Boolean(expectedSha256)) throw new Error("model routing path and SHA-256 must be supplied together");
  let config: ModelRoutingConfig;
  let actualSha256: string;
  let source: LoadedRouting["source"];
  if (path) {
    if (!sha256.safeParse(expectedSha256).success) throw new Error("model routing SHA-256 is invalid");
    const [repoPath, configPath] = await Promise.all([realpath(repo), realpath(resolve(path))]);
    if (pathIsInside(repoPath, configPath)) throw new Error("model routing config must stay outside the reviewed checkout");
    const bytes = await readFile(configPath);
    actualSha256 = digest(bytes);
    if (actualSha256 !== expectedSha256) throw new Error("model routing config SHA-256 mismatch");
    const parsed = JSON.parse(bytes.toString("utf8")) as { schema?: unknown };
    if (parsed?.schema === "leveret.model-routing/v1") throw new Error(`model routing config uses leveret.model-routing/v1, whose routes name a Pi provider; rewrite it as ${MODEL_ROUTING_SCHEMA} with a harness per route`);
    if (parsed?.schema === "leveret.model-routing/v2") throw new Error(`model routing config uses leveret.model-routing/v2, whose entries may be single routes; rewrite it as ${MODEL_ROUTING_SCHEMA}, with every entry a pool: { "strategy": "failover", "routes": [{ "harness", "model", "effort" }] }`);
    config = routingSchema.parse(parsed);
    source = "host-file";
  } else {
    config = { schema: MODEL_ROUTING_SCHEMA, mode: "fixed", route: onePool(fallback) };
    actualSha256 = digest(stable(config));
    source = "runner-default";
  }
  const steps: readonly string[] = LENS_STEPS;
  const pools: Partial<Record<RoutedPhase, RoutePool>> = Object.fromEntries(ROUTED_PHASES.filter((phase) => !steps.includes(phase)).map((phase) => [phase,
    config.mode === "fixed" ? config.route : config.routes[phase] ?? onePool(fallback)]));
  // Selection and the scouts run on their own pools, or else on the small model of the harness every other agent
  // runs on by default (a fixed pool's first member's, or the runner's); never on a lens's pool.
  const small = stepDefault(config.mode === "fixed" ? config.route.routes[0]!.harness : fallback.harness);
  for (const step of LENS_STEPS) {
    const pool = (config.mode === "routed" ? config.routes[step] : undefined) ?? (small && onePool(small));
    if (pool) pools[step] = pool;
  }
  const routes = Object.fromEntries(Object.entries(pools).map(([phase, pool]) => [phase, routeOf(pool!.routes[0]!)])) as Record<RoutedPhase, ModelRoute>;
  const loaded = { config, sha256: actualSha256, source, routes, pools, accounts: config.accounts ?? {} };
  for (const phase of agents) {
    for (const route of phaseRoutes(loaded, phase)) {
      try { checkEffort(route.harness, route.effort); } catch (error) { throw new Error(`model routing route ${phase}: ${(error as Error).message}`); }
    }
  }
  return loaded;
}

const identitiesSchema = z.object({
  prompt_sha256: sha256,
  tool_sha256: sha256,
  policy_sha256: sha256,
  card_sha256: sha256,
  rule_sha256: sha256,
  cache_sha256: sha256,
}).strict();
const experimentConfigurationSchema = z.object({
  id: z.string().min(1),
  configuration_sha256: sha256,
  context_mode: z.enum(["diff-only", "review-context"]),
  discovery_mode: z.enum(["single", "specialized/v1", "lenses/v1"]),
  scheduler: z.object({ id: z.enum(DISCOVERY_SCHEDULERS), concurrency_bound: z.number().int().min(1).max(MAX_DISCOVERY_CONCURRENCY) }).strict(),
  routing: z.object({ schema: z.literal(MODEL_ROUTING_SCHEMA), sha256 }).strict(),
  identities: identitiesSchema,
  reference_hardware: z.string().min(1),
  trial_ids: z.array(z.string().min(1)).length(5),
  cold_trial_id: z.string().min(1),
}).strict().superRefine((configuration, ctx) => {
  if (new Set(configuration.trial_ids).size !== 5) ctx.addIssue({ code: "custom", path: ["trial_ids"], message: "trial IDs must be unique" });
  if (!configuration.trial_ids.includes(configuration.cold_trial_id)) ctx.addIssue({ code: "custom", path: ["cold_trial_id"], message: "cold trial ID must be one of the five trial IDs" });
  if (configuration.trial_ids[0] !== configuration.cold_trial_id) ctx.addIssue({ code: "custom", path: ["cold_trial_id"], message: "cold trial must be first so cache state is reproducible" });
  const { configuration_sha256, ...identity } = configuration;
  if (digest(stable(identity)) !== configuration_sha256) ctx.addIssue({ code: "custom", path: ["configuration_sha256"], message: "configuration hash mismatch" });
});
export const experimentManifestSchema = z.object({
  schema: z.literal("leveret.replay-experiment/v1"),
  corpus: z.object({ schema: z.literal("leveret.replay-corpus/v1"), sha256 }).strict(),
  candidate_configuration_id: z.string().min(1),
  configurations: z.array(experimentConfigurationSchema).min(1),
}).strict().superRefine((manifest, ctx) => {
  const ids = manifest.configurations.map((configuration) => configuration.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["configurations"], message: "configuration IDs must be unique" });
  const hashes = manifest.configurations.map((configuration) => configuration.configuration_sha256);
  if (new Set(hashes).size !== hashes.length) ctx.addIssue({ code: "custom", path: ["configurations"], message: "configuration hashes must be unique" });
  if (!manifest.configurations.some((configuration) => configuration.id === manifest.candidate_configuration_id)) ctx.addIssue({ code: "custom", path: ["candidate_configuration_id"], message: "candidate configuration is absent" });
});
export type ExperimentManifest = z.infer<typeof experimentManifestSchema>;
export type ExperimentConfiguration = z.infer<typeof experimentConfigurationSchema>;

export function configurationSha256(configuration: Omit<ExperimentConfiguration, "configuration_sha256">): string { return digest(stable(configuration)); }
export function experimentVariableIdentity(discoveryMode: string, scheduler: DiscoveryScheduler, routingSha256: string): string {
  return digest(stable({ discovery_mode: discoveryMode, scheduler, routing_sha256: routingSha256 }));
}
