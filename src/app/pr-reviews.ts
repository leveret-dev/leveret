import { createHash } from "node:crypto";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

type PullRequest = { repo: string; pr: number };

const code = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;

/**
 * The pull requests whose automatic follow-up reviews are paused, one empty file each, so a restart or a blue/green
 * handover keeps the pause.
 */
export class PausedPullRequests {
  constructor(private readonly root: string) {}

  private file({ repo, pr }: PullRequest): string {
    return join(this.root, `${createHash("sha256").update(repo.toLowerCase()).digest("hex")}-${pr}`);
  }

  async paused(pr: PullRequest): Promise<boolean> {
    try {
      await stat(this.file(pr));
      return true;
    } catch (error) {
      if (code(error) === "ENOENT") return false;
      throw error;
    }
  }

  /** Pauses the pull request: true when it was not paused yet. */
  async pause(pr: PullRequest): Promise<boolean> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    try {
      await writeFile(this.file(pr), "", { flag: "wx", mode: 0o600 });
      return true;
    } catch (error) {
      if (code(error) === "EEXIST") return false;
      throw error;
    }
  }

  async resume(pr: PullRequest): Promise<void> {
    await rm(this.file(pr), { force: true });
  }
}
