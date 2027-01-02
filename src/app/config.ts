import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { HARNESS_IDS } from "../runner/harness.js";
import { codexProviderUrl, EFFORT_LEVELS } from "../runner/harness-env.js";
import {
  accountIssues,
  accountSchema,
  codexAccountIssue,
  discoveryAgents,
  effortCap,
  LEARN_AGENT,
  LEG_PHASES,
  LENS_STEPS,
  VERIFIER_STEPS,
  MODEL_ROUTING_SCHEMA,
  onePool,
  poolSchema,
  ROUTED_PHASES,
  unknownAgent,
  stepDefault,
  type Account,
  type ModelRoute,
  type RoutedPhase,
  type RoutePool,
} from "../runner/experiment.js";
import { readSecretFile } from "../runner/pools.js";
import { resolveSandbox } from "../runner/container.js";
import { parseDuration, runtimeConfig } from "../runner/runner.js";
import { DEFAULT_PRICES, type PriceTable } from "./prices.js";

// The server's own configuration file: host-owned, outside any reviewed checkout. Most settings stand for one
// LEVERET_* variable the App and the runner already read, so the file is applied as an environment overlay and
// checked by the same parsers; the default route reaches the runner as its flags, and routes as its routing file. The App re-reads it at the start of every review: an edit applies to the next review
// without a restart, and a review in flight keeps the settings it started with.

const SERVER_CONFIG_SCHEMA = "leveret.server-config/v1";
/** The review history's default retention. */
export const HISTORY_DAYS = 30;
/** The runner's default budget: the review's phases and their waits on a provider's limits, up to an hour each (#240). */
export const RUNNER_TIMEOUT_MS = 180 * 60_000;

const onOff = z.enum(["on", "off"]);
const duration = z.string().refine((value) => (parseDuration(value) ?? 0) > 0, "a duration above zero, such as 30m, 2h or 90");
const effort = z.enum(EFFORT_LEVELS);
const agent = z.enum(ROUTED_PHASES as [string, ...string[]]);
/** A key that is no agent fails with its name, and a removed lens with the lens that took over its job. */
const agentKey = { error: (issue: { code?: string; input?: unknown }) => (issue.code === "invalid_key" ? unknownAgent(String(issue.input)) : undefined) };
const name = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "letters, digits, '.', '_' and '-'");
const usd = z.number().min(0).max(1e4);
const prices = { input: usd, cacheRead: usd, cacheWrite: usd, output: usd };
const login = z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/, "a GitHub login");
export const repository = z.string().regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/, "owner/name");
const absolute = z.string().refine(isAbsolute, "an absolute path");
const localSchema = z.object({
  /** Where the GitHub token lives: a variable or a 0600 file. Without either, `gh auth token`. Read at startup. */
  token: z.union([z.object({ env: z.string().min(1) }).strict(), z.object({ file: absolute }).strict()]).optional(),
  /** `comment` publishes the review as the App does; `draft` leaves it pending for the account to edit and submit. */
  publish: z.enum(["comment", "draft"]).optional(),
  /** How often each repository is read: 10s to a day (a timer longer than about 24 days fires at once). */
  poll: duration.refine((value) => { const ms = parseDuration(value) ?? 0; return ms >= 10_000 && ms <= 24 * 3_600_000; }, "from 10s to 24h").optional(),
  /** Who may ask for a review with `@<login> review`; the token's own account when unset. */
  commandsFrom: z.array(login).optional(),
  repositories: z.array(z.object({
    repo: repository,
    /** `auto` reviews every push to an open pull request; `requested` only a review requested from the account. */
    trigger: z.enum(["auto", "requested"]).optional(),
  }).strict()).min(1),
}).strict();
export type LocalConfig = z.infer<typeof localSchema>;
const modelPrice = z.object({ ...prices, longContext: z.object({ above: z.number().int().positive(), ...prices }).strict().optional() }).strict();

