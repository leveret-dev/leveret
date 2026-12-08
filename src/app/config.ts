import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";
import { z } from "zod";
import { HARNESS_IDS } from "../runner/harness.js";
import { checkEffort } from "../runner/harness-env.js";
import { checkEffortCap, EFFORT_LEVELS, MODEL_ROUTING_SCHEMA, routeSchema, type ModelRoute, type RoutedPhase } from "../runner/experiment.js";
import { parseDuration, runtimeConfig } from "../runner/runner.js";
import { WEB_AGENTS } from "../runner/web.js";

// The server's own configuration file: host-owned, outside any reviewed checkout. Each setting stands for one
// LEVERET_* variable the App and the runner already read, so the file is applied as an environment overlay and
// checked by the same parsers. The App re-reads it at the start of every review: an edit applies to the next review
// without a restart, and a review in flight keeps the settings it started with.

export const SERVER_CONFIG_SCHEMA = "leveret.server-config/v1";

const onOff = z.enum(["on", "off"]);
const duration = z.string().refine((value) => parseDuration(value) !== null, "a duration such as 30m, 2h or 90");
const effort = z.enum(EFFORT_LEVELS);
const ROUTED_PHASES = ["correctness", "test-honesty", "contract-operability", "verifier"] as const satisfies readonly RoutedPhase[];

const configSchema = z.object({
  schema: z.literal(SERVER_CONFIG_SCHEMA),
  server: z.object({
    /** Read at startup: a change needs a restart. */
    port: z.number().int().min(1).max(65535).optional(),
    publicUrl: z.url().optional(),
  }).strict().optional(),
  runner: z.object({
    command: z.string().min(1).optional(),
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
    webAgents: z.partialRecord(z.enum(WEB_AGENTS), onOff).optional(),
    /** Per-phase routes; a phase without one runs on the default harness, model and effort. */
    routes: z.partialRecord(z.enum(ROUTED_PHASES), routeSchema).optional(),
    cache: z.boolean().optional(),
  }).strict().optional(),
}).strict();

export type ServerConfig = z.infer<typeof configSchema>;

export interface LoadedConfig {
  /** Where the file was looked for, and its SHA-256 when it exists. */
  path: string;
  sha256: string | null;
  config: ServerConfig | null;
  /** The LEVERET_* (and PORT) values the file sets, to lay over the process environment. */
  env: Record<string, string>;
  /** The routing file the runner gets when the file names routes (`leveret.model-routing/v2`). */
  routing: { schema: typeof MODEL_ROUTING_SCHEMA; mode: "routed"; routes: Record<RoutedPhase, ModelRoute> } | null;
}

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

/**
 * Reads and checks the configuration file. A missing file is an empty configuration. A setting the file and the
 * process environment both make is an error, never a silent choice; so is any value the runner would refuse.
 */
export async function loadServerConfig(path: string, processEnv: NodeJS.ProcessEnv): Promise<LoadedConfig> {
  let body: string;
  try {
    body = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { path, sha256: null, config: null, env: {}, routing: null };
  }
  const parsed = configSchema.safeParse(parse(body));
  if (!parsed.success) throw new Error(`${path}: ${z.prettifyError(parsed.error)}`);
  const config = parsed.data;
  const env = Object.fromEntries(Object.entries(overlay(config)).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const routes = config.review?.routes;
  const conflicts = [
    ...Object.keys(env).filter((name) => processEnv[name] !== undefined),
    ...(routes && processEnv.LEVERET_MODEL_ROUTING !== undefined ? ["LEVERET_MODEL_ROUTING"] : []),
  ];
  if (conflicts.length > 0) throw new Error(`${path} and the environment both set ${conflicts.join(", ")}: keep one`);
  // the runner's own parser decides what is valid
  const effective = { ...processEnv, ...env };
  const runtime = runtimeConfig({}, effective);
  let routing: LoadedConfig["routing"] = null;
  if (routes) {
    if (runtime.discoveryMode !== "specialized/v1") throw new Error(`${path}: review.routes needs review.discovery.mode specialized/v1`);
    for (const route of Object.values(routes)) checkEffort(route.harness, route.effort);
    const fallback: ModelRoute = { harness: runtime.harness, model: runtime.model, effort: runtime.effort };
    routing = { schema: MODEL_ROUTING_SCHEMA, mode: "routed", routes: Object.fromEntries(ROUTED_PHASES.map((phase) => [phase, routes[phase] ?? fallback])) as Record<RoutedPhase, ModelRoute> };
  }
  checkEffortCap(routing?.routes ?? { default: { harness: runtime.harness, model: runtime.model, effort: runtime.effort } }, effective.LEVERET_MAX_EFFORT);
  return { path, sha256: createHash("sha256").update(body).digest("hex"), config, env, routing };
}

/**
 * The server's live configuration. `start` loads it and throws on a bad file, so the server refuses to start;
 * `reload` re-reads it and, when the file no longer loads, keeps the last good configuration and reports why.
 */
export function configReloader(path: string, processEnv: NodeJS.ProcessEnv, events: { loaded(next: LoadedConfig, previous: LoadedConfig): void; rejected(error: unknown, kept: LoadedConfig): void }) {
  let current: LoadedConfig = { path, sha256: null, config: null, env: {}, routing: null };
  return {
    get current(): LoadedConfig { return current; },
    async start(): Promise<LoadedConfig> { current = await loadServerConfig(path, processEnv); return current; },
    async reload(): Promise<LoadedConfig> {
      try {
        const next = await loadServerConfig(path, processEnv);
        if (next.sha256 !== current.sha256) events.loaded(next, current);
        current = next;
      } catch (error) {
        events.rejected(error, current);
      }
      return current;
    },
  };
}
