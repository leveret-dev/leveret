import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { LeveretTool } from "./tools.js";
import type { TSchema } from "typebox";
import { existsSync } from "node:fs";
import { chmod, mkdir, readdir, writeFile } from "node:fs/promises";
import { basename, extname, join, relative } from "node:path";
import { parse, stringify } from "yaml";
import { SERENA_SERVERS } from "./serena-servers.js";
import { LSP_ROOT, PYPI_SERVERS, SERENA_VERSION, TOOLS_MANIFEST, pypiServerPath, toolchainEnvironment } from "./serena-catalog.js";
import { runtimeCall, SERENA_PROJECT, SERENA_SETUP, TOOLS_VOLUME, startSerenaContainer, type ContainerLimits, type ContainerRuntime } from "./container.js";

export interface SerenaManifest {
  /** The ids staged and verified, in catalog order. */
  languages: string[];
  /** What was staged for each, as `describeServer` printed it before staging. */
  servers?: Record<string, string>;
  /** Ids that were asked for and could not be staged or verified, with the reason. */
  unavailable?: Record<string, string>;
  serena_version?: string;
  /** Scan engines that ran offline from the volume after the install, with their pinned versions. */
  engines?: Record<string, string>;
}

export function parseSerenaManifest(text: string): SerenaManifest {
  const manifest = JSON.parse(text) as { languages?: unknown };
  if (!Array.isArray(manifest.languages) || !manifest.languages.every((language) => typeof language === "string")) {
    throw new Error("invalid Leveret LSP manifest");
  }
  return manifest as SerenaManifest;
}

export function buildSerenaArgs(repo: string): string[] {
  return [
    "start-mcp-server",
    "--project",
    repo,
    "--transport",
    "stdio",
    "--enable-web-dashboard",
    "false",
    "--enable-gui-log-window",
    "false",
    "--open-web-dashboard",
    "false",
  ];
}

/** A review never downloads: package managers offline and proxies pointing nowhere. */
const OFFLINE_ENVIRONMENT: Readonly<Record<string, string>> = {
  SERENA_USAGE_REPORTING: "false",
  UV_OFFLINE: "1",
  UV_PYTHON_DOWNLOADS: "never",
  PIP_NO_INDEX: "1",
  npm_config_offline: "true",
  HTTP_PROXY: "http://127.0.0.1:9",
  HTTPS_PROXY: "http://127.0.0.1:9",
  ALL_PROXY: "http://127.0.0.1:9",
  NO_PROXY: "127.0.0.1,localhost",
};

/** `env` without its unset entries. */
function definedEntries(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** Also pruned by `SERENA_SETUP` (container.ts): keep the two lists together. */
const SKIP_DIRS = new Set([".git", ".serena", "node_modules", "vendor", "dist", "build", "target", ".venv"]);

/** The first source file of each (lowercased) extension, walking in name order; the same walk detects and seeds. */
async function sourceFiles(repo: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  // Breadth-first in name order: shallow files seed first, and a deep subtree cannot use up the cap before its siblings.
  const queue = [repo];
  let visited = 0;
  for (let next = 0; next < queue.length && visited < 20_000; next++) {
    const dir = queue[next]!;
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (++visited >= 20_000) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) queue.push(join(dir, entry.name));
        continue;
      }
      const extension = extname(entry.name).toLowerCase();
      if (entry.isFile() && !files.has(extension)) files.set(extension, relative(repo, join(dir, entry.name)));
    }
  }
  return files;
}

/**
 * The staged servers to start for the checkout, in catalog order, each with the file that seeds its index. A file
 * extension goes to the first staged server claiming it: an alternative backend (python_ty, typescript_vts) starts
 * only when the default one is not installed.
 */
