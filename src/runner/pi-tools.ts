import { defineTool, type ToolDefinition } from "@earendil-works/pi-coding-agent";
import {
  buildLeveretTools,
  executeWithEvidence,
  phaseSubmissionTool,
  type LeveretTool,
  type LeveretToolsBundle,
  type LeveretToolsOptions,
  type PhaseSubmission,
  type ToolOutcome,
} from "./tools.js";

export { PHASE_SUBMISSION_TOOL, zodPhaseSubmission, type PhaseSubmission } from "./tools.js";
export type PiToolOutcome = ToolOutcome;

export interface PiToolsOptions extends LeveretToolsOptions {
  onToolOutcome?: (toolCallId: string, outcome: PiToolOutcome) => void;
}

export interface PiToolsBundle extends Omit<LeveretToolsBundle, "tools"> {
  tools: ToolDefinition[];
}

function piTool(tool: LeveretTool, run: LeveretTool["execute"] = tool.execute.bind(tool)): ToolDefinition {
  return defineTool({
    name: tool.name,
    label: tool.label,
    description: tool.description,
    parameters: tool.inputSchema,
    execute: (toolCallId, params, signal) => run(params, { evidenceId: toolCallId, signal }),
  });
}

export function createPhaseSubmissionTool<T>(submission: PhaseSubmission<T>, accept: (value: T) => void): ToolDefinition {
  return piTool(phaseSubmissionTool(submission, accept));
}

export async function buildPiTools(options: PiToolsOptions): Promise<PiToolsBundle> {
  const bundle = await buildLeveretTools(options);
  return {
    ...bundle,
    tools: bundle.tools.map((tool) => piTool(tool, (params, ctx) => executeWithEvidence(tool, params, ctx, options.onToolOutcome))),
  };
}
