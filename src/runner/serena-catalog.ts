/**
 * The language servers Leveret can stage for Serena, and the toolchains it installs for them. The server list itself
 * (serena-servers.ts) is maintained by hand from the pinned Serena release; this module holds its shape and Leveret's choices.
 */

/** The Serena release the server list was generated from; `leveret-serena install` installs exactly this one. */
export const SERENA_VERSION = "2.1.0";

export interface SerenaServer {
  /** Serena's language-server id, as `--ls` and project.yml name it. */
  id: string;
  /** The actual server Serena runs for it. */
  server: string;
  /** The version Serena pins, or null when it runs whatever the toolchain provides. */
  version: string | null;
  /** Its license, as upstream states it; proprietary terms are spelled out. */
  license: string;
  /** How Serena gets it: a release download, npm, uvx, a toolchain already on PATH, Serena itself, or a running editor. */
  source: "download" | "npm" | "uvx" | "host" | "builtin" | "remote";
  /** Commands it needs on PATH (alternatives joined by "or"). */
  requires: string[];
  /** File extensions that start it in a review. */
  extensions: string[];
  /** The smallest project it indexes at install time, to stage it and prove it works offline. */
  files: Record<string, string>;
  /** Toolchains `leveret-serena install` provides for it (`TOOLCHAINS`). */
  toolchains?: string[];
  /** Staged only when asked for by id: it overlaps a default server's files, or needs something only the operator has. */
  optional?: boolean;
}

/** Where the volume is mounted, in the install container and the review's Serena container alike. */
export const LSP_ROOT = "/lsp";
/** uv's managed Python 3.13, linked beside uv by `leveret-serena install`: the `python3` harness containers run. */
export const PYTHON_LINK = `${LSP_ROOT}/bin/python3`;
/** Where `leveret-serena install` records what it installed and verified. */
export const TOOLS_MANIFEST = `${LSP_ROOT}/home/leveret-lsp-manifest.json`;
const TOOLCHAIN_ROOT = `${LSP_ROOT}/toolchains`;

export interface Toolchain {
  /** POSIX sh run as root in the install container, with `$ARCH` set to `x86_64` or `aarch64`; installs under `TOOLCHAIN_ROOT`. */
  install: string;
  /** Directories it adds to PATH. */
  path: string[];
  /** The command in the first `path` directory whose presence shows the toolchain installed. */
  command: string;
  /** What a harness container cannot do with it, for the standing instructions. */
  limit?: string;
  /** Environment it needs at run time. */
  env?: Record<string, string>;
}

/**
 * Toolchains installed with their vendors' official installers or release archives, at their current stable release,
 * like the harness CLIs. A server whose toolchain is not here, and whose source is `host`, stays unavailable.
 */
export const TOOLCHAINS: Record<string, Toolchain> = {
  go: {
    install: `rel=$(curl -fsSL 'https://go.dev/dl/?mode=json' | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const a=process.argv[1]==="aarch64"?"arm64":"amd64";const f=JSON.parse(s)[0].files.find(f=>f.os==="linux"&&f.arch===a&&f.kind==="archive");console.log(f.filename+" "+f.sha256)})' "$ARCH")
set -- $rel
curl -fsSLo /tmp/go.tgz "https://go.dev/dl/$1"
echo "$2  /tmp/go.tgz" | sha256sum -c -
rm -rf ${TOOLCHAIN_ROOT}/go && mkdir -p ${TOOLCHAIN_ROOT}/go && tar -xzf /tmp/go.tgz -C ${TOOLCHAIN_ROOT}/go --strip-components=1 && rm /tmp/go.tgz
GOBIN=${TOOLCHAIN_ROOT}/go/bin GOPATH=/tmp/gopath GOTOOLCHAIN=local ${TOOLCHAIN_ROOT}/go/bin/go install golang.org/x/tools/gopls@latest`,
    path: [`${TOOLCHAIN_ROOT}/go/bin`],
    command: "go",
    env: { GOROOT: `${TOOLCHAIN_ROOT}/go`, GOTOOLCHAIN: "local", GOPROXY: "off", CGO_ENABLED: "0" },
  },
  rust: {
    install: `curl -fsSL https://sh.rustup.rs | RUSTUP_HOME=${TOOLCHAIN_ROOT}/rustup CARGO_HOME=${TOOLCHAIN_ROOT}/cargo sh -s -- -y --no-modify-path --profile minimal --component rust-analyzer,rust-src`,
    path: [`${TOOLCHAIN_ROOT}/cargo/bin`],
    command: "cargo",
    limit: "no C linker: `cargo check` works, builds and tests do not",
    env: { RUSTUP_HOME: `${TOOLCHAIN_ROOT}/rustup`, CARGO_HOME: `${TOOLCHAIN_ROOT}/cargo`, CARGO_NET_OFFLINE: "true" },
  },
  java: {
    install: `a=x64; [ "$ARCH" = aarch64 ] && a=aarch64
curl -fsSLo /tmp/jdk.tgz "https://api.adoptium.net/v3/binary/latest/21/ga/linux/$a/jdk/hotspot/normal/eclipse"
rm -rf ${TOOLCHAIN_ROOT}/java && mkdir -p ${TOOLCHAIN_ROOT}/java && tar -xzf /tmp/jdk.tgz -C ${TOOLCHAIN_ROOT}/java --strip-components=1 && rm /tmp/jdk.tgz`,
    path: [`${TOOLCHAIN_ROOT}/java/bin`],
    command: "java",
    env: { JAVA_HOME: `${TOOLCHAIN_ROOT}/java` },
  },
  dotnet: {
    // dotnet-install adds each release beside the last: install into an empty folder, swapped in only once it worked.
    install: `curl -fsSLo /tmp/dotnet-install.sh https://dot.net/v1/dotnet-install.sh
rm -rf ${TOOLCHAIN_ROOT}/dotnet.new
DOTNET_CLI_TELEMETRY_OPTOUT=1 bash /tmp/dotnet-install.sh --channel 10.0 --install-dir ${TOOLCHAIN_ROOT}/dotnet.new --no-path || { rm -rf ${TOOLCHAIN_ROOT}/dotnet.new; exit 1; }
rm -rf ${TOOLCHAIN_ROOT}/dotnet && mv ${TOOLCHAIN_ROOT}/dotnet.new ${TOOLCHAIN_ROOT}/dotnet`,
    path: [`${TOOLCHAIN_ROOT}/dotnet`],
    command: "dotnet",
    env: { DOTNET_ROOT: `${TOOLCHAIN_ROOT}/dotnet`, DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_SYSTEM_GLOBALIZATION_INVARIANT: "1", DOTNET_NOLOGO: "1" },
  },
  deno: {
    install: `curl -fsSL https://deno.land/install.sh | DENO_INSTALL=${TOOLCHAIN_ROOT}/deno sh -s -- -y --no-modify-path`,
    path: [`${TOOLCHAIN_ROOT}/deno/bin`],
    command: "deno",
    env: { DENO_NO_UPDATE_CHECK: "1" },
  },
  lean: {
    // elan keeps every Lean release it resolved "stable" to: install into an empty folder, with the toolchain fetched
    // there (elan-init only records "stable"), and swap it in only once that worked.
    install: `curl -fsSLo /tmp/elan-init.sh https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh
rm -rf ${TOOLCHAIN_ROOT}/elan.new
ELAN_HOME=${TOOLCHAIN_ROOT}/elan.new sh /tmp/elan-init.sh -y --no-modify-path --default-toolchain stable || { rm -rf ${TOOLCHAIN_ROOT}/elan.new; exit 1; }
ELAN_HOME=${TOOLCHAIN_ROOT}/elan.new ${TOOLCHAIN_ROOT}/elan.new/bin/elan toolchain install stable || { rm -rf ${TOOLCHAIN_ROOT}/elan.new; exit 1; }
rm -rf ${TOOLCHAIN_ROOT}/elan && mv ${TOOLCHAIN_ROOT}/elan.new ${TOOLCHAIN_ROOT}/elan`,
    path: [`${TOOLCHAIN_ROOT}/elan/bin`],
    command: "lean",
    env: { ELAN_HOME: `${TOOLCHAIN_ROOT}/elan` },
  },
};