const configSchema = z.object({
  schema: z.literal(SERVER_CONFIG_SCHEMA),
  server: z.object({
    /** Read at startup: a change needs a restart. */
    port: z.number().int().min(1).max(65535).optional(),
    publicUrl: z.url().optional(),
  }).strict().optional(),
  runner: z.object({
    command: z.string().trim().min(1).optional(),
    /** The whole runner process's budget. */
    timeout: duration.optional(),
    /** Each phase's budget. */
    phaseMaxTime: duration.optional(),
    containerRuntime: z.string().min(1).optional(),
    containerMemory: z.string().min(1).optional(),
    containerCpus: z.number().positive().optional(),
    requireIndexes: z.boolean().optional(),
  }).strict().optional(),
  review: z.object({
    auto: z.boolean().optional(),
    /** How long a pull request must be quiet (no push, review request or reply) before a review starts. */
    settle: duration.optional(),
    harness: z.enum(HARNESS_IDS).optional(),
    model: z.string().min(1).optional(),
    effort: effort.optional(),
    /** No phase may think harder than this, whatever its route says. */
    maxEffort: effort.optional(),
    discovery: z.object({
      mode: z.string().min(1).optional(),
      scheduler: z.string().min(1).optional(),
      concurrency: z.number().int().positive().optional(),
    }).strict().optional(),
    /** The most model sessions in flight on one account, across every review on the host. */
    accountConcurrency: z.number().int().positive().optional(),
    web: onOff.optional(),
    webAgents: z.partialRecord(agent, onOff, agentKey).optional(),
    /**
     * Per-phase (and per-lens) routes, each a pool: `{ strategy, routes: [members] }`. A phase without one runs on
     * the default harness, model and effort, as a one-member pool.
     */
    routes: z.partialRecord(agent, poolSchema, agentKey).optional(),
    cache: z.boolean().optional(),
  }).strict().optional(),
  dashboard: z.object({
    /** How many days an operator stays signed in to the dashboard without using it. Read at startup. */
    sessionDays: z.number().int().min(1).max(365).optional(),
  }).strict().optional(),
  history: z.object({
    /** How many days finished reviews, their pipelines and their agents' output stay on disk for the dashboard. */
    days: z.number().int().min(1).max(3650).optional(),
  }).strict().optional(),
  /**
   * USD per million tokens, per model as its harness names it: each entry replaces the shipped one (src/app/prices.ts).
   * The dashboard's cost estimates use them.
   */
  prices: z.record(z.string().min(1).max(160), modelPrice).optional(),
  /** Where each account's secret lives: a variable name, a 0600 file or a login file, never the secret. */
  accounts: z.record(name, accountSchema).optional(),
  /** Local mode: no App; the server reads these repositories as a GitHub account and reviews as it. Read at startup. */
  local: localSchema.optional(),
}).strict();

export type ServerConfig = z.infer<typeof configSchema>;

export interface LoadedConfig {
  /** Where the file was looked for, and its SHA-256 when it exists. */
  path: string;
  sha256: string | null;
  /** Whether pull request events may start reviews on this server. */
  autoReview: boolean;
  /** How many days the dashboard's review history is kept (`history.days`). */
  historyDays: number;
  /** The model price table: the shipped prices with the file's `prices` over them. */
  prices: PriceTable;
  /** The LEVERET_* (and PORT) values the file sets, to lay over the process environment. */
  env: Record<string, string>;
  /** The default route's settings the file makes (`review.harness`, `model` and `effort`), handed to the runner as its flags. */
  route: Partial<ModelRoute>;
  /** The routing file the runner gets when the file names routes (`leveret.model-routing/v3`), and its SHA-256. */
  routing: { body: string; sha256: string; routes: Record<RoutedPhase, RoutePool> } | null;
  /** The `local` section: present, the server runs in local mode. */
  local: LocalConfig | null;
}

const empty = (path: string): LoadedConfig => ({ path, sha256: null, autoReview: true, historyDays: HISTORY_DAYS, prices: DEFAULT_PRICES, env: {}, route: {}, routing: null, local: null });

/** Settings only the file makes: a variable that once made one refuses to start, naming the key that replaced it. */
const REMOVED_VARIABLES: Record<string, string> = {
  LEVERET_RUNNER_HARNESS: "review.harness",
  LEVERET_RUNNER_MODEL: "review.model",
  LEVERET_RUNNER_EFFORT: "review.effort",
  LEVERET_MODEL_ROUTING: "review.routes",
  LEVERET_MODEL_ROUTING_SHA256: "review.routes",
};

