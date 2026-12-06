import { engineSandbox } from "./engines/sandbox.js";
import type { ContainerRuntime } from "./runner/container.js";

export interface AstMatch {
  file: string;
  line: number;
  endLine: number;
  text: string;
}

export async function astSearch(opts: {
  repo: string;
  pattern: string;
  lang: string;
  paths?: string[];
  runtime?: ContainerRuntime;
}): Promise<AstMatch[]> {
  // ast-grep parses the checkout, so it runs in the engine sandbox like the scan engines.
  const sandbox = await engineSandbox([opts.repo], opts.runtime);
  if ("missing" in sandbox) throw new Error(`ast-grep unavailable: ${sandbox.missing}`);
  if (!sandbox.engines["ast-grep"]) throw new Error("ast-grep is not on the tools volume: run `leveret-serena install`");
  const args = ["run", "--pattern", opts.pattern, "--lang", opts.lang, "--json=stream"];
  const r = await sandbox.run("ast-grep", [...args, ...(opts.paths ?? ["."])], opts.repo);
  if (r.code !== 0 && r.code !== 1) throw new Error(`ast-grep rc=${r.code}: ${r.stderr.slice(0, 300)}`);
  const matches: AstMatch[] = [];
  for (const linetxt of r.stdout.split("\n")) {
    if (!linetxt.trim()) continue;
    const m = JSON.parse(linetxt) as {
      file: string;
      range: { start: { line: number }; end: { line: number } };
      text: string;
    };
    matches.push({
      file: m.file,
      line: m.range.start.line + 1, // ast-grep ranges are 0-based
      endLine: m.range.end.line + 1,
      text: m.text,
    });
  }
  return matches;
}
