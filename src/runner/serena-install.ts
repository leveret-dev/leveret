#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { isEntryPoint } from "../path.js";
import { ENGINE_CHECK_SCRIPT, ENGINE_ENVIRONMENT, ENGINE_TOOLS, engineInstallScript } from "../engines/catalog.js";
import { containerIdentity, LEVERET_IMAGE, TOOLS_VOLUME, resolveSandbox, runtimeCall, type ContainerRuntime } from "./container.js";
import { describeServer, LSP_ROOT, TOOLS_MANIFEST, PYPI_SERVERS, PYTHON_LINK, SERENA_VERSION, selectServers, TOOLCHAINS, toolchainEnvironment, type SerenaServer } from "./serena-catalog.js";
import { SERENA_SERVERS } from "./serena-servers.js";
import { connectSerenaContainer, parseSerenaManifest, serenaReviewConfig, type SerenaManifest } from "./serena.js";

const serverById = new Map(SERENA_SERVERS.map((server) => [server.id, server]));

/** The servers to verify offline: those staged now and those an earlier install verified, which it may have broken. */
export function serversToVerify(staged: readonly string[], previous: readonly string[]): string[] {
  return [...new Set([...staged, ...previous])].filter((id) => serverById.has(id));
}

/** The ids that fail the install: requested or verified before, and not verified now. */
export function lostServers(requested: readonly string[], previous: readonly string[], verified: readonly string[]): string[] {
  return [...new Set([...requested, ...previous])].filter((id) => serverById.has(id) && !verified.includes(id));
}

/**
 * The servers to stage: those requested and, when the volume holds another Serena version, every server verified
 * before, since the install then drops the old version's server downloads (`LEVERET_FRESH_SERVERS`).
 */
export function serversToStage(selected: readonly SerenaServer[], previous: SerenaManifest): SerenaServer[] {
  if (!serenaChanged(previous)) return [...selected];
  return SERENA_SERVERS.filter((server) => selected.some((one) => one.id === server.id) || previous.languages.includes(server.id));
}

function serenaChanged(previous: SerenaManifest): boolean {
  return previous.serena_version !== undefined && previous.serena_version !== SERENA_VERSION;
}

/** Writes the server's fixture project under `root/<id>`. */
export async function writeFixture(root: string, server: SerenaServer): Promise<string> {
  const project = join(root, server.id);
  for (const [path, content] of Object.entries(server.files)) {
    await mkdir(dirname(join(project, path)), { recursive: true });
    await writeFile(join(project, path), content);
  }
  // The verification container's user reads it through the other-permission bits, whatever the installer's umask.
  await promisify(execFile)("chmod", ["-R", "a+rX", project]);
  return project;
}

/**
 * Fills the tools volume, as root, with network access: uv and the pinned Serena, the toolchains the servers need,
 * the scan engines (src/engines/catalog.ts), then each server, staged by indexing its fixture project (/fixtures/<id>). Prints `STAGED <id>` or
 * `UNAVAILABLE <id> <reason>` per server on stdout; progress goes to stderr. One install at a time (`flock`).
 */
