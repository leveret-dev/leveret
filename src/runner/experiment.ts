import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { z } from "zod";
import { pathIsInside } from "../path.js";
import { HARNESS_IDS } from "./harness.js";
import { CODEX_PROVIDER_KEY, codexProviderUrl, EFFORT_LEVELS, HARNESS_LOGIN_VARS, SMALL_MODELS, type Effort } from "./harness-env.js";
import { LENS_NAMES, MERGED_INTO } from "./lenses.js";

export const DISCOVERY_SCHEDULERS = ["serial/v1", "bounded-concurrent/v1"] as const;
export type DiscoverySchedulerId = typeof DISCOVERY_SCHEDULERS[number];
export interface DiscoveryScheduler { id: DiscoverySchedulerId; concurrency_bound: number }
/** The most concurrent sessions a `bounded-concurrent/v1` scheduler (specialized/v1) may run. */
export const MAX_DISCOVERY_CONCURRENCY = 16;

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const effort = z.enum(EFFORT_LEVELS);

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
  if ("variable" in account) {
    const allowed = account.harness === "codex" ? [...HARNESS_LOGIN_VARS.codex, CODEX_PROVIDER_KEY] : HARNESS_LOGIN_VARS[account.harness];
    if (!allowed.includes(account.variable)) {
      ctx.addIssue({ code: "custom", path: ["variable"], message: `${account.harness} reads ${allowed.join(" or ")}, not ${account.variable}` });
    }
  }
});
export type Account = z.infer<typeof accountSchema>;
/** A Codex account declares which provider may receive its credential. */
export function codexAccountIssue(name: string, account: Account, customProvider: boolean): string | undefined {
  if (account.harness !== "codex") return undefined;
  const customKey = "variable" in account && account.variable === CODEX_PROVIDER_KEY;
  if (customProvider && !customKey) return `account ${name}: LEVERET_CODEX_BASE_URL requires variable: ${CODEX_PROVIDER_KEY}`;
  if (!customProvider && customKey) return `account ${name}: ${CODEX_PROVIDER_KEY} requires LEVERET_CODEX_BASE_URL`;
}

/** A pool member: a route, run on an account (or, without one, on the host's default login for its harness). */
export const poolMemberSchema = routeSchema.extend({ account: z.string().min(1).optional() }).strict();
export type PoolMember = z.infer<typeof poolMemberSchema>;
/**
 * How a pool picks the member for each session, skipping members a rate limit (or a failed start) took out:
 * `failover` the first, `round-robin` the next in turn, `load-balance` the one with the fewest sessions in flight,
 * `reset-aware` the one whose unused weekly quota is soonest lost to its reset, `vendor-fallback-reset-aware` likewise
 * but only among the members on the harness of the first one that is in and has room.
 */
export const POOL_STRATEGIES = ["failover", "round-robin", "load-balance", "reset-aware", "vendor-fallback-reset-aware"] as const;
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
/** The steps of lens discovery before the lenses. */
export const LENS_STEPS = ["select"] as const;
/** The steps of lens discovery after the lenses: the probe, then the same/different check (`merge`); each runs on the verifier's route and web policy unless given its own. */
export const VERIFIER_STEPS = ["merge", "probe"] as const;
/** The agent that turns maintainers' replies into learnings, outside any review: on the verifier's route unless given its own, and never with web access. */
export const LEARN_AGENT = "learn";
/** The error for a name that is no agent: a removed lens names the lens that took over its job, any other name `valid`. */
export const unknownAgent = (name: string, valid?: string): string => {
  const hint = MERGED_INTO.has(name) ? `merged into ${MERGED_INTO.get(name)}` : valid;
  return `unknown agent ${name}${hint ? ` (${hint})` : ""}`;
};
/** Every agent a route can name: the legs, the verifier, the lens steps, each lens (a lens may share a leg's name) and the learn agent. */
export const ROUTED_PHASES: readonly string[] = [...new Set([...LEG_PHASES, ...LENS_STEPS, ...VERIFIER_STEPS, ...LENS_NAMES, LEARN_AGENT])];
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
        for (const name of Object.keys(routes)) if (!ROUTED_PHASES.includes(name)) ctx.addIssue({ code: "custom", path: [name], message: unknownAgent(name) });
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
  return mode === "single" ? ["verifier"] : mode === "lenses/v1" ? [...LENS_NAMES, ...LENS_STEPS, ...VERIFIER_STEPS, "verifier"] : LEG_PHASES;
}
export type ModelRoutingConfig = z.infer<typeof routingSchema>;