async function detectedLanguages(repo: string, staged: Set<string>): Promise<Record<string, string>> {
  const files = await sourceFiles(repo);
  const claimed = new Set<string>();
  const found: Record<string, string> = {};
  for (const server of SERENA_SERVERS) {
    if (!staged.has(server.id)) continue;
    const own = server.extensions.map((extension) => extension.toLowerCase()).filter((extension) => files.has(extension) && !claimed.has(extension));
    // .inc is generic; only a PHP project opts it into Intelephense.
    if (server.id === "php" && files.has(".inc") && existsSync(join(repo, "composer.json"))) own.push(".inc");
    if (own.length) {
      found[server.id] = files.get(own[0]!)!;
      own.forEach((extension) => claimed.add(extension));
    }
  }
  return found;
}

export interface SerenaProject {
  /** The staged languages present in the checkout, which Serena starts. */
  languages: string[];
  /** The checkout file whose overview indexes each language at startup. */
  seedFiles: Record<string, string>;
}

/** Writes the read-only project.yml for the staged languages present in the checkout into `configDir`. */
export async function prepareSerenaProject(repo: string, configDir: string, manifest: SerenaManifest, lsPaths: Record<string, string> = {}): Promise<SerenaProject> {
  const seedFiles = await detectedLanguages(repo, new Set(manifest.languages));
  const languages = Object.keys(seedFiles);
  await mkdir(configDir, { recursive: true });
  await writeFile(
    join(configDir, "project.yml"),
    stringify({
      project_name: `leveret-${basename(repo)}`,
      language_servers: languages,
      encoding: "utf-8",
      ignored_paths: [...SKIP_DIRS].map((dir) => `${dir}/**`),
      read_only: true,
      ls_specific_settings: Object.fromEntries(languages.flatMap((language) => {
        const settings = {
          ...(lsPaths[language] ? { ls_path: lsPaths[language] } : {}),
          ...(language === "php" ? { file_filter: [".inc"] } : {}),
        };
        return Object.keys(settings).length ? [[language, settings]] : [];
      })),
    }),
  );
  return { languages, seedFiles };
}

/** Serena's global config for a review: no dashboard, GUI or usage reporting, and no registered projects. */
export function serenaReviewConfig(staged: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...staged,
    language_backend: "LSP",
    web_dashboard: false,
    web_dashboard_open_on_launch: false,
    web_dashboard_interface: "browser",
    gui_log_window: false,
    token_count_estimator: "CHAR_COUNT",
    trusted_project_path_patterns: ["**"],
    projects: [],
  };
}

const READ_ONLY_TOOLS = new Set([
  "find_declaration",
  "find_implementations",
  "find_referencing_symbols",
  "find_symbol",
  "get_diagnostics_for_file",
  "get_symbols_overview",
]);

function textContent(result: unknown): string {
  if (!result || typeof result !== "object" || !("content" in result) || !Array.isArray(result.content)) return JSON.stringify(result);
  return result.content
    .map((item) => {
      if (item && typeof item === "object" && "text" in item && typeof item.text === "string") return item.text;
      return JSON.stringify(item);
    })
    .join("\n");
}

export interface SerenaBridge {
  tools: LeveretTool[];
  close(): Promise<void>;
  version?: string;
  indexing?: { languages: string[]; seedFiles: Record<string, string>; skipped: Record<string, string> };
  /** SHA-256 of the language-server manifest the review ran from. */
  manifestSha256?: string;
}

interface SerenaLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
  /** Where Serena sees the project (and what its symlinks resolve to), rewritten to the checkout path in tool output. */
  projectPaths: string[];
}

/** Serena could start none of its languages; `languages` names those whose server failed to start, per Serena. */
export class SerenaStartError extends Error {
  constructor(message: string, readonly languages: string[]) {
    super(message);
  }
}

/** The ids Serena names in `Failed to start N language server(s):` (one `<id>: <error>` line each), among `languages`. */
function failedToStart(text: string, languages: readonly string[]): string[] {
  const at = text.indexOf("Failed to start ");
  if (at < 0) return [];
  const named = new Set(text.slice(at).split("\n").map((line) => /^(\w+): /.exec(line)?.[1]));
  return languages.filter((language) => named.has(language));
}

