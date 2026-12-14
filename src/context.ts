import { run } from "./exec.js";

// Prioritization context for the review agent: not findings, signal. A file churned thirty times this year deserves
// the deepest read; a one-line change in a stable leaf does not.

export interface FileContext {
  file: string;
  /** commits touching this file in the trailing 12 months; null if git failed */
  churn: number | null;
  /** date of the last commit touching it, or null for untracked files */
  lastTouched: string | null;
  /** set when git failed */
  error?: string;
}

export async function context(opts: { repo: string; files: string[] }): Promise<FileContext[]> {
  const out: FileContext[] = [];
  for (const file of opts.files) {
    const log = await run(
      "git",
      ["log", "--since=12 months ago", "--follow", "--format=%cs", "--", file],
      opts.repo,
    );
    const gitOk = log.code === 0;
    const dates = gitOk ? log.stdout.split("\n").filter(Boolean) : [];
    out.push({
      file,
      churn: gitOk ? dates.length : null,
      lastTouched: dates[0] ?? null,
      ...(gitOk ? {} : { error: `git log rc=${log.code}` }),
    });
  }
  return out;
}
