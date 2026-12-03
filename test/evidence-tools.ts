import { buildLeveretTools, executeWithEvidence, type LeveretToolsOptions, type ToolOutcome } from "../src/runner/tools.js";

/** Leveret's tools as the MCP server calls them: each call runs under an evidence id that prefixes its result. */
export async function buildEvidenceTools(options: LeveretToolsOptions & { onToolOutcome?: (evidenceId: string, outcome: ToolOutcome) => void }) {
  const bundle = await buildLeveretTools(options);
  return {
    ...bundle,
    tools: bundle.tools.map((tool) => ({
      ...tool,
      execute: (evidenceId: string, params: unknown) => executeWithEvidence(tool, params, { evidenceId }, options.onToolOutcome),
    })),
  };
}