/** Starts Serena over stdio, indexes one seed file per language, and exposes its read-only tools (exported for tests). */
export async function openSerena(repo: string, project: SerenaProject, launch: SerenaLaunch, cleanup: () => Promise<void>, timeoutMs: number): Promise<SerenaBridge> {
  const { languages } = project;
  let transport: StdioClientTransport | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = Date.now() + timeoutMs;
  try {
    transport = new StdioClientTransport({
      command: launch.command,
      args: launch.args,
      env: launch.env,
      // Never read: a piped stderr would fill and block a verbose language server.
      stderr: "ignore",
      maxBufferSize: 16 * 1024 * 1024,
    });
    const client = new Client({ name: "leveret-runner", version: "0.1.0" });
    await Promise.race([
      client.connect(transport),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Serena startup exceeded ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
    const listed = await client.listTools(undefined, { timeout: Math.max(1, deadline - Date.now()) });
    const overview = listed.tools.find((tool) => tool.name === "get_symbols_overview");
    if (!overview) throw new Error("Serena did not expose get_symbols_overview for startup indexing");
    // One deadline for the whole startup; a language that fails or runs out of it is skipped, the others kept.
    const { seedFiles } = project;
    const skipped: Record<string, string> = {};
    const indexedLanguages: string[] = [];
    const notStarted = new Set<string>();
    for (const language of languages) {
      const relativePath = seedFiles[language]!;
      const left = deadline - Date.now();
      if (left <= 0) {
        skipped[language] = `Serena startup exceeded ${timeoutMs}ms before indexing it`;
        continue;
      }
      const result = await client.callTool(
        { name: overview.name, arguments: { relative_path: relativePath, depth: 0 } },
        undefined,
        { timeout: left, maxTotalTimeout: left },
      ).catch((error: unknown) => ({ isError: true, content: [{ type: "text", text: String(error) }] }));
      // Never the server's text: it can quote checkout source, and skip reasons reach the run's result.
      if (result.isError === true) {
        skipped[language] = `failed to index ${relativePath}`;
        for (const id of failedToStart(textContent(result), languages)) notStarted.add(id);
      } else indexedLanguages.push(language);
    }
    if (indexedLanguages.length === 0) {
      throw new SerenaStartError(`Serena indexed none of its languages: ${languages.map((language) => `${language}: ${skipped[language]}`).join("; ")}`, [...notStarted]);
    }
    const tools: LeveretTool[] = listed.tools
      .filter((tool) => READ_ONLY_TOOLS.has(tool.name))
      .map((tool) => ({
        name: `lsp_${tool.name}`,
        description: tool.description ?? `Serena ${tool.name}`,
        inputSchema: tool.inputSchema as TSchema,
        async execute(params, { signal }) {
          const result = await client.callTool(
            { name: tool.name, arguments: params as Record<string, unknown> },
            undefined,
            { signal, timeout: 60_000, maxTotalTimeout: 60_000 },
          );
          const output = launch.projectPaths.reduce((text, path) => text.replaceAll(path, repo), textContent(result));
          if (result.isError === true) throw new Error(`Serena ${tool.name}: ${output.slice(0, 1000)}`);
          return {
            content: [{ type: "text" as const, text: output }],
            details: { server: "serena", tool: tool.name },
          };
        },
      }));
    return {
      tools,
      version: client.getServerVersion()?.version,
      indexing: { languages: indexedLanguages, seedFiles: Object.fromEntries(indexedLanguages.map((language) => [language, seedFiles[language]!])), skipped },
      close: async () => {
        await client.close();
        await cleanup();
      },
    };
  } catch (error) {
    await transport?.close().catch(() => {});
    await cleanup();
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** The Serena container's environment: the volume's toolchains, offline, with its home and caches under /tmp. */
function serenaContainerEnvironment(): Record<string, string> {
  // PYTHONPATH loads the install's sitecustomize.py (SERENA_SITECUSTOMIZE) into Serena.
  return { ...toolchainEnvironment(), ...OFFLINE_ENVIRONMENT, SERENA_HOME: "/tmp/home", HOME: "/tmp/home", XDG_CACHE_HOME: "/tmp/home/.cache", PYTHONPATH: `${LSP_ROOT}/leveret` };
}

/** Serena in its own container, from the `leveret-tools` volume (`leveret-serena install`). */
export async function connectSerenaContainer(repo: string, runtimeRoot: string, runtime: ContainerRuntime, options: { limits?: ContainerLimits; timeoutMs?: number; manifest?: SerenaManifest } = {}): Promise<SerenaBridge> {
  const configDir = join(runtimeRoot, "serena-config");
  await mkdir(configDir);
  // A missing named volume would be created empty by the run below; say what to do instead.
  await runtimeCall(runtime, ["volume", "inspect", TOOLS_VOLUME]).catch(() => {
    throw new Error(`no ${TOOLS_VOLUME} volume: run \`leveret-serena install\``);
  });
  const container = await startSerenaContainer(runtime, { checkout: repo, configDir, ...(options.limits ? { limits: options.limits } : {}) });
  try {
    const manifestText = options.manifest ? JSON.stringify(options.manifest) : await container.exec(["cat", TOOLS_MANIFEST]).catch(() => {
      throw new Error(`the ${TOOLS_VOLUME} volume has no language servers: run \`leveret-serena install\``);
    });
    const manifestSha256 = sha256(manifestText);
    const manifest = parseSerenaManifest(manifestText);
    if (manifest.serena_version && manifest.serena_version !== SERENA_VERSION) {
      throw new Error(`the ${TOOLS_VOLUME} volume has Serena ${manifest.serena_version}, Leveret expects ${SERENA_VERSION}: run \`leveret-serena install\``);
    }
    const lsPaths = Object.fromEntries(Object.keys(PYPI_SERVERS).map((id) => [id, pypiServerPath(id)]));
    const staged = await container.exec(["cat", `${LSP_ROOT}/home/serena_config.yml`]).catch(() => "");
    await writeFile(join(configDir, "serena_config.yml"), stringify(serenaReviewConfig((parse(staged) ?? {}) as Record<string, unknown>)));
    // Serena starts every configured server at once and none if one fails: such languages are dropped and the rest retried.
    const notStarted: Record<string, string> = {};
    const deadline = Date.now() + (options.timeoutMs ?? 300_000);
    for (let attempt = 0; ; attempt++) {
      const project = await prepareSerenaProject(repo, configDir, { languages: manifest.languages.filter((id) => !(id in notStarted)) }, lsPaths);
      if (project.languages.length === 0) {
        await container.stop();
        return { tools: [], close: async () => {}, indexing: { languages: [], seedFiles: {}, skipped: notStarted }, manifestSha256 };
      }
      // The container user reads them through the other-permission bits, whatever the runner's umask.
      await chmod(configDir, 0o755);
      for (const file of ["project.yml", "serena_config.yml"]) await chmod(join(configDir, file), 0o644);
      await container.exec(attempt === 0 ? ["sh", "-c", SERENA_SETUP] : ["cp", "/config/project.yml", `${SERENA_PROJECT}/.serena/project.yml`]);
      const env = serenaContainerEnvironment();
      const args = ["exec", "-i", "--user", container.user, ...Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]), container.name,
        `${LSP_ROOT}/serena/bin/serena`, ...buildSerenaArgs(SERENA_PROJECT)];
      try {
        const bridge = await openSerena(repo, project, { command: runtime, args, env: definedEntries(process.env), projectPaths: [SERENA_PROJECT, "/leveret-checkout"] }, async () => {}, Math.max(1, deadline - Date.now()));
        return {
          ...bridge,
          indexing: { ...bridge.indexing!, skipped: { ...notStarted, ...bridge.indexing!.skipped } },
          close: async () => { await bridge.close(); await container.stop(); },
          manifestSha256,
        };
      } catch (error) {
        if (!(error instanceof SerenaStartError) || error.languages.length === 0) throw error;
        for (const language of error.languages) notStarted[language] = "its language server failed to start";
      }
    }
  } catch (error) {
    await container.stop();
    throw error;
  }
}
