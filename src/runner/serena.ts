import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { LeveretTool } from "./tools.js";
import type { TSchema } from "typebox";
import { existsSync, realpathSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, isAbsolute, join, relative, sep } from "node:path";
import { parse, stringify } from "yaml";
import { safeChildEnvironment } from "../exec.js";
import { SERENA_SERVERS } from "./serena-servers.js";
import { LSP_ROOT, PYPI_SERVERS, pypiServerPath, toolchainEnvironment } from "./serena-catalog.js";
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

export function safeToolEnvironment(runtimeHome: string, source: NodeJS.ProcessEnv = process.env, bundle?: string): Record<string, string> {
  return Object.fromEntries(Object.entries({
    ...safeChildEnvironment(source),
    ...offlineEnvironment(bundle),
    SERENA_HOME: runtimeHome,
  }).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/** A review never downloads: package managers offline, proxies pointing nowhere, uv's cache and Pythons the bundle's. */
export function offlineEnvironment(bundle?: string): Record<string, string> {
  return {
    SERENA_USAGE_REPORTING: "false",
    UV_OFFLINE: "1",
    UV_PYTHON_DOWNLOADS: "never",
    PIP_NO_INDEX: "1",
    npm_config_offline: "true",
    HTTP_PROXY: "http://127.0.0.1:9",
    HTTPS_PROXY: "http://127.0.0.1:9",
    ALL_PROXY: "http://127.0.0.1:9",
    NO_PROXY: "127.0.0.1,localhost",
    ...(bundle ? uvEnvironment(bundle) : {}),
  };
}

/** uv keeps the PyPI-installed servers and the Python they run on inside the bundle, not the user's cache. */
export function uvEnvironment(bundle: string): Record<string, string> {
  return { UV_CACHE_DIR: join(bundle, "uv-cache"), UV_PYTHON_INSTALL_DIR: join(bundle, "uv-python") };
}

export function prefetchEnvironment(bundle: string, source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = Object.fromEntries(
    Object.entries({
      ...safeChildEnvironment(source),
      SERENA_HOME: bundle,
      SERENA_USAGE_REPORTING: "false",
      ...uvEnvironment(bundle),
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

async function sourceExtensions(repo: string): Promise<Set<string>> {
  const extensions = new Set<string>();
  const stack = [repo];
  let visited = 0;
  while (stack.length && visited < 20_000) {
    const dir = stack.pop()!;
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (++visited >= 20_000) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(join(dir, entry.name));
        continue;
      }
      if (entry.isFile()) extensions.add(extname(entry.name).toLowerCase());
    }
  }
  return extensions;
}

const serverById = new Map(SERENA_SERVERS.map((server) => [server.id, server]));

async function detectedLanguages(repo: string, staged: Set<string>): Promise<string[]> {
  const extensions = await sourceExtensions(repo);
  const found = new Set<string>();
  for (const language of staged) {
    if ((serverById.get(language)?.extensions ?? []).some((extension) => extensions.has(extension))) found.add(language);
  }
  if (staged.has("php") && existsSync(join(repo, "composer.json")) && extensions.has(".inc")) {
    // .inc is generic; only a PHP project opts it into Intelephense.
    found.add("php");
  }
  const order = SERENA_SERVERS.map((server) => server.id);
  return [...found].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

async function representativeSourceFiles(repo: string, languages: string[]): Promise<Record<string, string>> {
  const wanted = new Set(languages);
  const seeds: Record<string, string> = {};
  const stack = [repo];
  let visited = 0;
  while (stack.length && Object.keys(seeds).length < wanted.size && visited < 20_000) {
    const dir = stack.pop()!;
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (++visited >= 20_000) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = extname(entry.name).toLowerCase();
      for (const language of wanted) {
        if (seeds[language] || !serverById.get(language)?.extensions.includes(extension)) continue;
        seeds[language] = relative(repo, join(dir, entry.name));
      }
    }
  }
  return seeds;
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
  /** Present but not started, with the reason. */
  skipped: Record<string, string>;
}

/**
 * Writes the read-only project.yml for the staged languages present in the checkout into `configDir`. Servers that
 * build or load checkout code start only where that code cannot reach the host: in Serena's container, or on a host
 * the operator vouches for as a sandbox.
 */
export async function prepareSerenaProject(repo: string, configDir: string, manifest: SerenaManifest, options: { projectCode: boolean; lsPaths?: Record<string, string> }): Promise<SerenaProject> {
  const skipped: Record<string, string> = {};
  const languages = (await detectedLanguages(repo, new Set(manifest.languages))).filter((language) => {
    if (options.projectCode || !serverById.get(language)?.runsProjectCode) return true;
    skipped[language] = "its server runs checkout code: review in a container, or set LEVERET_SANDBOXED=1 if this host is itself a sandbox";
    return false;
  });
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
  return { languages, skipped };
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
}

interface SerenaLaunch {
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
  /** Where Serena sees the project, rewritten to the checkout path in tool output. */
  projectPath: string;
}

/** Starts Serena over stdio, indexes one seed file per language, and exposes its read-only tools. */
async function openSerena(repo: string, project: SerenaProject, launch: SerenaLaunch, cleanup: () => Promise<void>, timeoutMs: number): Promise<SerenaBridge> {
  const { languages } = project;
  if (languages.length === 0) {
    return { tools: [], close: cleanup, indexing: { languages: [], seedFiles: {}, skipped: project.skipped } };
  }
  let transport: StdioClientTransport | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    transport = new StdioClientTransport({
      command: launch.command,
      args: launch.args,
      ...(launch.cwd ? { cwd: launch.cwd } : {}),
      env: launch.env,
      stderr: "pipe",
      maxBufferSize: 16 * 1024 * 1024,
    });
    const shadow = launch.projectPath;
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
    const seedFiles = await representativeSourceFiles(repo, languages);
    const indexedLanguages: string[] = [];
    for (const language of languages) {
      const relativePath = seedFiles[language];
      if (!relativePath) throw new Error(`Serena startup found no index seed for ${language}`);
      const result = await client.callTool(
        { name: overview.name, arguments: { relative_path: relativePath, depth: 0 } },
        undefined,
        { timeout: timeoutMs, maxTotalTimeout: timeoutMs },
      );
      if (result.isError === true) {
        throw new Error(`Serena failed to index ${language} seed ${relativePath}: ${textContent(result).slice(0, 500)}`);
      }
      indexedLanguages.push(language);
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
          const output = textContent(result).replaceAll(shadow, repo);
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
      indexing: { languages: indexedLanguages, seedFiles, skipped: project.skipped },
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
    const manifest = parseSerenaManifest(await readFile(join(bundle, "leveret-lsp-manifest.json"), "utf8"));
    const project = await prepareSerenaProject(repo, join(shadow, ".serena"), manifest, options);
    if (project.languages.length) runtimeHome = await createSerenaRuntimeHome(bundle, runtimeRoot);
    return await openSerena(repo, project, { command, args: buildSerenaArgs(shadow), cwd: shadow, env: safeToolEnvironment(runtimeHome ?? shadow, process.env, bundle), projectPath: shadow }, cleanup, timeoutMs);
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/** The Serena container's environment: the volume's toolchains, offline, with its home and caches under /tmp. */
export function serenaContainerEnvironment(): Record<string, string> {
  return { ...toolchainEnvironment(), ...offlineEnvironment(`${LSP_ROOT}/home`), SERENA_HOME: "/tmp/home", HOME: "/tmp/home", XDG_CACHE_HOME: "/tmp/home/.cache" };
}

/** Serena in its own container, from the `leveret-serena` volume (`leveret-serena install`). */
export async function connectSerenaContainer(repo: string, runtimeRoot: string, runtime: ContainerRuntime, options: { limits?: ContainerLimits; timeoutMs?: number; manifest?: SerenaManifest } = {}): Promise<SerenaBridge> {
  const configDir = join(runtimeRoot, "serena-config");
  await mkdir(configDir);
  const container = await startSerenaContainer(runtime, { checkout: repo, configDir, ...(options.limits ? { limits: options.limits } : {}) });
  try {
    const manifest = options.manifest ?? parseSerenaManifest(await container.exec(["cat", `${LSP_ROOT}/home/leveret-lsp-manifest.json`]).catch(() => {
      throw new Error("the Serena volume has no language servers: run `leveret-serena install`");
    }));
    const lsPaths = Object.fromEntries(Object.keys(PYPI_SERVERS).map((id) => [id, pypiServerPath(id)]));
    const project = await prepareSerenaProject(repo, configDir, manifest, { projectCode: true, lsPaths });
    const staged = await container.exec(["cat", `${LSP_ROOT}/home/serena_config.yml`]).catch(() => "");
    await writeFile(join(configDir, "serena_config.yml"), stringify(serenaReviewConfig((parse(staged) ?? {}) as Record<string, unknown>)));
    await container.exec(["sh", "-c", SERENA_SETUP]);
    const env = serenaContainerEnvironment();
    const args = ["exec", "-i", "--user", container.user, ...Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]), container.name,
      `${LSP_ROOT}/serena/bin/serena`, ...buildSerenaArgs("/tmp/project")];
    return await openSerena(repo, project, { command: runtime, args, env: Object.fromEntries(Object.entries(safeChildEnvironment()).filter((entry): entry is [string, string] => entry[1] !== undefined)), projectPath: "/tmp/project" }, container.stop, options.timeoutMs ?? 300_000);
  } catch (error) {
    await container.stop();
    throw error;
  }
}
