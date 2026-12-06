/**
 * The scan engines `leveret-serena install` puts on the tools volume, each at a pinned version: release binaries by
 * their SHA-256, PyPI and npm packages by version (both registries refuse to replace a published file), and
 * govulncheck through the Go module proxy, whose checksum database verifies it. Reviews run them from the volume, in
 * a sandbox container (sandbox.ts), never from the host's PATH.
 */
import { LSP_ROOT } from "../runner/serena-catalog.js";

export const ENGINE_ROOT = `${LSP_ROOT}/engines`;
export const ENGINE_BIN = `${ENGINE_ROOT}/bin`;
/** The Go toolchain the volume already holds for gopls; govulncheck loads packages with it. */
const GO_BIN = `${LSP_ROOT}/toolchains/go/bin`;

/** The registry rule packs the semgrep engine uses, fetched at install time so scans need no network. */
const SEMGREP_PACKS = ["security-audit", "php", "python", "javascript"] as const;
export const semgrepPack = (name: (typeof SEMGREP_PACKS)[number]): string => `${ENGINE_ROOT}/semgrep/${name}.yml`;

/** osv-scanner's offline databases, one per ecosystem the engine's manifests cover. */
const OSV_ECOSYSTEMS = ["npm", "PyPI", "Packagist", "Go", "crates.io", "RubyGems"];
const OSV_DB = `${ENGINE_ROOT}/osv`;
const osvDatabase = (eco: string): string => `${OSV_DB}/osv-scalibr/${eco}/all.zip`;

type Arch = "x86_64" | "aarch64";

export interface EngineTool {
  bin: string;
  version: string;
  /** Prints the version and exits 0: the offline check after install. */
  versionArgs: string[];
  /** Files on the volume it cannot scan without (prefetched rule packs, databases). */
  data?: string[];
  /** POSIX sh run as root in the install container (`$ARCH` set, `fetch`, `pypi` and `$B` defined by `ENGINE_INSTALL_PRELUDE`). */
  install: string;
}

const github = (repo: string, tag: string, asset: string): string => `https://github.com/${repo}/releases/download/${tag}/${asset}`;

/** A release binary: one archive per architecture, checked against its SHA-256, and the member that is the binary. */
function release(bin: string, version: string, versionArgs: string[], member: string, assets: Record<Arch, [url: string, sha256: string]>): EngineTool {
  const lines = (Object.entries(assets) as [Arch, [string, string]][]).map(([arch, [url, sha]]) => `  ${arch}) fetch ${bin} ${url} ${sha} ${member} ;;`);
  return { bin, version, versionArgs, install: `case $ARCH in\n${lines.join("\n")}\nesac` };
}

// shortcut: PyPI pins only the engine itself (its dependencies and uv's Python 3.13 float); add a hash-locked requirements file if one ever breaks a scan.
const withData = (tool: EngineTool, data: string[]): EngineTool => ({ ...tool, data });
// shortcut: npm pins jscpd itself, not its dependency tree; ship a lockfile if a dependency ever breaks a scan.
const npm = (bin: string, version: string): EngineTool => ({ bin, version, versionArgs: ["--version"], install: `npm install -g -q --prefix ${ENGINE_ROOT}/npm --ignore-scripts ${bin}@${version} >&2 && ln -sf ${ENGINE_ROOT}/npm/bin/${bin} $B/${bin}` });
const pypi = (bin: string, version: string, data?: string[]): EngineTool => ({ bin, version, versionArgs: ["--version"], install: `pypi ${bin} ${version}`, ...(data ? { data } : {}) });

