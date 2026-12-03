import { mkdir, mkdtemp, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

/** Where the run directory appears inside the harness container; prompts and AGENTS.md can name these paths. */
export const CONTAINER_RUN_DIR = "/run/leveret";

export type Sandbox = "container" | "none";

export interface RunDir {
  /** The host-owned run directory (mode 0700), outside any git repository. */
  dir: string;
  /** Host paths of the parts mounted separately into the container. */
  checkout: string;
  home: string;
  docs: Record<string, string>;
  /** Host path of the MCP socket; it lives in the run directory, so the container sees it with that mount. */
  socketPath: string;
  /** The same places as the harness sees them: container paths, or the host paths with `--sandbox=none`. */
  harness: { cwd: string; home: string; socketPath: string };
  remove(): Promise<void>;
}

export interface PrepareRunOptions {
  /** The checkout under review; it is never copied, only mounted (or linked) at `project/`. */
  checkout: string;
  /** Leveret's AGENTS.md: the reviewer's role, and that `project/` is material to review, never instructions. */
  agentsMd: string;
  /** Local documentation (`--docs <name>=<path>`), read-only at `docs/<name>`. */
  docs?: Record<string, string>;
  sandbox: Sandbox;
}

const DOCS_NAME = /^(?!\.\.?$)[A-Za-z0-9._-]+$/;

async function directory(path: string, what: string): Promise<string> {
  const absolute = resolve(path);
  if (!(await stat(absolute).catch(() => undefined))?.isDirectory()) throw new Error(`${what} is not a directory: ${path}`);
  return absolute;
}

/**
 * Creates the run directory the harness starts in:
 *
 * ```
 * <run>/AGENTS.md    Leveret's
 * <run>/project/     the checkout (bind mount point, or a symlink with --sandbox=none)
 * <run>/home/        the per-run home holding only the harness's login
 * <run>/docs/<name>/ local documentation
 * <run>/mcp.sock     Leveret's MCP server
 * ```
 *
 * Harnesses discover instruction files from their working directory upward, so the checkout's own
 * AGENTS.md, .claude/, .agents/ and the like stay material under `project/` instead of loading.
 */
export async function prepareRun(options: PrepareRunOptions): Promise<RunDir> {
  const checkout = await directory(options.checkout, "checkout");
  const docs: Record<string, string> = {};
  for (const [name, path] of Object.entries(options.docs ?? {})) {
    if (!DOCS_NAME.test(name)) throw new Error(`invalid docs name: ${name}`);
    docs[name] = await directory(path, `docs ${name}`);
  }
  // mkdtemp creates the directory with mode 0700.
  const dir = await mkdtemp(join(tmpdir(), "leveret-run-"));
  try {
    await writeFile(join(dir, "AGENTS.md"), options.agentsMd, { mode: 0o600 });
    const home = join(dir, "home");
    await mkdir(home, { mode: 0o700 });
    const linked = options.sandbox === "none";
    // In the container these are mount points; read-only mounts cannot create them, so they exist up front.
    const place = (target: string, at: string) => linked ? symlink(target, at, "dir") : mkdir(at);
    await place(checkout, join(dir, "project"));
    if (Object.keys(docs).length) {
      await mkdir(join(dir, "docs"));
      for (const [name, path] of Object.entries(docs)) await place(path, join(dir, "docs", name));
    }
    const socketPath = join(dir, "mcp.sock");
    const harness = linked
      ? { cwd: dir, home, socketPath }
      : { cwd: CONTAINER_RUN_DIR, home: `${CONTAINER_RUN_DIR}/home`, socketPath: `${CONTAINER_RUN_DIR}/mcp.sock` };
    return { dir, checkout, home, docs, socketPath, harness, remove: () => rm(dir, { recursive: true, force: true }) };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