/** The runner's argv: its command, then the flags of the file's default route, for the settings it makes. */
export const runnerArgv = (command: string, { route }: LoadedConfig): string[] =>
  [...command.split(" "), ...(["harness", "model", "effort"] as const).flatMap((key) => route[key] ? [`--${key}`, route[key]] : [])];

function overlay(config: ServerConfig): Record<string, string | undefined> {
  const { server, runner, review } = config;
  const flag = (value: boolean | undefined): string | undefined => value === undefined ? undefined : value ? "1" : "0";
  return {
    PORT: server?.port?.toString(),
    LEVERET_PUBLIC_URL: server?.publicUrl,
    LEVERET_RUNNER: runner?.command,
    LEVERET_RUNNER_TIMEOUT_MS: runner?.timeout === undefined ? undefined : String(parseDuration(runner.timeout)),
    LEVERET_RUNNER_MAX_TIME: runner?.phaseMaxTime,
    LEVERET_CONTAINER_RUNTIME: runner?.containerRuntime,
    LEVERET_CONTAINER_MEMORY: runner?.containerMemory,
    LEVERET_CONTAINER_CPUS: runner?.containerCpus?.toString(),
    LEVERET_REQUIRE_INDEXES: flag(runner?.requireIndexes),
    LEVERET_SETTLE_MS: review?.settle === undefined ? undefined : String(parseDuration(review.settle)),
    LEVERET_MAX_EFFORT: review?.maxEffort,
    LEVERET_DISCOVERY_MODE: review?.discovery?.mode,
    LEVERET_DISCOVERY_SCHEDULER: review?.discovery?.scheduler,
    LEVERET_DISCOVERY_CONCURRENCY: review?.discovery?.concurrency?.toString(),
    LEVERET_ACCOUNT_CONCURRENCY: review?.accountConcurrency?.toString(),
    LEVERET_WEB: review?.web,
    LEVERET_WEB_AGENTS: review?.webAgents ? Object.entries(review.webAgents).map(([agent, web]) => `${agent}=${web}`).join(",") : undefined,
    LEVERET_CACHE: flag(review?.cache),
  };
}

/** The variables the file can set: one set in the environment instead is a candidate to move into the file. */
export const CONFIG_VARIABLES = Object.keys(overlay({ schema: SERVER_CONFIG_SCHEMA }));

/**
 * Reads and checks the configuration file. A missing file is an empty configuration. A setting the file and the
 * process environment both make is an error, never a silent choice; so is any value a review would refuse.
 */