/**
 * Servers Serena runs from PyPI through uvx. uv needs a writable cache even offline, so a read-only volume cannot
 * serve uvx: each is installed into a venv of its own on the volume instead, and the review's project.yml points
 * Serena's \`ls_path\` at the venv's entrypoint.
 */
export const PYPI_SERVERS: Record<string, { package: string; entrypoint: string }> = {
  // The nodejs extra bundles the Node.js pyright runs on, so nothing is fetched at first launch.
  python: { package: "pyright[nodejs]", entrypoint: "pyright-langserver" },
  python_ty: { package: "ty", entrypoint: "ty" },
  python_pyrefly: { package: "pyrefly", entrypoint: "pyrefly" },
  python_basedpyright: { package: "basedpyright", entrypoint: "basedpyright-langserver" },
  fortran: { package: "fortls", entrypoint: "fortls" },
  julia_fatou: { package: "fatou", entrypoint: "fatou" },
};

/** The venv entrypoint of a PyPI server on the volume. */
export const pypiServerPath = (id: string): string => `${LSP_ROOT}/venvs/${id}/bin/${PYPI_SERVERS[id]!.entrypoint}`;

/** The server's one-line description, so the operator sees what is downloaded before it is. */
export function describeServer(server: SerenaServer): string {
  const how = {
    download: "release download",
    npm: "npm package",
    uvx: "PyPI package via uv",
    host: server.toolchains ? `toolchain installed by Leveret (${server.toolchains.join(", ")})` : `needs ${server.requires.join(", ") || "its toolchain"} on PATH`,
    builtin: "ships with Serena",
    remote: "connects to a running editor",
  }[server.source];
  return `${server.id}: ${server.server}${server.version ? ` ${server.version}` : ""} (${how}; license: ${server.license})`;
}

/** The ids staged by default, or the requested ones; an unknown id is refused. */
export function selectServers(all: readonly SerenaServer[], requested?: readonly string[]): SerenaServer[] {
  if (!requested?.length) return all.filter((server) => !server.optional);
  const unknown = requested.filter((id) => !all.some((server) => server.id === id));
  if (unknown.length) throw new Error(`unknown Serena language server: ${unknown.join(", ")}`);
  return all.filter((server) => requested.includes(server.id));
}

/** PATH and environment for the toolchains, before the image's own PATH. */
export function toolchainEnvironment(): Record<string, string> {
  const env: Record<string, string> = {};
  const path: string[] = [`${LSP_ROOT}/bin`];
  for (const toolchain of Object.values(TOOLCHAINS)) {
    path.push(...toolchain.path);
    Object.assign(env, toolchain.env);
  }
  env.PATH = [...path, "/usr/local/bin", "/usr/bin", "/bin"].join(":");
  return env;
}