/** The host's effort cap (`LEVERET_MAX_EFFORT`), which every route is held to at launch (`harnessEffort`). */
export function effortCap(cap: string | undefined): Effort | undefined {
  // unset is no cap; a blank value is a typo, refused like any other unknown level
  if (cap === undefined) return undefined;
  if (!EFFORT_LEVELS.includes(cap as Effort)) throw new Error(`LEVERET_MAX_EFFORT must be one of ${EFFORT_LEVELS.join(", ")}, not ${cap}`);
  return cap as Effort;
}

export function discoveryScheduler(value: string | undefined, boundValue: string | undefined): DiscoveryScheduler {
  const id = value ?? "serial/v1";
  if (!DISCOVERY_SCHEDULERS.includes(id as DiscoverySchedulerId)) throw new Error(`invalid discovery scheduler: ${id}`);
  const bound = id === "serial/v1" ? 1 : Number(boundValue ?? "3");
  if (!Number.isSafeInteger(bound) || bound < 1 || bound > MAX_DISCOVERY_CONCURRENCY) throw new Error(`discovery concurrency bound must be an integer from 1 through ${MAX_DISCOVERY_CONCURRENCY}`);
  return { id: id as DiscoverySchedulerId, concurrency_bound: bound };
}

/** A worker's duration runs from its input's start to its end, so it counts any wait inside: for an account slot or out of a rate limit. */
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

/** Unrouted lens steps use the harness's small model, or the configured pool for a custom Codex provider. */
export function stepDefault(pool: RoutePool, env: NodeJS.ProcessEnv): RoutePool | undefined {
  const harness = pool.routes[0]!.harness;
  if (harness === "codex" && codexProviderUrl(env)) return pool;
  const small = SMALL_MODELS[harness];
  return small ? onePool({ harness, ...small }) : undefined;
}

export async function loadModelRouting(
  repo: string,
  path: string | undefined,
  expectedSha256: string | undefined,
  fallback: ModelRoute,
  env: NodeJS.ProcessEnv = {},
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
  const steps: readonly string[] = [...LENS_STEPS, ...VERIFIER_STEPS];
  const pools: Partial<Record<RoutedPhase, RoutePool>> = Object.fromEntries(ROUTED_PHASES.filter((phase) => !steps.includes(phase)).map((phase) => [phase,
    config.mode === "fixed" ? config.route : config.routes[phase] ?? onePool(fallback)]));
  for (const step of [...VERIFIER_STEPS, LEARN_AGENT]) pools[step] = (config.mode === "routed" ? config.routes[step] : undefined) ?? pools.verifier;
  // Selection uses its own pool when configured, otherwise the default for the runner's primary route.
  const small = stepDefault(config.mode === "fixed" ? config.route : onePool(fallback), env);
  for (const step of LENS_STEPS) {
    const pool = (config.mode === "routed" ? config.routes[step] : undefined) ?? small;
    if (pool) pools[step] = pool;
  }
  const routes = Object.fromEntries(Object.entries(pools).map(([phase, pool]) => [phase, routeOf(pool!.routes[0]!)])) as Record<RoutedPhase, ModelRoute>;
  return { config, sha256: actualSha256, source, routes, pools, accounts: config.accounts ?? {} };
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
  // null in lenses/v1, which starts every selected lens at once
  scheduler: z.object({ id: z.enum(DISCOVERY_SCHEDULERS), concurrency_bound: z.number().int().min(1).max(MAX_DISCOVERY_CONCURRENCY) }).strict().nullable(),
  routing: z.object({ schema: z.literal(MODEL_ROUTING_SCHEMA), sha256 }).strict(),
  identities: identitiesSchema,
  reference_hardware: z.string().min(1),
  trial_ids: z.array(z.string().min(1)).length(5),
  cold_trial_id: z.string().min(1),
}).strict().superRefine((configuration, ctx) => {
  if (configuration.discovery_mode === "lenses/v1" && configuration.scheduler !== null) ctx.addIssue({ code: "custom", path: ["scheduler"], message: "lenses/v1 takes no scheduler: set it to null" });
  if (configuration.discovery_mode !== "lenses/v1" && configuration.scheduler === null) ctx.addIssue({ code: "custom", path: ["scheduler"], message: `${configuration.discovery_mode} needs a scheduler` });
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
export function experimentVariableIdentity(discoveryMode: string, scheduler: DiscoveryScheduler | null, routingSha256: string): string {
  return digest(stable({ discovery_mode: discoveryMode, scheduler, routing_sha256: routingSha256 }));
}
