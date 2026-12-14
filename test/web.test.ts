import { describe, expect, it } from "vitest";
import { narrowWeb, operatorWeb, WEB_AGENTS } from "../src/runner/web.js";

const all = (web: "on" | "off", source: string) => Object.fromEntries(WEB_AGENTS.map((agent) => [agent, { web, source }]));

describe("web policy", () => {
  it("is on for every agent by default", () => {
    expect(operatorWeb({}, {})).toEqual(all("on", "default"));
  });

  it("takes the global setting from --web or LEVERET_WEB, the flag winning", () => {
    expect(operatorWeb({ web: "off" }, {})).toEqual(all("off", "flag"));
    expect(operatorWeb({}, { LEVERET_WEB: "off" })).toEqual(all("off", "env"));
    expect(operatorWeb({ web: "on" }, { LEVERET_WEB: "off" })).toEqual(all("on", "flag"));
  });

  it("lets a per-agent setting override the global one, the flag winning over the environment for the same agent", () => {
    const policy = operatorWeb(
      { web: "off", webAgents: ["contract-operability=on", "verifier=off"] },
      { LEVERET_WEB_AGENTS: "verifier=on,correctness=on" },
    );
    expect(policy).toMatchObject({
      correctness: { web: "on", source: "env" },
      "test-honesty": { web: "off", source: "flag" },
      "contract-operability": { web: "on", source: "flag" },
      verifier: { web: "off", source: "flag" },
    });
  });

  it("rejects unknown agents and values, naming the valid ones", () => {
    expect(() => operatorWeb({ webAgents: ["review=off"] }, {})).toThrow(/--web-agent: unknown agent review \(correctness, test-honesty, contract-operability, verifier, select, merge, probe, architecture, claims-vs-code, .* or ui-behaviour\)/);
    expect(() => operatorWeb({}, { LEVERET_WEB_AGENTS: "no-such-lens=off" })).toThrow(/LEVERET_WEB_AGENTS: unknown agent no-such-lens/);
    // a lens merged into another names its successor
    expect(() => operatorWeb({}, { LEVERET_WEB_AGENTS: "external-contracts=off" })).toThrow("LEVERET_WEB_AGENTS: unknown agent external-contracts (merged into contracts)");
    // each lens is an agent of its own
    expect(operatorWeb({}, { LEVERET_WEB_AGENTS: "contracts=off" })["contracts"]).toEqual({ web: "off", source: "env" });
    expect(() => operatorWeb({ webAgents: ["verifier"] }, {})).toThrow(/--web-agent takes name=on\|off, not verifier/);
    expect(() => operatorWeb({ web: "false" }, {})).toThrow(/--web must be on or off, not false/);
    expect(() => operatorWeb({}, { LEVERET_WEB_AGENTS: "verifier=no" })).toThrow(/LEVERET_WEB_AGENTS must be on or off, not no/);
  });

  it("lets the trusted base .leveret.yml narrow web access, never widen it", () => {
    const operator = operatorWeb({ webAgents: ["verifier=off"] }, {});
    expect(narrowWeb(operator, {})).toEqual(operator);
    expect(narrowWeb(operator, { web: "off" })).toEqual({ ...all("off", ".leveret.yml"), verifier: { web: "off", source: "flag" }, merge: { web: "off", source: "flag" }, probe: { web: "off", source: "flag" } });
    expect(narrowWeb(operator, { webAgents: { correctness: "off", verifier: "on" } })).toEqual({
      ...operator,
      correctness: { web: "off", source: ".leveret.yml" },
    });
    // "on" never widens what the operator turned off.
    expect(narrowWeb(operatorWeb({ web: "off" }, {}), { web: "on", webAgents: { verifier: "on" } })).toEqual(all("off", "flag"));
    // `on` in the base file narrows nothing either.
    expect(narrowWeb(operator, { web: "on", webAgents: { correctness: "on" } })).toEqual(operator);
  });

  it("gives the merge and the probe the verifier's policy unless set for them", () => {
    const inherited = operatorWeb({ webAgents: ["verifier=off"] }, {});
    expect(inherited.merge).toEqual({ web: "off", source: "flag" });
    expect(inherited.probe).toEqual({ web: "off", source: "flag" });
    const own = operatorWeb({ webAgents: ["verifier=off", "probe=on"] }, { LEVERET_WEB_AGENTS: "merge=on" });
    expect(own.merge).toEqual({ web: "on", source: "env" });
    expect(own.probe).toEqual({ web: "on", source: "flag" });
    // the base file narrows them with the verifier, unless it names them
    const narrowed = narrowWeb(operatorWeb({}, {}), { webAgents: { verifier: "off", probe: "on" } });
    expect(narrowed.merge).toEqual({ web: "off", source: ".leveret.yml" });
    expect(narrowed.probe).toEqual({ web: "on", source: "default" });
    // an operator's own merge=on cannot outrank the base file's verifier: off
    expect(narrowWeb(operatorWeb({ webAgents: ["merge=on"] }, {}), { webAgents: { verifier: "off" } }).merge).toEqual({ web: "off", source: ".leveret.yml" });
    expect(narrowWeb(operatorWeb({}, {}), { webAgents: { merge: "off" } })).toMatchObject({ merge: { web: "off" }, verifier: { web: "on" }, probe: { web: "on" } });
  });

  it("refuses a .leveret.yml web setting it does not understand", () => {
    const operator = operatorWeb({}, {});
    expect(() => narrowWeb(operator, { web: false })).toThrow(/\.leveret\.yml review\.web must be on or off, not false/);
    expect(() => narrowWeb(operator, { webAgents: { review: "off" } })).toThrow(/\.leveret\.yml review\.webAgents: unknown agent review/);
    // a misspelt name is refused whatever its value, so it cannot hide an intended setting
    expect(() => narrowWeb(operator, { webAgents: { verifier: "off", porbe: "on" } })).toThrow(/\.leveret\.yml review\.webAgents: unknown agent porbe/);
    expect(() => narrowWeb(operator, { webAgents: ["verifier"] })).toThrow(/\.leveret\.yml review\.webAgents must map agents to on or off/);
  });
});
