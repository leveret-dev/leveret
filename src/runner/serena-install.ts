#!/usr/bin/env node
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";
import { isEntryPoint } from "../path.js";
import { LEVERET_IMAGE, SERENA_VOLUME, resolveSandbox, runtimeCall, type ContainerRuntime } from "./container.js";
import { describeServer, LSP_ROOT, PYPI_SERVERS, SERENA_VERSION, selectServers, TOOLCHAINS, toolchainEnvironment } from "./serena-catalog.js";
import { SERENA_SERVERS } from "./serena-servers.js";
import { writeFixture } from "./prefetch-serena.js";
import { connectSerenaContainer, parseSerenaManifest, serenaReviewConfig, uvEnvironment, type SerenaManifest } from "./serena.js";

/**
 * Fills the Serena volume, as root, with network access: uv and the pinned Serena, the toolchains the servers need,
 * then each server, staged by indexing its fixture project (/fixtures/<id>). Prints `STAGED <id>` or
 * `UNAVAILABLE <id> <reason>` per server on stdout; progress goes to stderr. One install at a time (`flock`).
 */
export const INSTALL_SCRIPT = `set -eu
ARCH=$(uname -m)
mkdir -p ${LSP_ROOT}/bin ${LSP_ROOT}/toolchains ${LSP_ROOT}/home /tmp/home /tmp/fx
exec 9>${LSP_ROOT}/.install.lock
flock 9
[ -x ${LSP_ROOT}/bin/uv ] || curl -fsSL https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=${LSP_ROOT}/bin UV_NO_MODIFY_PATH=1 sh >&2
[ -x ${LSP_ROOT}/serena/bin/python ] || ${LSP_ROOT}/bin/uv venv -q --managed-python --python 3.13 ${LSP_ROOT}/serena >&2
${LSP_ROOT}/bin/uv pip install -q --python ${LSP_ROOT}/serena/bin/python "serena-agent==$LEVERET_SERENA_VERSION" >&2
for tc in $LEVERET_TOOLCHAINS; do
  echo "installing toolchain $tc" >&2
  eval "script=\\$LEVERET_TC_$tc"
  ARCH=$ARCH sh -euc "$script" >&2 || echo "toolchain $tc failed; its servers stay unavailable" >&2
done
export $LEVERET_ENV
export SERENA_HOME=${LSP_ROOT}/home SERENA_USAGE_REPORTING=false HOME=/tmp/home
for spec in $LEVERET_PYPI; do
  id=\${spec%%|*}
  echo "installing $id (\${spec#*|}) into its venv" >&2
  if ${LSP_ROOT}/bin/uv venv -q --allow-existing --managed-python --python 3.13 "${LSP_ROOT}/venvs/$id" >&2 && ${LSP_ROOT}/bin/uv pip install -q --python "${LSP_ROOT}/venvs/$id/bin/python" "\${spec#*|}" >&2; then echo "STAGED $id"; else echo "UNAVAILABLE $id pip install failed"; fi
done
for id; do
  echo "staging $id" >&2
  rm -rf "/tmp/fx/$id" && cp -r "/fixtures/$id" "/tmp/fx/$id"
  if out=$(timeout 1800 ${LSP_ROOT}/serena/bin/serena project create "/tmp/fx/$id" --name "leveret-prefetch-$id" --ls "$id" --index --log-level WARNING --timeout 300 2>&1); then
    echo "STAGED $id"
  else
    printf 'UNAVAILABLE %s %s\\n' "$id" "$(printf '%s' "$out" | tail -n 3 | tr '\\n' ' ' | cut -c 1-400)"
  fi
done
cp /fixtures/serena_config.yml ${LSP_ROOT}/home/serena_config.yml
chmod -R a+rX ${LSP_ROOT}
`;