export async function loadServerConfig(path: string, processEnv: NodeJS.ProcessEnv): Promise<LoadedConfig> {
  for (const [name, key] of Object.entries(REMOVED_VARIABLES)) {
    if (processEnv[name] !== undefined) throw new Error(`${name} was removed: set ${key} in ${path} instead`);
  }
  const customCodex = Boolean(codexProviderUrl(processEnv));
  let body: string;
  try {
    body = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    checkRunnerCommand(path, processEnv.LEVERET_RUNNER);
    // the environment alone must pass the checks a review makes, as a file's settings do
    runtimeConfig({}, processEnv);
    if (customCodex) throw new Error(`${path}: LEVERET_CODEX_BASE_URL requires an explicit Codex model`);
    return empty(path);
  }
  let parsed;
  try {
    parsed = configSchema.safeParse(parse(body));
  } catch (error) {
    throw new Error(`${path}: ${String(error)}`);
  }
  if (!parsed.success) throw new Error(`${path}: ${z.prettifyError(parsed.error)}`);
  const config = parsed.data;
  const env = Object.fromEntries(Object.entries(overlay(config)).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const routes = config.review?.routes;
  const conflicts = Object.keys(env).filter((name) => processEnv[name] !== undefined);
  if (conflicts.length > 0) throw new Error(`${path} and the environment both set ${conflicts.join(", ")}: keep one`);
  // the checks a review would make, made now: a file that loads is a file every review accepts
  const effective = { ...processEnv, ...env };
  const route: Partial<ModelRoute> = { harness: config.review?.harness, model: config.review?.model, effort: config.review?.effort };
  checkRunnerCommand(path, effective.LEVERET_RUNNER);
  const runtime = runtimeConfig(route, effective);
  if (env.LEVERET_CONTAINER_RUNTIME) resolveSandbox({ runtime: env.LEVERET_CONTAINER_RUNTIME });
  // single discovery runs every phase on the verifier's route, so only that one may be named
  const single = runtime.discoveryMode === "single";
  const misrouted = single ? Object.keys(routes ?? {}).find((phase) => phase !== "verifier") : undefined;
  if (misrouted) throw new Error(`${path}: review.routes.${misrouted} needs review.discovery.mode specialized/v1 or lenses/v1`);
  const accounts = config.accounts ?? {};
  const named = routes as Partial<Record<RoutedPhase, RoutePool>> | undefined;
  const [accountIssue] = accountIssues(Object.values(named ?? {}) as RoutePool[], accounts);
  if (accountIssue) throw new Error(`${path}: review.routes: ${accountIssue}`);
  const token = config.local?.token;
  if (token && "env" in token && !processEnv[token.env]) throw new Error(`${path}: local.token: ${token.env} is not set`);
  if (token && "file" in token) await readSecretFile(token.file).catch((error: Error) => { throw new Error(`${path}: local.token: ${error.message}`); });
  const fallback = onePool(runtime);
  const steps: readonly string[] = [...LENS_STEPS, ...VERIFIER_STEPS];
  const pools: Partial<Record<RoutedPhase, RoutePool>> = Object.fromEntries(ROUTED_PHASES.filter((phase) => !steps.includes(phase))
    .map((phase) => [phase, (single ? named?.verifier : named?.[phase]) ?? fallback]));
  for (const step of [...VERIFIER_STEPS, LEARN_AGENT]) pools[step] = named?.[step] ?? pools.verifier;
  // The runner uses the same default when no lens step pool is configured.
  const small = stepDefault(fallback, effective);
  for (const step of LENS_STEPS) {
    const pool = named?.[step] ?? small;
    if (pool) pools[step] = pool;
  }
  const unrouted = LENS_STEPS.filter((step) => !pools[step]);
  if (runtime.discoveryMode === "lenses/v1" && unrouted.length) {
    throw new Error(`${path}: lenses/v1 needs review.routes for ${unrouted.join(" and ")}: ${runtime.harness} has no small model Leveret knows for them`);
  }
  const active = discoveryAgents(runtime.discoveryMode);
  for (const phase of new Set([...active, LEARN_AGENT, ...Object.keys(named ?? {})])) {
    for (const member of pools[phase]?.routes ?? []) {
      if (member.harness !== "codex") continue;
      const where = `${path}: review.routes.${phase}`;
      if (customCodex && !member.model) throw new Error(`${where}: LEVERET_CODEX_BASE_URL requires an explicit Codex model`);
      if (member.account) {
        const issue = codexAccountIssue(member.account, accounts[member.account]!, customCodex);
        if (issue) throw new Error(`${where}: ${issue}`);
        if (customCodex) codexProviderUrl(processEnv, true);
      }
    }
  }
  await checkAccounts(path, accounts, processEnv);
  let routing: LoadedConfig["routing"] = null;
  if (named) {
    const used = [...new Set(Object.values(named).flatMap((pool) => pool!.routes.flatMap((member) => member.account ?? [])))].sort();
    // a routed file names every leg; a lens without a pool runs on the default one, as the runner does
    const routed = { ...Object.fromEntries(LEG_PHASES.map((phase) => [phase, pools[phase]!])), ...named } as Record<RoutedPhase, RoutePool>;
    const routingBody = `${JSON.stringify({
      schema: MODEL_ROUTING_SCHEMA,
      ...(single ? { mode: "fixed", route: pools.verifier } : { mode: "routed", routes: routed }),
      ...(used.length > 0 ? { accounts: Object.fromEntries(used.map((account) => [account, accounts[account]!])) } : {}),
    })}\n`;
    routing = { body: routingBody, sha256: createHash("sha256").update(routingBody).digest("hex"), routes: single ? { verifier: pools.verifier! } : routed };
  }
  // Antigravity keeps its web tools whatever the policy: the runner refuses it for an agent without web access.
  const webless = active.find((phase) => runtime.web[phase].web === "off" && pools[phase]?.routes.some((route) => route.harness === "antigravity"));
  if (webless) throw new Error(`${path}: ${webless} runs on antigravity, which cannot run without web access`);
  effortCap(effective.LEVERET_MAX_EFFORT);
  return { path, sha256: createHash("sha256").update(body).digest("hex"), autoReview: config.review?.auto ?? true, historyDays: config.history?.days ?? HISTORY_DAYS, prices: { ...DEFAULT_PRICES, ...config.prices }, env, route, routing, local: config.local ?? null };
}

/**
 * The dashboard's own setting, read without the App's checks: the dashboard runs without the App's account secrets,
 * and reads nothing else from the file. A missing file or key is unset.
 */
export async function dashboardSessionDays(path: string): Promise<number | undefined> {
  let body: string;
  try {
    body = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const parsed = configSchema.shape.dashboard.safeParse((parse(body) as { dashboard?: unknown } | null)?.dashboard);
  if (!parsed.success) throw new Error(`${path}: dashboard: ${z.prettifyError(parsed.error)}`);
  return parsed.data?.sessionDays;
}

/** One source for the route and discovery: flags in the runner command would silently beat the file's, or stand in for it. */
function checkRunnerCommand(path: string, command: string | undefined): void {
  const inline = command?.split(" ").find((arg) => /^--(harness|model|effort|discovery-(mode|scheduler|concurrency))(=|$)/.test(arg));
  if (inline) throw new Error(`${path}: the runner command sets ${inline.split("=")[0]}: set review.${inline.slice(2).split("=")[0]!.replace("-", ".")} in the file instead`);
}

/** Checks that every account's secret is where the account says: a set variable, a 0600 regular file, a login file. */
async function checkAccounts(path: string, accounts: Record<string, Account>, processEnv: NodeJS.ProcessEnv): Promise<void> {
  for (const [accountName, account] of Object.entries(accounts)) {
    const where = `${path}: accounts.${accountName}`;
    if ("env" in account) {
      if (!processEnv[account.env]) throw new Error(`${where}: ${account.env} is not set`);
    } else if ("file" in account) {
      // the runner's own read, so a file that loads is a file every review reads
      await readSecretFile(account.file).catch((error: Error) => { throw new Error(`${where}: ${error.message}`); });
    } else if (!(await stat(account.login).catch(() => undefined))?.isFile()) {
      throw new Error(`${where}: ${account.login} is not a file`);
    }
  }
}

/** One review's routing file, written to `dir`, as the variables that hand it to the runner; none without routes. */
export async function routingOverlay(config: LoadedConfig, dir: string): Promise<Record<string, string>> {
  if (!config.routing) return {};
  const path = join(dir, "model-routing.json");
  await writeFile(path, config.routing.body);
  return { LEVERET_MODEL_ROUTING: path, LEVERET_MODEL_ROUTING_SHA256: config.routing.sha256 };
}

/**
 * The server's live configuration. `start` loads it and throws on a bad file, so the server refuses to start;
 * `reload` re-reads it and, when the file no longer loads or has gone, keeps the last good configuration and reports
 * why. Reloads run one at a time, so an older read never replaces a newer one.
 */
export function configReloader(
  path: string,
  processEnv: NodeJS.ProcessEnv,
  events: { loaded(next: LoadedConfig): void; rejected(error: unknown, kept: LoadedConfig): void },
  load: typeof loadServerConfig = loadServerConfig,
) {
  let current = empty(path);
  let queue: Promise<unknown> = Promise.resolve();
  const reload = async (): Promise<LoadedConfig> => {
    try {
      const next = await load(path, processEnv);
      if (next.sha256 === null && current.sha256 !== null) throw new Error(`${path} is missing`);
      if (next.sha256 !== current.sha256) events.loaded(next);
      current = next;
    } catch (error) {
      events.rejected(error, current);
    }
    return current;
  };
  return {
    get current(): LoadedConfig { return current; },
    async start(): Promise<LoadedConfig> { current = await load(path, processEnv); return current; },
    reload(): Promise<LoadedConfig> {
      // a reload that failed outright still lets the next one run
      const done = queue.then(reload, reload);
      queue = done;
      return done;
    },
  };
}
