import { LEARN_AGENT, ROUTED_PHASES, VERIFIER_STEPS, unknownAgent, type RoutedPhase } from "./experiment.js";

/**
 * Web access per agent. Each agent is one harness launch, named as the model-routing file names its route; in
 * single discovery the review phase runs on the verifier's route, and so under its policy; the lens merge and probe
 * take the verifier's policy unless one is set for them. `off` leaves the
 * agent's container only its model provider (through the egress proxy) and turns the harness's web tools off.
 */
export type Web = "on" | "off";
export type WebSource = "default" | "flag" | "env" | ".leveret.yml";
export interface AgentWeb { web: Web; source: WebSource }
export type WebPolicy = Record<RoutedPhase, AgentWeb>;

export const WEB_AGENTS: readonly RoutedPhase[] = ROUTED_PHASES.filter((name) => name !== LEARN_AGENT);
const AGENT_LIST = `${WEB_AGENTS.slice(0, -1).join(", ")} or ${WEB_AGENTS.at(-1)}`;

function web(value: unknown, what: string): Web {
  if (value === "on" || value === "off") return value;
  throw new Error(`${what} must be on or off, not ${String(value)}`);
}

function agent(name: string, what: string): RoutedPhase {
  if (!WEB_AGENTS.includes(name as RoutedPhase)) throw new Error(`${what}: ${unknownAgent(name, AGENT_LIST)}`);
  return name as RoutedPhase;
}

function agentSettings(entries: readonly string[], what: string): Partial<Record<RoutedPhase, Web>> {
  const settings: Partial<Record<RoutedPhase, Web>> = {};
  for (const entry of entries) {
    const at = entry.indexOf("=");
    if (at <= 0) throw new Error(`${what} takes name=on|off, not ${entry}`);
    settings[agent(entry.slice(0, at), what)] = web(entry.slice(at + 1), what);
  }
  return settings;
}

/**
 * The operator's policy: per agent, `--web-agent`, then `LEVERET_WEB_AGENTS`, then `--web`, then `LEVERET_WEB`,
 * then on. A setting for one agent beats the global one; at the same level the flag beats the environment.
 */
export function operatorWeb(params: { web?: string; webAgents?: readonly string[] }, env: Record<string, string | undefined>): WebPolicy {
  const flagAgents = agentSettings(params.webAgents ?? [], "--web-agent");
  const envAgents = agentSettings(env.LEVERET_WEB_AGENTS ? env.LEVERET_WEB_AGENTS.split(",").map((entry) => entry.trim()).filter(Boolean) : [], "LEVERET_WEB_AGENTS");
  const global: AgentWeb = params.web !== undefined ? { web: web(params.web, "--web"), source: "flag" }
    : env.LEVERET_WEB ? { web: web(env.LEVERET_WEB, "LEVERET_WEB"), source: "env" }
    : { web: "on", source: "default" };
  const own = (name: RoutedPhase): AgentWeb | undefined => flagAgents[name] ? { web: flagAgents[name], source: "flag" }
    : envAgents[name] ? { web: envAgents[name], source: "env" }
    : undefined;
  const inherits: readonly string[] = VERIFIER_STEPS;
  return Object.fromEntries(WEB_AGENTS.map((name) => [name, own(name) ?? (inherits.includes(name) ? own("verifier") : undefined) ?? global])) as WebPolicy;
}

/**
 * Applies the trusted base commit's `.leveret.yml` (`review.web`, `review.webAgents`): it can turn web access
 * off, never on. The pull request head's copy is never read (`materializeTrustedReviewState`).
 */
export function narrowWeb(policy: WebPolicy, review: { web?: unknown; webAgents?: unknown }): WebPolicy {
  const off = new Set<RoutedPhase>();
  if (review.web !== undefined && web(review.web, ".leveret.yml review.web") === "off") for (const name of WEB_AGENTS) off.add(name);
  if (review.webAgents !== undefined) {
    if (!review.webAgents || typeof review.webAgents !== "object" || Array.isArray(review.webAgents)) throw new Error(".leveret.yml review.webAgents must map agents to on or off");
    for (const [name, value] of Object.entries(review.webAgents)) {
      const what = ".leveret.yml review.webAgents";
      const named = agent(name, what);
      if (web(value, what) === "off") off.add(named);
    }
    if (off.has("verifier")) for (const step of VERIFIER_STEPS) if (!(step in review.webAgents)) off.add(step);
  }
  return Object.fromEntries(WEB_AGENTS.map((name) => [name,
    off.has(name) && policy[name].web === "on" ? { web: "off", source: ".leveret.yml" } : policy[name],
  ])) as WebPolicy;
}