/** Runs a container with stderr shown live, returning its stdout. */
function runLive(runtime: ContainerRuntime, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(runtime, args, { stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${runtime} run exited with ${code}`))));
  });
}

/**
 * Installs Serena and the language servers into the `leveret-serena` volume, then proves each one indexes its
 * fixture in a review's own container (no network, volume read-only). Only servers that pass are written to the
 * manifest reviews read; the others are listed with their reason.
 */
export async function installSerena(runtime: ContainerRuntime, requested: readonly string[] = [], log = (line: string) => console.error(line)): Promise<SerenaManifest> {
  const servers = selectServers(SERENA_SERVERS, requested);
  for (const server of servers) log(`will stage ${describeServer(server)}`);
  const toolchains = [...new Set(servers.flatMap((server) => server.toolchains ?? []))];
  const pypi = servers.filter((server) => PYPI_SERVERS[server.id]);
  const work = await mkdtemp(join(tmpdir(), "leveret-serena-install-"));
  try {
    const fixtures = join(work, "fixtures");
    for (const server of servers) await writeFixture(fixtures, server);
    await writeFile(join(fixtures, "serena_config.yml"), stringify(serenaReviewConfig()));
    const { PATH, ...runtimeEnv } = toolchainEnvironment();
    const uv = uvEnvironment(`${LSP_ROOT}/home`);
    const env: Record<string, string> = { ...runtimeEnv, ...uv, PATH: PATH! };
    const out = await runLive(runtime, [
      "run", "--rm", "--pull", "never", "-v", `${SERENA_VOLUME}:${LSP_ROOT}`, "-v", `${fixtures}:/fixtures:ro`,
      "-e", `LEVERET_SERENA_VERSION=${SERENA_VERSION}`, "-e", `LEVERET_TOOLCHAINS=${toolchains.join(" ")}`,
      ...toolchains.flatMap((name) => ["-e", `LEVERET_TC_${name}=${TOOLCHAINS[name]!.install}`]),
      // Applied after the toolchains are installed: GOPROXY=off and the like would stop their own installers.
      "-e", `LEVERET_ENV=${Object.entries(env).map(([key, value]) => `${key}=${value}`).join(" ")}`,
      ...Object.entries(uv).flatMap(([key, value]) => ["-e", `${key}=${value}`]),
      "-e", `LEVERET_PYPI=${pypi.map((server) => `${server.id}|${PYPI_SERVERS[server.id]!.package}`).join(" ")}`,
      LEVERET_IMAGE, "sh", "-c", INSTALL_SCRIPT, "sh", ...servers.filter((server) => !PYPI_SERVERS[server.id]).map((server) => server.id),
    ]);
    const manifest: Required<SerenaManifest> = { serena_version: SERENA_VERSION, languages: [], servers: {}, unavailable: {} };
    const staged: string[] = [];
    for (const line of out.trim().split("\n")) {
      const [verdict, id, ...reason] = line.split(" ");
      if (verdict === "STAGED" && id) staged.push(id);
      else if (verdict === "UNAVAILABLE" && id) manifest.unavailable[id] = reason.join(" ") || "staging failed";
    }
    // The same path a review takes: its own container, no network, the volume read-only.
    for (const id of staged) {
      const server = servers.find((entry) => entry.id === id)!;
      const runtimeRoot = join(work, "verify", id);
      await mkdir(runtimeRoot, { recursive: true });
      const project = await writeFixture(join(work, "projects"), server);
      try {
        const bridge = await connectSerenaContainer(project, runtimeRoot, runtime, { manifest: { languages: [id] } });
        const indexed = bridge.indexing?.languages.includes(id);
        await bridge.close();
        if (!indexed) throw new Error("did not index its fixture");
        manifest.languages.push(id);
        manifest.servers[id] = describeServer(server);
        log(`verified ${id}`);
      } catch (error) {
        manifest.unavailable[id] = `offline check failed: ${String(error).slice(0, 400)}`;
      }
    }
    for (const [id, reason] of Object.entries(manifest.unavailable)) log(`unavailable ${id}: ${reason}`);
    // Servers verified by an earlier install and not retried now stay.
    const previous = await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "--mount", `type=volume,src=${SERENA_VOLUME},dst=${LSP_ROOT},readonly`, LEVERET_IMAGE,
      "sh", "-c", `cat ${LSP_ROOT}/home/leveret-lsp-manifest.json 2>/dev/null || echo '{"languages":[]}'`]).then(parseSerenaManifest);
    const retried = new Set(servers.map((server) => server.id));
    for (const id of previous.languages.filter((id) => !retried.has(id))) {
      manifest.languages.push(id);
      manifest.servers[id] = previous.servers?.[id] ?? id;
    }
    const order = SERENA_SERVERS.map((server) => server.id);
    manifest.languages.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const out2 = join(work, "out");
    await mkdir(out2);
    await writeFile(join(out2, "manifest.json"), `${JSON.stringify({ ...manifest, generated_at: new Date().toISOString() }, null, 2)}\n`);
    await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "-v", `${SERENA_VOLUME}:${LSP_ROOT}`, "-v", `${out2}:/out:ro`, LEVERET_IMAGE,
      "sh", "-c", `cp /out/manifest.json ${LSP_ROOT}/home/.manifest.tmp && chmod a+r ${LSP_ROOT}/home/.manifest.tmp && mv ${LSP_ROOT}/home/.manifest.tmp ${LSP_ROOT}/home/leveret-lsp-manifest.json`]);
    const failed = Object.keys(manifest.unavailable);
    if (requested.length && failed.length) throw new Error(`could not install ${failed.join(", ")}`);
    return manifest;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

const USAGE = "usage: leveret-serena install [language-server-id ...]";

async function main(argv: string[]): Promise<void> {
  const [command, ...ids] = argv;
  if (command !== "install") throw new Error(USAGE);
  const sandbox = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
  if (sandbox.sandbox !== "container") throw new Error("leveret-serena needs Docker or Podman");
  const manifest = await installSerena(sandbox.runtime, ids);
  process.stdout.write(`installed: ${manifest.languages.join(", ") || "none"}\n`);
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