export const ENGINE_TOOLS: EngineTool[] = [
  release("gitleaks", "8.30.1", ["version"], "gitleaks", {
    x86_64: [github("gitleaks/gitleaks", "v8.30.1", "gitleaks_8.30.1_linux_x64.tar.gz"), "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"],
    aarch64: [github("gitleaks/gitleaks", "v8.30.1", "gitleaks_8.30.1_linux_arm64.tar.gz"), "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080"],
  }),
  release("actionlint", "1.7.12", ["-version"], "actionlint", {
    x86_64: [github("rhysd/actionlint", "v1.7.12", "actionlint_1.7.12_linux_amd64.tar.gz"), "8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8"],
    aarch64: [github("rhysd/actionlint", "v1.7.12", "actionlint_1.7.12_linux_arm64.tar.gz"), "325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6"],
  }),
  release("typos", "1.52.2", ["--version"], "typos", {
    x86_64: [github("crate-ci/typos", "v1.52.2", "typos-v1.52.2-x86_64-unknown-linux-musl.tar.gz"), "3b13d1291281d39d01822e54035636487a7a0f228e70097899b1e33aeb0e7e93"],
    aarch64: [github("crate-ci/typos", "v1.52.2", "typos-v1.52.2-aarch64-unknown-linux-musl.tar.gz"), "f2f54b567f5f4688f000f1bf85c585ee22cce3b55befc9418bcdd4c5adc16595"],
  }),
  withData(release("osv-scanner", "2.7.1", ["--version"], "osv-scanner", {
    x86_64: [github("google/osv-scanner", "v2.7.1", "osv-scanner_linux_amd64"), "fb7dab19a8bd9bbe5c3189f09d4b7ee1820c9553a23bac202648a56efd2f6ee8"],
    aarch64: [github("google/osv-scanner", "v2.7.1", "osv-scanner_linux_arm64"), "983d22fbad9724514e3fcc6acc83b5fa64c5ffa6b0d9f510028f22c1b223ff81"],
  }), OSV_ECOSYSTEMS.map(osvDatabase)),
  release("ast-grep", "0.51.3", ["--version"], "ast-grep", {
    x86_64: [github("ast-grep/ast-grep", "0.51.3", "app-x86_64-unknown-linux-gnu.zip"), "22803eb0c5bf83164fb7fd76d4721d355ecf0c8466ef47342c1ec7d80897ca47"],
    aarch64: [github("ast-grep/ast-grep", "0.51.3", "app-aarch64-unknown-linux-gnu.zip"), "5b44fd68e78744934b359b07badce347d4197ed50b341d50f1f99d056ecedb08"],
  }),
  release("shellcheck", "0.11.0", ["--version"], "shellcheck-v0.11.0/shellcheck", {
    x86_64: [github("koalaman/shellcheck", "v0.11.0", "shellcheck-v0.11.0.linux.x86_64.tar.gz"), "b7af85e41cc99489dcc21d66c6d5f3685138f06d34651e6d34b42ec6d54fe6f6"],
    aarch64: [github("koalaman/shellcheck", "v0.11.0", "shellcheck-v0.11.0.linux.aarch64.tar.gz"), "68a8133197a50beb8803f8d42f9908d1af1c5540d4bb05fdfca8c1fa47decefc"],
  }),
  pypi("semgrep", "1.186.0", SEMGREP_PACKS.map(semgrepPack)),
  pypi("ruff", "0.17.6"),
  pypi("zizmor", "1.33.1"),
  pypi("lizard", "1.26.1"),
  npm("jscpd", "5.4.3"),
  // shortcut: govulncheck is built by the volume's Go, which tracks the current release; pin it there if stdlib results must not move.
  { bin: "govulncheck", version: "1.10.0", versionArgs: ["-version"], install: `GOBIN=$B GOPATH=/tmp/gopath GOTOOLCHAIN=local ${GO_BIN}/go install golang.org/x/vuln/cmd/govulncheck@v1.10.0` },
];

/** Shell helpers the tools' install lines use. */
const ENGINE_INSTALL_PRELUDE = `B=${ENGINE_BIN}
mkdir -p $B ${ENGINE_ROOT}/semgrep /tmp/engines
fetch() {
  rm -rf "/tmp/engines/$1" && mkdir -p "/tmp/engines/$1" && curl -fsSLo "/tmp/engines/$1.dl" "$2" && echo "$3  /tmp/engines/$1.dl" | sha256sum -c - >&2 || return 1
  case $2 in
    *.zip) unzip -q -o -d "/tmp/engines/$1" "/tmp/engines/$1.dl" ;;
    *.tar.gz) tar -xzf "/tmp/engines/$1.dl" -C "/tmp/engines/$1" ;;
    *) cp "/tmp/engines/$1.dl" "/tmp/engines/$1/$4" ;;
  esac && install -m 755 "/tmp/engines/$1/$4" "$B/$1"
}
pypi() {
  ${LSP_ROOT}/bin/uv venv -q --allow-existing --managed-python --python 3.13 "${ENGINE_ROOT}/venvs/$1" >&2 && ${LSP_ROOT}/bin/uv pip install -q --python "${ENGINE_ROOT}/venvs/$1/bin/python" "$1==$2" >&2 && ln -sf "${ENGINE_ROOT}/venvs/$1/bin/$1" "$B/$1"
}`;

