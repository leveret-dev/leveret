#!/usr/bin/env node
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { run } from "../exec.js";
import { isEntryPoint } from "../path.js";
import { describeServer, SERENA_VERSION, selectServers, type SerenaServer } from "./serena-catalog.js";
import { SERENA_SERVERS } from "./serena-servers.js";
import { prefetchEnvironment, serenaReviewConfig, type SerenaManifest } from "./serena.js";

export interface PrefetchOptions {
  bundle: string;
  languages?: string[];
  serenaBin?: string;
  log?: (line: string) => void;
}

/** Writes the server's fixture project under `root/<id>`. */
export async function writeFixture(root: string, server: SerenaServer): Promise<string> {
  const project = join(root, server.id);
  for (const [path, content] of Object.entries(server.files)) {
    await mkdir(dirname(join(project, path)), { recursive: true });
    await writeFile(join(project, path), content);
  }
  return project;
}

/**
 * Stages language servers into a host bundle (`--sandbox=none`): each one's fixture project is indexed once with
 * downloads allowed, which installs its server under the bundle. Every server is described before it is staged. By
 * default every non-optional server is tried and those that fail (usually a missing toolchain) are recorded as
 * unavailable; servers asked for by id must all succeed.
 */
export async function prefetchSerena(options: PrefetchOptions): Promise<SerenaManifest> {
  const log = options.log ?? ((line: string) => console.error(line));
  const servers = selectServers(SERENA_SERVERS, options.languages);
  await mkdir(options.bundle, { recursive: true });
  const configPath = join(options.bundle, "serena_config.yml");
  await writeFile(configPath, stringify(serenaReviewConfig()));
  const root = await mkdtemp(join(tmpdir(), "leveret-serena-prefetch-"));
  const env = prefetchEnvironment(options.bundle);
  const manifest: Required<SerenaManifest> = { serena_version: SERENA_VERSION, languages: [], servers: {}, unavailable: {} };
  try {
    for (const server of servers) {
      log(`staging ${describeServer(server)}`);
      const project = await writeFixture(root, server);
      const result = await run(
        options.serenaBin ?? "serena",
        ["project", "create", project, "--name", `leveret-prefetch-${server.id}`, "--ls", server.id, "--index", "--log-level", "WARNING", "--timeout", "300"],
        project,
        { timeoutMs: 30 * 60_000, env, maxBuffer: 8 * 1024 * 1024 },
      );
      if (result.code === 0) {
        manifest.languages.push(server.id);
        manifest.servers[server.id] = describeServer(server);
      } else {
        manifest.unavailable[server.id] = `rc=${result.code}: ${(result.stderr || result.stdout).trim().split("\n").slice(-3).join(" ").slice(0, 500)}`;
        log(`unavailable ${server.id}: ${manifest.unavailable[server.id]}`);
      }
    }
    // Fixture registrations are build-time scaffolding, not runtime projects.
    await writeFile(configPath, stringify(serenaReviewConfig()));
    await writeFile(join(options.bundle, "leveret-lsp-manifest.json"), `${JSON.stringify({ ...manifest, generated_at: new Date().toISOString() }, null, 2)}\n`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  const failed = Object.keys(manifest.unavailable);
  if (options.languages?.length && failed.length) throw new Error(`could not stage ${failed.join(", ")}`);
  return manifest;
}

function cli(argv: string[]): PrefetchOptions {
  let bundle = process.env.LEVERET_SERENA_BUNDLE;
  let serenaBin = process.env.LEVERET_SERENA_BIN;
  const languages: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = () => (arg.includes("=") ? arg.split("=").slice(1).join("=") : argv[++i]!);
    if (arg === "--bundle" || arg.startsWith("--bundle=")) bundle = value();
    else if (arg === "--serena-bin" || arg.startsWith("--serena-bin=")) serenaBin = value();
    else if (arg === "--language" || arg.startsWith("--language=")) languages.push(value());
    else throw new Error(`unknown prefetch argument: ${arg}`);
  }
  if (!bundle) throw new Error("--bundle or LEVERET_SERENA_BUNDLE is required");
  return { bundle, serenaBin, languages };
}

if (isEntryPoint(import.meta.url)) {
  prefetchSerena(cli(process.argv.slice(2))).then((manifest) => {
    console.log(`staged: ${manifest.languages.join(", ") || "none"}`);
  }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
