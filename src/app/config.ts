import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { HARNESS_IDS } from "../runner/harness.js";
import { checkEffort } from "../runner/harness-env.js";
import { checkedAgents, checkEffortCap, discoveryAgents, EFFORT_LEVELS, LEG_PHASES, LENS_STEPS, MODEL_ROUTING_SCHEMA, ROUTED_PHASES, routeSchema, stepDefault, type ModelRoute, type RoutedPhase } from "../runner/experiment.js";
import { resolveSandbox } from "../runner/container.js";
import { parseDuration, runtimeConfig } from "../runner/runner.js";

// The server's own configuration file: host-owned, outside any reviewed checkout. Each setting stands for one
// LEVERET_* variable the App and the runner already read, so the file is applied as an environment overlay and
// checked by the same parsers. The App re-reads it at the start of every review: an edit applies to the next review
// without a restart, and a review in flight keeps the settings it started with.

const SERVER_CONFIG_SCHEMA = "leveret.server-config/v1";

const onOff = z.enum(["on", "off"]);
const duration = z.string().refine((value) => (parseDuration(value) ?? 0) > 0, "a duration above zero, such as 30m, 2h or 90");
const effort = z.enum(EFFORT_LEVELS);
const agent = z.enum(ROUTED_PHASES as [string, ...string[]]);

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
    web: onOff.optional(),
    webAgents: z.partialRecord(agent, onOff).optional(),
    /** Per-phase (and per-lens) routes; a phase without one runs on the default harness, model and effort. */
    routes: z.partialRecord(agent, routeSchema).optional(),
    cache: z.boolean().optional(),
  }).strict().optional(),
}).strict();

export type ServerConfig = z.infer<typeof configSchema>;

export interface LoadedConfig {
  /** Where the file was looked for, and its SHA-256 when it exists. */
  path: string;
  sha256: string | null;
  /** The LEVERET_* (and PORT) values the file sets, to lay over the process environment. */
  env: Record<string, string>;
  /** The routing file the runner gets when the file names routes (`leveret.model-routing/v2`), and its SHA-256. */
  routing: { body: string; sha256: string; routes: Record<RoutedPhase, ModelRoute> } | null;
}

const empty = (path: string): LoadedConfig => ({ path, sha256: null, env: {}, routing: null });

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
    LEVERET_RUNNER_HARNESS: review?.harness,
    LEVERET_RUNNER_MODEL: review?.model,
    LEVERET_RUNNER_EFFORT: review?.effort,
    LEVERET_MAX_EFFORT: review?.maxEffort,
    LEVERET_DISCOVERY_MODE: review?.discovery?.mode,
    LEVERET_DISCOVERY_SCHEDULER: review?.discovery?.scheduler,
    LEVERET_DISCOVERY_CONCURRENCY: review?.discovery?.concurrency?.toString(),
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
  let body: string;
  try {
    body = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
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
  const conflicts = [
    ...Object.keys(env).filter((name) => processEnv[name] !== undefined),
    ...(routes && processEnv.LEVERET_MODEL_ROUTING !== undefined ? ["LEVERET_MODEL_ROUTING"] : []),
  ];
  if (conflicts.length > 0) throw new Error(`${path} and the environment both set ${conflicts.join(", ")}: keep one`);
  // the checks a review would make, made now: a file that loads is a file every review accepts
  const effective = { ...processEnv, ...env };
  const runtime = runtimeConfig({}, effective);
  if (env.LEVERET_CONTAINER_RUNTIME) resolveSandbox({ runtime: env.LEVERET_CONTAINER_RUNTIME });
  const fallback: ModelRoute = { harness: runtime.harness, model: runtime.model, effort: runtime.effort };
  let routing: LoadedConfig["routing"] = null;
  if (routes) {
    if (runtime.discoveryMode === "single") throw new Error(`${path}: review.routes needs review.discovery.mode specialized/v1 or lenses/v1`);
    for (const [phase, route] of Object.entries(routes)) {
      try {
        checkEffort(route!.harness, route!.effort);
      } catch (error) {
        throw new Error(`${path}: review.routes.${phase}: ${(error as Error).message}`);
      }
    }
    // a routed file names every leg; a lens without a route runs on the default one, as the runner does
    const named = { ...Object.fromEntries(LEG_PHASES.map((phase) => [phase, fallback])), ...routes } as Record<RoutedPhase, ModelRoute>;
    const routingBody = `${JSON.stringify({ schema: MODEL_ROUTING_SCHEMA, mode: "routed", routes: named })}\n`;
    routing = { body: routingBody, sha256: createHash("sha256").update(routingBody).digest("hex"), routes: named };
  }
  const phases = Object.fromEntries(ROUTED_PHASES.map((phase) => [phase, routing?.routes[phase] ?? fallback])) as Record<RoutedPhase, ModelRoute>;
  if (runtime.discoveryMode === "lenses/v1" && !processEnv.LEVERET_MODEL_ROUTING) {
    // the steps' default is the harness's small model, as at each review; a harness without one needs them routed
    const unrouted = LENS_STEPS.filter((step) => !routing?.routes[step]);
    const small = stepDefault(runtime.harness);
    if (unrouted.length && !small) throw new Error(`${path}: lenses/v1 needs review.routes for ${unrouted.join(" and ")}: ${runtime.harness} has no small model Leveret knows for them`);
    for (const step of unrouted) phases[step] = small!;
  }
  // Antigravity keeps its web tools whatever the policy: the runner refuses it for an agent without web access.
  // A routing file from the environment carries its own routes, which the runner checks at each review.
  const active = discoveryAgents(runtime.discoveryMode);
  const webless = processEnv.LEVERET_MODEL_ROUTING ? undefined : active.find((phase) => runtime.web[phase].web === "off" && phases[phase].harness === "antigravity");
  if (webless) throw new Error(`${path}: ${webless} runs on antigravity, which cannot run without web access`);
  // a routing file from the environment carries its own routes, which the runner holds to the cap at each review
  if (!processEnv.LEVERET_MODEL_ROUTING) checkEffortCap(Object.fromEntries(checkedAgents(runtime.discoveryMode).map((phase) => [phase, phases[phase]!])), effective.LEVERET_MAX_EFFORT);
  return { path, sha256: createHash("sha256").update(body).digest("hex"), env, routing };
}

/** The runner's routing file for one review, written to `dir`, as the variables that hand it over. */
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