/** Each piece is fetched again on every install: a re-run refreshes the rule packs and vulnerability databases. */
function prefetch(): string[] {
  return [
    // A failed refresh keeps the last good copy (scans go on with it) and prints `STALE`, which fails the install.
    ...SEMGREP_PACKS.map((pack) => `curl -fsSLo ${semgrepPack(pack)}.tmp https://semgrep.dev/c/p/${pack} && mv ${semgrepPack(pack)}.tmp ${semgrepPack(pack)} || echo "STALE semgrep pack ${pack}"`),
    ...OSV_ECOSYSTEMS.map((eco) => `mkdir -p '${OSV_DB}/osv-scalibr/${eco}' && curl -fsSLo '${osvDatabase(eco)}.tmp' 'https://osv-vulnerabilities.storage.googleapis.com/${eco}/all.zip' && mv '${osvDatabase(eco)}.tmp' '${osvDatabase(eco)}' || echo "STALE osv-scanner database ${eco}"`),
  ];
}

/** Installs every engine; one that fails is reported on stderr and caught by the offline check after it. */
export function engineInstallScript(): string {
  return [ENGINE_INSTALL_PRELUDE, ...ENGINE_TOOLS.map((tool) => `{\n${tool.install}\n} || echo "engine ${tool.bin} failed to install" >&2`), ...prefetch()].join("\n");
}

/**
 * Prints `<bin>` for each engine whose version command succeeds, offline in the sandbox; run with
 * `ENGINE_ENVIRONMENT`.
 */
export const ENGINE_CHECK_SCRIPT = [
  // The pinned version must be the one that runs: a failed download can leave an older binary that still answers.
  ...ENGINE_TOOLS.map((tool) => [`out=$(${tool.bin} ${tool.versionArgs.join(" ")} 2>&1)`, `printf '%s\\n' "$out" | grep -qE '(^|[^0-9.])${tool.version.replaceAll(".", "\\.")}([^0-9.-]|$)'`, ...(tool.data ?? []).map((file) => `test -s '${file}'`), `echo ${tool.bin}`].join(" && ")),
  // Each line reports for itself; the last one failing must not discard the others.
  "true",
].join("\n");

/** Every engine's environment in the sandbox: the volume's binaries first, a fresh home, no network features. */
export const ENGINE_ENVIRONMENT: Readonly<Record<string, string>> = {
  PATH: `${ENGINE_BIN}:${GO_BIN}:/usr/local/bin:/usr/bin:/bin`,
  HOME: "/tmp/home",
  XDG_CACHE_HOME: "/tmp/home/.cache",
  // The checkout belongs to another uid than the sandbox's: without this, git refuses it and gitleaks reports it clean.
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "safe.directory",
  GIT_CONFIG_VALUE_0: "*",
  SEMGREP_ENABLE_VERSION_CHECK: "0",
  SEMGREP_SEND_METRICS: "off",
  OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY: OSV_DB,
  GOROOT: `${LSP_ROOT}/toolchains/go`,
  GOPATH: "/tmp/gopath",
  GOCACHE: "/tmp/home/.cache/go-build",
  GOTOOLCHAIN: "local",
  GOWORK: "off",
  CGO_ENABLED: "0",
  // Only the module proxy, never `direct`: a reviewed go.mod must not make go fetch from a host it names.
  GOPROXY: "https://proxy.golang.org",
  GONOSUMDB: "",
  GOPRIVATE: "",
};

/** What govulncheck's container may reach, through the egress proxy: the module proxy, its checksum database and the Go vulnerability database. */
export const GO_EGRESS = ["proxy.golang.org", "sum.golang.org", "vuln.go.dev"];
