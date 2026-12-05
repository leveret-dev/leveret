import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { LeveretTool } from "./tools.js";
import type { TSchema } from "typebox";
import { existsSync, realpathSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, isAbsolute, join, relative, sep } from "node:path";
import { parse, stringify } from "yaml";
import { safeChildEnvironment } from "../exec.js";
import { SERENA_SERVERS } from "./serena-servers.js";
import { HOST_SERVERS, LSP_ROOT, PYPI_SERVERS, pypiServerPath, toolchainEnvironment } from "./serena-catalog.js";
import { SERENA_SETUP, startSerenaContainer, type ContainerLimits, type ContainerRuntime } from "./container.js";

export interface SerenaManifest {
  /** The ids staged and verified, in catalog order. */
  languages: string[];
  /** What was staged for each, as `describeServer` printed it before staging. */
  servers?: Record<string, string>;
  /** Ids that were asked for and could not be staged or verified, with the reason. */
  unavailable?: Record<string, string>;
  serena_version?: string;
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

export function safeToolEnvironment(runtimeHome: string, source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return Object.fromEntries(Object.entries({
    ...safeChildEnvironment(source),
    ...OFFLINE_ENVIRONMENT,
    SERENA_HOME: runtimeHome,
  }).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** A review never downloads: package managers offline and proxies pointing nowhere. */
export const OFFLINE_ENVIRONMENT: Readonly<Record<string, string>> = {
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
export function definedEntries(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

export function prefetchEnvironment(bundle: string, source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = Object.fromEntries(
    Object.entries({
      ...safeChildEnvironment(source),
      SERENA_HOME: bundle,
      SERENA_USAGE_REPORTING: "false",
    }).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  for (const key of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "UV_INDEX_URL", "PIP_INDEX_URL", "npm_config_registry"]) {
    if (source[key] !== undefined) env[key] = source[key]!;
  }
  return env;
}

export function serenaBundleProblem(repo: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const bundle = env.LEVERET_SERENA_BUNDLE;
  if (!bundle) return "LEVERET_SERENA_BUNDLE is unset; no packaged LSP bundle is available";
  if (!existsSync(join(bundle, "leveret-lsp-manifest.json"))) {
    return `no staged Leveret LSP manifest in ${bundle}`;
  }
  if (!existsSync(join(bundle, "language_servers", "static"))) {
    return `no staged Serena language_servers/static directory in ${bundle}`;
  }
  const rel = relative(realpathSync(repo), realpathSync(bundle));
  if (rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel))) {
    return "LEVERET_SERENA_BUNDLE resolves inside the reviewed checkout";
  }
  return null;
}

const SKIP_DIRS = new Set([".git", ".serena", "node_modules", "vendor", "dist", "build", "target", ".venv"]);

/** The first source file of each (lowercased) extension, walking in name order; the same walk detects and seeds. */
async function sourceFiles(repo: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const stack = [repo];
  let visited = 0;
  while (stack.length && visited < 20_000) {
    const dir = stack.pop()!;
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (++visited >= 20_000) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(join(dir, entry.name));
        continue;
      }
      const extension = extname(entry.name).toLowerCase();
      if (entry.isFile() && !files.has(extension)) files.set(extension, relative(repo, join(dir, entry.name)));
    }
  }
  return files;
}

const serverById = new Map(SERENA_SERVERS.map((server) => [server.id, server]));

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

export async function createSerenaShadowProject(repo: string): Promise<string> {
  const shadow = await mkdtemp(join(tmpdir(), "leveret-serena-project-"));
  try {
    const stack = [{ source: repo, target: shadow }];
    while (stack.length) {
      const { source, target } = stack.pop()!;
      for (const entry of await readdir(source, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue;
          const targetDir = join(target, entry.name);
          await mkdir(targetDir);
          stack.push({ source: join(source, entry.name), target: targetDir });
        } else if (entry.isFile()) {
          await symlink(join(source, entry.name), join(target, entry.name));
        }
      }
    }
    return shadow;
  } catch (error) {
    await rm(shadow, { recursive: true, force: true });
    throw error;
  }
}

export interface SerenaProject {
  /** The staged languages present in the checkout, which Serena starts. */
  languages: string[];
  /** The checkout file whose overview indexes each language at startup. */
  seedFiles: Record<string, string>;
  /** Present but not started or not indexed, with the reason. */
  skipped: Record<string, string>;
}

/**
 * Writes the read-only project.yml for the staged languages present in the checkout into `configDir`. Most servers
 * can build, load or evaluate checkout code (build scripts, analyzer plugins, workspace config), so on an unsandboxed
 * host only the HOST_SERVERS start; every server starts in Serena's container or on a host vouched for as a sandbox.
 */
export async function prepareSerenaProject(repo: string, configDir: string, manifest: SerenaManifest, options: { projectCode: boolean; lsPaths?: Record<string, string> }): Promise<SerenaProject> {
  const skipped: Record<string, string> = {};
  const seedFiles = await detectedLanguages(repo, new Set(manifest.languages));
  for (const language of Object.keys(seedFiles)) {
    if (options.projectCode || HOST_SERVERS.has(language)) continue;
    skipped[language] = "not cleared to run on an unsandboxed host: review in a container, or set LEVERET_SANDBOXED=1 if this host is itself a sandbox";
    delete seedFiles[language];
  }
  const languages = Object.keys(seedFiles);
  await mkdir(configDir, { recursive: true });
  await writeFile(
    join(configDir, "project.yml"),
    stringify({
      project_name: `leveret-${basename(repo)}`,
      language_servers: languages,
      encoding: "utf-8",
      ignored_paths: [".git/**", "node_modules/**", "vendor/**", "dist/**", "build/**", "target/**", ".venv/**"],
      read_only: true,
      ls_specific_settings: Object.fromEntries(languages.flatMap((language) => {
        const settings = {
          ...(options.lsPaths?.[language] ? { ls_path: options.lsPaths[language] } : {}),
          ...(language === "php" ? { file_filter: [".inc"] } : {}),
        };
        return Object.keys(settings).length ? [[language, settings]] : [];
      })),
    }),
  );
  return { languages, seedFiles, skipped };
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

export async function createSerenaRuntimeHome(bundle: string, runtimeRoot: string): Promise<string> {
  const runtimeHome = join(runtimeRoot, "serena-home");
  await mkdir(runtimeHome);
  const stagedConfigPath = join(bundle, "serena_config.yml");
  const stagedConfig = existsSync(stagedConfigPath)
    ? (parse(await readFile(stagedConfigPath, "utf8")) as Record<string, unknown>)
    : {};
  await symlink(join(bundle, "language_servers"), join(runtimeHome, "language_servers"), "dir");
  await writeFile(join(runtimeHome, "serena_config.yml"), stringify(serenaReviewConfig(stagedConfig)));
  return runtimeHome;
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
  pid?: number;
  indexing?: { languages: string[]; seedFiles: Record<string, string>; skipped: Record<string, string> };
  /** SHA-256 of the language-server manifest the review ran from. */
  manifestSha256?: string;
}

interface SerenaLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
  /** Where Serena sees the project (and what its symlinks resolve to), rewritten to the checkout path in tool output. */
  projectPaths: string[];
}

/** Starts Serena over stdio, indexes one seed file per language, and exposes its read-only tools. */
async function openSerena(repo: string, project: SerenaProject, launch: SerenaLaunch, cleanup: () => Promise<void>, timeoutMs: number): Promise<SerenaBridge> {
  const { languages } = project;
  if (languages.length === 0) {
    return { tools: [], close: cleanup, indexing: { languages: [], seedFiles: {}, skipped: project.skipped } };
  }
  let transport: StdioClientTransport | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = Date.now() + timeoutMs;
  try {
    transport = new StdioClientTransport({
      command: launch.command,
      args: launch.args,
      ...(launch.cwd ? { cwd: launch.cwd } : {}),
      env: launch.env,
      stderr: "pipe",
      maxBufferSize: 16 * 1024 * 1024,
    });
    const client = new Client({ name: "leveret-runner", version: "0.1.0" });
    await Promise.race([
      client.connect(transport),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Serena startup exceeded ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
    const listed = await client.listTools();
    const overview = listed.tools.find((tool) => tool.name === "get_symbols_overview");
    if (!overview) throw new Error("Serena did not expose get_symbols_overview for startup indexing");
    // One deadline for the whole startup; a language that fails or runs out of it is skipped, the others kept.
    const { seedFiles } = project;
    const skipped = { ...project.skipped };
    const indexedLanguages: string[] = [];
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
      if (result.isError === true) skipped[language] = `failed to index ${relativePath}: ${textContent(result).slice(0, 500)}`;
      else indexedLanguages.push(language);
    }
    if (indexedLanguages.length === 0) {
      throw new Error(`Serena indexed none of its languages: ${languages.map((language) => `${language}: ${skipped[language]}`).join("; ")}`);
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
      pid: transport.pid ?? undefined,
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

/** Serena on the host, from `LEVERET_SERENA_BUNDLE` (`--sandbox=none`). */
export async function connectSerena(repo: string, runtimeRoot: string, command = "serena", timeoutMs = 120_000, options = { projectCode: false }): Promise<SerenaBridge> {
  const bundleProblem = serenaBundleProblem(repo);
  if (bundleProblem) throw new Error(bundleProblem);
  const bundle = process.env.LEVERET_SERENA_BUNDLE!;
  const shadow = await createSerenaShadowProject(repo);
  let runtimeHome: string | undefined;
  const cleanup = async () => {
    await rm(shadow, { recursive: true, force: true });
    if (runtimeHome) await rm(runtimeHome, { recursive: true, force: true });
  };
  try {
    const manifestText = await readFile(join(bundle, "leveret-lsp-manifest.json"), "utf8");
    const project = await prepareSerenaProject(repo, join(shadow, ".serena"), parseSerenaManifest(manifestText), options);
    if (project.languages.length) runtimeHome = await createSerenaRuntimeHome(bundle, runtimeRoot);
    const bridge = await openSerena(repo, project, { command, args: buildSerenaArgs(shadow), cwd: shadow, env: safeToolEnvironment(runtimeHome ?? shadow), projectPaths: [shadow] }, cleanup, timeoutMs);
    return { ...bridge, manifestSha256: sha256(manifestText) };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** The Serena container's environment: the volume's toolchains, offline, with its home and caches under /tmp. */
export function serenaContainerEnvironment(): Record<string, string> {
  // PYTHONPATH loads the install's sitecustomize.py (SERENA_SITECUSTOMIZE) into Serena.
  return { ...toolchainEnvironment(), ...OFFLINE_ENVIRONMENT, SERENA_HOME: "/tmp/home", HOME: "/tmp/home", XDG_CACHE_HOME: "/tmp/home/.cache", PYTHONPATH: `${LSP_ROOT}/leveret` };
}

/** Serena in its own container, from the `leveret-serena` volume (`leveret-serena install`). */
export async function connectSerenaContainer(repo: string, runtimeRoot: string, runtime: ContainerRuntime, options: { limits?: ContainerLimits; timeoutMs?: number; manifest?: SerenaManifest } = {}): Promise<SerenaBridge> {
  const configDir = join(runtimeRoot, "serena-config");
  await mkdir(configDir);
  const container = await startSerenaContainer(runtime, { checkout: repo, configDir, ...(options.limits ? { limits: options.limits } : {}) });
  try {
    const manifestText = options.manifest ? JSON.stringify(options.manifest) : await container.exec(["cat", `${LSP_ROOT}/home/leveret-lsp-manifest.json`]).catch(() => {
      throw new Error("the Serena volume has no language servers: run `leveret-serena install`");
    });
    const manifest = parseSerenaManifest(manifestText);
    const lsPaths = Object.fromEntries(Object.keys(PYPI_SERVERS).map((id) => [id, pypiServerPath(id)]));
    const project = await prepareSerenaProject(repo, configDir, manifest, { projectCode: true, lsPaths });
    const staged = await container.exec(["cat", `${LSP_ROOT}/home/serena_config.yml`]).catch(() => "");
    await writeFile(join(configDir, "serena_config.yml"), stringify(serenaReviewConfig((parse(staged) ?? {}) as Record<string, unknown>)));
    if (project.languages.length === 0) {
      await container.stop();
      return { tools: [], close: async () => {}, indexing: { languages: [], seedFiles: {}, skipped: project.skipped }, manifestSha256: sha256(manifestText) };
    }
    // The container user reads them through the other-permission bits, whatever the runner's umask.
    await chmod(configDir, 0o755);
    for (const file of ["project.yml", "serena_config.yml"]) await chmod(join(configDir, file), 0o644);
    await container.exec(["sh", "-c", SERENA_SETUP]);
    const env = serenaContainerEnvironment();
    const args = ["exec", "-i", "--user", container.user, ...Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]), container.name,
      `${LSP_ROOT}/serena/bin/serena`, ...buildSerenaArgs("/tmp/leveret-project")];
    const bridge = await openSerena(repo, project, { command: runtime, args, env: definedEntries(process.env), projectPaths: ["/tmp/leveret-project", "/leveret-checkout"] }, container.stop, options.timeoutMs ?? 300_000);
    return { ...bridge, manifestSha256: sha256(manifestText) };
  } catch (error) {
    await container.stop();
    throw error;
  }
}