export const INSTALL_SCRIPT = `set -eu
ARCH=$(uname -m)
mkdir -p ${LSP_ROOT}/bin ${LSP_ROOT}/toolchains /tmp/home /tmp/fx
exec 9>${LSP_ROOT}/.install.lock
flock 9
mkdir -p ${LSP_ROOT}/home/language_servers
[ -x ${LSP_ROOT}/bin/uv ] || curl -fsSL https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=${LSP_ROOT}/bin UV_NO_MODIFY_PATH=1 sh >&2
[ -x ${LSP_ROOT}/serena/bin/python ] || ${LSP_ROOT}/bin/uv venv -q --managed-python --python 3.13 ${LSP_ROOT}/serena >&2
${LSP_ROOT}/bin/uv pip install -q --python ${LSP_ROOT}/serena/bin/python "serena-agent==$LEVERET_SERENA_VERSION" >&2
# Harness containers run this as python3; a failure leaves them without Python, not the install failed.
ln -sfn "$(${LSP_ROOT}/bin/uv python find --managed-python --no-project 3.13)" ${PYTHON_LINK} || echo "linking python3 failed" >&2
for script in /fixtures/.toolchains/*.sh; do
  [ -e "$script" ] || continue
  echo "installing toolchain $(basename "$script" .sh)" >&2
  ARCH=$ARCH sh -eu "$script" >&2 || echo "toolchain $(basename "$script" .sh) failed; its servers stay unavailable" >&2
done
while read -r id spec; do
  echo "installing $id ($spec) into its venv" >&2
  if ${LSP_ROOT}/bin/uv venv -q --allow-existing --managed-python --python 3.13 "${LSP_ROOT}/venvs/$id" >&2 && ${LSP_ROOT}/bin/uv pip install -q --python "${LSP_ROOT}/venvs/$id/bin/python" "$spec" >&2; then echo "STAGED $id"; else echo "UNAVAILABLE $id pip install failed"; fi
done < /fixtures/.pypi
echo "installing scan engines" >&2
ARCH=$ARCH sh -u /fixtures/.engines.sh || echo "scan engines install failed" >&2
# Applied only now: GOPROXY=off and the like would stop the toolchains' own installers.
set -a
. /fixtures/.env
set +a
export SERENA_HOME=${LSP_ROOT}/home SERENA_USAGE_REPORTING=false HOME=/tmp/home
# Each Serena version downloads its servers into folders of their own: once the new one is in, the old one's only take space.
[ -z "\${LEVERET_FRESH_SERVERS:-}" ] || { rm -rf ${LSP_ROOT}/home/language_servers && mkdir -p ${LSP_ROOT}/home/language_servers; }
for id; do
  echo "staging $id" >&2
  rm -rf "/tmp/fx/$id" && cp -r "/fixtures/$id" "/tmp/fx/$id"
  if out=$(timeout 1800 ${LSP_ROOT}/serena/bin/serena project create "/tmp/fx/$id" --name "leveret-install-$id" --ls "$id" --index --log-level WARNING --timeout 300 2>&1); then
    echo "STAGED $id"
  else
    printf 'UNAVAILABLE %s %s\\n' "$id" "$(printf '%s' "$out" | tail -n 3 | tr '\\n' ' ' | cut -c 1-400)"
  fi
done
cp /fixtures/serena_config.yml ${LSP_ROOT}/home/serena_config.yml
mkdir -p ${LSP_ROOT}/leveret && cp /fixtures/.sitecustomize.py ${LSP_ROOT}/leveret/sitecustomize.py
# Reviews never run uv, and the venvs keep their files: the cache would only collect every version ever installed.
${LSP_ROOT}/bin/uv cache clean -q >&2 || echo "uv cache clean failed" >&2
chmod -R a+rX ${LSP_ROOT}
`;

/**
 * Loaded into Serena in review containers. Serena chmods each cached server binary at every launch; on the read-only
 * volume that fails although the mode is already right, so that one case is let through.
 */
export const SERENA_SITECUSTOMIZE = `import errno, os, stat

_chmod = os.chmod


def _chmod_read_only(path, mode, *args, **kwargs):
    try:
        return _chmod(path, mode, *args, **kwargs)
    except OSError as error:
        if error.errno != errno.EROFS or stat.S_IMODE(os.stat(path).st_mode) & stat.S_IMODE(mode) != stat.S_IMODE(mode):
            raise


os.chmod = _chmod_read_only
`;

/** uv keeps the Python that Serena and the PyPI servers' venvs run on inside the volume. */
const UV_ENV = { UV_CACHE_DIR: `${LSP_ROOT}/home/uv-cache`, UV_PYTHON_INSTALL_DIR: `${LSP_ROOT}/home/uv-python` };

/** The install script's verdicts: staged ids, and unavailable ones with their reason. */
export function parseInstallOutput(out: string): { staged: string[]; unavailable: Record<string, string> } {
  const staged: string[] = [];
  const unavailable: Record<string, string> = {};
  for (const line of out.split("\n")) {
    const match = /^(STAGED|UNAVAILABLE) (\S+) ?(.*)$/.exec(line);
    if (!match) continue;
    if (match[1] === "STAGED") staged.push(match[2]!);
    else unavailable[match[2]!] = match[3] || "staging failed";
  }
  return { staged, unavailable };
}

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

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
};

/**
 * Takes the host's install lock and returns its release: staging, verification and the manifest it publishes are
 * one transaction, or two installs would each publish a manifest without the other's servers. A lock whose owner
 * process is gone is reported, not taken over: two installs taking it over at once would both hold it.
 */
export async function installLock(path = join(tmpdir(), `${TOOLS_VOLUME}.install.lock`), log = (line: string) => console.error(line)): Promise<() => Promise<void>> {
  for (let waiting = false; ; await new Promise((resolve) => setTimeout(resolve, 500))) {
    try {
      await writeFile(path, String(process.pid), { flag: "wx" });
      return () => unlink(path).catch(() => {});
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const owner = Number(await readFile(path, "utf8").catch(() => ""));
    // An empty file is a lock being written: wait.
    if (owner > 0 && !alive(owner)) throw new Error(`${path} is held by pid ${owner}, which no longer runs: remove it if no other install is running`);
    if (!waiting) log(`waiting for another leveret-serena install (pid ${owner || "?"})`);
    waiting = true;
  }
}

/**
 * Installs Serena and the language servers into the `leveret-tools` volume, then proves each one indexes its
 * fixture in a review's own container (no network, volume read-only). Only servers that pass are written to the
 * manifest reviews read; the others are listed with their reason.
 */
export async function installSerena(runtime: ContainerRuntime, requested: readonly string[] = [], log = (line: string) => console.error(line)): Promise<SerenaManifest> {
  const selected = selectServers(SERENA_SERVERS, requested); // unknown ids fail before the lock wait
  const release = await installLock(undefined, log);
  const work = await mkdtemp(join(tmpdir(), "leveret-serena-install-"));
  try {
    // The earlier install's servers: restaged after a Serena change, and verified again (their toolchain may be reinstalled).
    const previous = await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "--mount", `type=volume,src=${TOOLS_VOLUME},dst=${LSP_ROOT},readonly`, LEVERET_IMAGE,
      "sh", "-c", `cat ${TOOLS_MANIFEST} 2>/dev/null || echo '{"languages":[]}'`]).then(parseSerenaManifest);
    const servers = serversToStage(selected, previous);
    for (const server of servers) log(`will stage ${describeServer(server)}`);
    // Go always: govulncheck is built and run with it.
    const toolchains = [...new Set(["go", ...servers.flatMap((server) => server.toolchains ?? [])])];
    const pypi = servers.filter((server) => PYPI_SERVERS[server.id]);
    const fixtures = join(work, "fixtures");
    for (const server of servers) await writeFixture(fixtures, server);
    await writeFile(join(fixtures, "serena_config.yml"), stringify(serenaReviewConfig()));
    await writeFile(join(fixtures, ".sitecustomize.py"), SERENA_SITECUSTOMIZE);
    await mkdir(join(fixtures, ".toolchains"));
    for (const name of toolchains) await writeFile(join(fixtures, ".toolchains", `${name}.sh`), `${TOOLCHAINS[name]!.install}\n`);
    await writeFile(join(fixtures, ".engines.sh"), `${engineInstallScript()}\n`);
    await writeFile(join(fixtures, ".pypi"), pypi.map((server) => `${server.id} ${PYPI_SERVERS[server.id]!.package}==${server.version}\n`).join(""));
    await writeFile(join(fixtures, ".env"), Object.entries(toolchainEnvironment()).map(([key, value]) => `${key}='${value}'\n`).join(""));
    const out = await runLive(runtime, [
      "run", "--rm", "--pull", "never", "-v", `${TOOLS_VOLUME}:${LSP_ROOT}`, "-v", `${fixtures}:/fixtures:ro`,
      "-e", `LEVERET_SERENA_VERSION=${SERENA_VERSION}`, ...(serenaChanged(previous) ? ["-e", "LEVERET_FRESH_SERVERS=1"] : []), ...Object.entries(UV_ENV).flatMap(([key, value]) => ["-e", `${key}=${value}`]),
      LEVERET_IMAGE, "sh", "-c", INSTALL_SCRIPT, "sh", ...servers.filter((server) => !PYPI_SERVERS[server.id]).map((server) => server.id),
    ]);
    const { staged, unavailable } = parseInstallOutput(out);
    const manifest: Required<SerenaManifest> = { serena_version: SERENA_VERSION, languages: [], servers: {}, unavailable, engines: {} };
    // The same path a review takes: its own container, no network, the volume read-only.
    for (const id of serversToVerify(staged, previous.languages)) {
      const server = serverById.get(id)!;
      const runtimeRoot = join(work, "verify", id);
      await mkdir(runtimeRoot, { recursive: true });
      const project = await writeFixture(fixtures, server); // earlier servers have no fixture from this run
      try {
        const bridge = await connectSerenaContainer(project, runtimeRoot, runtime, { manifest: { languages: [id] } });
        const indexed = bridge.indexing?.languages.includes(id);
        await bridge.close();
        if (!indexed) throw new Error("did not index its fixture");
        manifest.languages.push(id);
        manifest.servers[id] = describeServer(server);
        // An earlier server whose restaging failed (a network blip) but whose files still work is kept.
        delete manifest.unavailable[id];
        log(`verified ${id}`);
      } catch (error) {
        manifest.unavailable[id] = `offline check failed: ${String(error).slice(0, 400)}`;
      }
    }
    const generatedAt = new Date().toISOString();
    // Each engine must run offline, as a review's user, from the read-only volume.
    const identity = await containerIdentity(runtime);
    const checked = await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "--user", identity.user, ...(identity.keepId ? ["--userns", "keep-id"] : []),
      "--read-only", "--tmpfs", "/tmp:exec", "--mount", `type=volume,src=${TOOLS_VOLUME},dst=${LSP_ROOT},readonly`,
      ...Object.entries(ENGINE_ENVIRONMENT).flatMap(([key, value]) => ["-e", `${key}=${value}`]), LEVERET_IMAGE, "sh", "-c", ENGINE_CHECK_SCRIPT]).catch(() => "");
    for (const tool of ENGINE_TOOLS) {
      // An engine with prefetched data names when it was fetched: its identity, and so the App's scan cache, moves with a refresh.
      if (checked.split("\n").includes(tool.bin)) manifest.engines[tool.bin] = tool.data ? `${tool.version} (data ${generatedAt})` : tool.version;
      else log(`scan engine ${tool.bin} ${tool.version} did not run offline`);
    }
    for (const [id, reason] of Object.entries(manifest.unavailable)) log(`unavailable ${id}: ${reason}`);
    const order = SERENA_SERVERS.map((server) => server.id);
    manifest.languages.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const manifestDir = join(work, "out");
    await mkdir(manifestDir);
    await writeFile(join(manifestDir, "manifest.json"), `${JSON.stringify({ ...manifest, generated_at: generatedAt }, null, 2)}\n`);
    await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "-v", `${TOOLS_VOLUME}:${LSP_ROOT}`, "-v", `${manifestDir}:/out:ro`, LEVERET_IMAGE,
      "sh", "-c", `cp /out/manifest.json ${LSP_ROOT}/home/.manifest.tmp && chmod a+r ${LSP_ROOT}/home/.manifest.tmp && mv ${LSP_ROOT}/home/.manifest.tmp ${TOOLS_MANIFEST}`]);
    // The manifest is written regardless.
    const failed = lostServers(requested, previous.languages, manifest.languages);
    // A refresh that failed kept the previous data: the volume still works, but the install did not do what it was asked.
    failed.push(...out.split("\n").filter((line) => line.startsWith("STALE ")).map((line) => `${line.slice(6)} (its refresh failed; the previous copy is kept)`));
    failed.push(...ENGINE_TOOLS.filter((tool) => !manifest.engines[tool.bin]).map((tool) => `scan engine ${tool.bin}`));
    if (failed.length) throw new Error(`could not install or keep ${failed.join(", ")}`);
    return manifest;
  } finally {
    await rm(work, { recursive: true, force: true });
    await release();
  }
}

const USAGE = "usage: leveret-serena install [language-server-id ...]";

async function main(argv: string[]): Promise<void> {
  const [command, ...ids] = argv;
  if (command !== "install") throw new Error(USAGE);
  const manifest = await installSerena(resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME }), ids);
  process.stdout.write(`installed: ${manifest.languages.join(", ") || "none"}\nscan engines: ${Object.entries(manifest.engines ?? {}).map(([bin, version]) => `${bin} ${version}`).join(", ")}\n`);
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
