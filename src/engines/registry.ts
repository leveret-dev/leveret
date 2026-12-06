import { existsSync, lstatSync, realpathSync } from "node:fs";
import { readdir, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { ExecResult } from "../exec.js";
import { pathIsInside } from "../path.js";
import type { Finding, Severity } from "../findings.js";
import { GO_EGRESS, semgrepPack } from "./catalog.js";
import type { EngineRunOptions, EngineSandbox } from "./sandbox.js";

export interface ScanContext {
  repo: string;
  files: string[];
  /** git range base (e.g. "origin/devel"); only range-aware engines use it */
  base?: string;
  /** this engine's profile-declared rule packs (semgrep configs, ast-grep sgconfig) */
  rules?: string[];
  /** this engine's full profile block, for engine-specific keys (jscpd corpus,
   * semgrep registry opt-out) */
  engineProfile?: { corpus?: string[]; minTokens?: number; registry?: boolean };
  /** Where the built-in engines run (`engineSandbox`); custom engines run on the host. */
  sandbox?: EngineSandbox;
}

function run(ctx: ScanContext, cmd: string, args: string[], cwd = ctx.repo, options?: EngineRunOptions): Promise<ExecResult> {
  if (!ctx.sandbox) throw new Error(`${cmd} runs only in the engine sandbox`);
  return ctx.sandbox.run(cmd, args, cwd, options);
}

export interface Engine {
  id: string;
  bin: string;
  /** files this engine wants; empty = not applicable (range engines may ignore files) */
  select(ctx: ScanContext): string[];
  scan(ctx: ScanContext, selected: string[]): Promise<Finding[]>;
}

const ext = (f: string) => f.slice(f.lastIndexOf(".") + 1).toLowerCase();
const byExt = (files: string[], exts: string[]) => files.filter((f) => exts.includes(ext(f)));

function sev(raw: string, map: Record<string, Severity>): Severity {
  return map[raw.toLowerCase()] ?? "warning";
}

const semgrep: Engine = {
  id: "semgrep",
  bin: "semgrep",
  // registry: false (profile) keeps scans fully offline; without local rule packs
  // there is then nothing to run with, so the engine deselects itself.
  select: (ctx) =>
    ctx.engineProfile?.registry === false && !ctx.rules?.length
      ? []
      : byExt(ctx.files, ["php", "inc", "py", "sh", "js", "ts"]),
  async scan(ctx, selected) {
    const configs = new Set<string>();
    if (ctx.engineProfile?.registry !== false) {
      // The registry packs were fetched onto the tools volume at install time: the scan itself is offline.
      configs.add(semgrepPack("security-audit"));
      for (const f of selected) {
        const e = ext(f);
        if (e === "php" || e === "inc") configs.add(semgrepPack("php"));
        if (e === "py") configs.add(semgrepPack("python"));
        if (e === "js" || e === "ts") configs.add(semgrepPack("javascript"));
      }
    }
    // Two runs: local files get their path folded into rule ids, which registry packs never had. The packs keep
    // their registry ids (`--no-rewrite-rule-ids`), so suppressions saved against them still match; custom packs
    // keep the ids they always had.
    const results = [];
    for (const [paths, rewrite] of [[[...configs], false], [ctx.rules ?? [], true]] as const) {
      if (!paths.length) continue;
      const args = ["scan", "--json", "--metrics=off", "--quiet", ...(rewrite ? [] : ["--no-rewrite-rule-ids"])];
      for (const c of paths) args.push("--config", c);
      const r = await run(ctx, "semgrep", [...args, ...selected]);
      // 0 or 1 is a finished scan; anything else (7: a config it cannot load) has no results to trust.
      if (r.code !== 0 && r.code !== 1) throw new Error(`semgrep rc=${r.code}: ${r.stderr.slice(0, 300)}`);
      const doc = JSON.parse(r.stdout) as {
        results: {
          check_id: string;
          path: string;
          start: { line: number };
          end: { line: number };
          extra: { severity: string; message: string; lines?: string };
        }[];
      };
      results.push(...doc.results);
    }
    return results.map((x) => ({
      engine: "semgrep",
      rule: x.check_id,
      severity: sev(x.extra.severity, { error: "error", warning: "warning", info: "info" }),
      file: x.path,
      line: x.start.line,
      endLine: x.end.line,
      message: x.extra.message,
      snippet: x.extra.lines,
    }));
  },
};

const shellcheck: Engine = {
  id: "shellcheck",
  bin: "shellcheck",
  select: (ctx) => byExt(ctx.files, ["sh"]),
  async scan(ctx, selected) {
    const r = await run(ctx, "shellcheck", ["-f", "json", ...selected]);
    const doc = JSON.parse(r.stdout) as {
      file: string;
      line: number;
      endLine?: number;
      level: string;
      code: number;
      message: string;
    }[];
    return doc.map((x) => ({
      engine: "shellcheck",
      rule: `SC${x.code}`,
      severity: sev(x.level, { error: "error", warning: "warning", info: "info", style: "info" }),
      file: x.file,
      line: x.line,
      endLine: x.endLine,
      message: x.message,
    }));
  },
};

const ruff: Engine = {
  id: "ruff",
  bin: "ruff",
  select: (ctx) => byExt(ctx.files, ["py"]),
  async scan(ctx, selected) {
    const r = await run(ctx, "ruff", ["check", "--no-cache", "--output-format", "json", ...selected]);
    const doc = JSON.parse(r.stdout) as {
      code: string | null;
      message: string;
      filename: string;
      location: { row: number };
      end_location?: { row: number };
    }[];
    return doc.map((x) => ({
      engine: "ruff",
      rule: x.code ?? "ruff",
      severity: "warning" as Severity,
      file: x.filename,
      line: x.location.row,
      endLine: x.end_location?.row,
      message: x.message,
    }));
  },
};

const actionlint: Engine = {
  id: "actionlint",
  bin: "actionlint",
  select: (ctx) =>
    ctx.files.filter((f) => f.startsWith(".github/workflows/") && ["yml", "yaml"].includes(ext(f))),
  async scan(ctx, selected) {
    const r = await run(ctx, "actionlint", ["-format", "{{json .}}", ...selected]);
    const doc = JSON.parse(r.stdout) as {
      message: string;
      filepath: string;
      line: number;
      kind: string;
    }[];
    return doc.map((x) => ({
      engine: "actionlint",
      rule: x.kind,
      severity: "error" as Severity,
      file: x.filepath,
      line: x.line,
      message: x.message,
    }));
  },
};

const gitleaks: Engine = {
  id: "gitleaks",
  bin: "gitleaks",
  // Range engine: scans commits base..HEAD, so any non-empty change set applies.
  select: (ctx) => (ctx.base && ctx.files.length > 0 ? ctx.files : []),
  async scan(ctx) {
    const r = await run(ctx, "gitleaks", [
      "git",
      `--log-opts=${ctx.base}..HEAD`,
      "--no-banner",
      "--redact",
      "--exit-code",
      "0",
      "--report-format",
      "json",
      // Logs go to stderr, so stdout carries the report alone.
      "--report-path",
      "/dev/stdout",
      ".",
    ]);
    // With --exit-code 0 a git failure still exits 0 with an empty report: git's own error is the only sign.
    if (r.code !== 0 || /\bfatal: /.test(r.stderr)) throw new Error(`gitleaks rc=${r.code}: ${r.stderr.slice(0, 500)}`);
    const doc = JSON.parse(r.stdout) as {
      RuleID: string;
      File: string;
      StartLine: number;
      EndLine: number;
      Description: string;
    }[];
    return doc.map((x) => ({
      engine: "gitleaks",
      rule: x.RuleID,
      severity: "error" as Severity,
      file: x.File,
      line: x.StartLine,
      endLine: x.EndLine,
      message: x.Description,
    }));
  },
};

const zizmor: Engine = {
  id: "zizmor",
  bin: "zizmor",
  select: (ctx) =>
    ctx.files.filter((f) => f.startsWith(".github/workflows/") && ["yml", "yaml"].includes(ext(f))),
  async scan(ctx, selected) {
    const r = await run(ctx, "zizmor", ["--offline", "--format", "json", ...selected]);
    const doc = JSON.parse(r.stdout) as {
      ident: string;
      desc: string;
      determinations: { severity: string };
      locations: {
        symbolic: {
          key: { Local?: { verbatim_path: string } };
          annotation?: string;
          kind: string;
        };
        concrete?: { location: { start_point: { row: number } } };
      }[];
    }[];
    return doc.map((x) => {
      const loc = x.locations.find((l) => l.symbolic.kind === "Primary") ?? x.locations[0];
      return {
        engine: "zizmor",
        rule: x.ident,
        severity: sev(x.determinations.severity, {
          high: "error",
          medium: "warning",
          low: "info",
          informational: "info",
          unknown: "warning",
        }),
        file: loc?.symbolic.key.Local?.verbatim_path ?? selected[0]!,
        line: (loc?.concrete?.location.start_point.row ?? 0) + 1, // rows are 0-based
        message: `${x.desc}${loc?.symbolic.annotation ? `: ${loc.symbolic.annotation}` : ""}`,
      };
    });
  },
};

const OSV_MANIFESTS = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "uv.lock",
  "poetry.lock",
  "requirements.txt",
  "composer.lock",
  "go.mod",
  "Cargo.lock",
  "Gemfile.lock",
]);

const osvScanner: Engine = {
  id: "osv-scanner",
  bin: "osv-scanner",
  select: (ctx) => ctx.files.filter((f) => OSV_MANIFESTS.has(f.split("/").pop() ?? "")),
  async scan(ctx, selected) {
    // The vulnerability databases were fetched onto the tools volume at install time.
    const args = ["scan", "--offline", "--format", "json"];
    for (const f of selected) args.push("-L", f);
    const r = await run(ctx, "osv-scanner", args);
    // 1 means vulnerabilities found; 127 and up (a database it cannot load) print an empty result.
    if (r.code !== 0 && r.code !== 1) throw new Error(`osv-scanner rc=${r.code}: ${r.stderr.slice(0, 300)}`);
    const doc = JSON.parse(r.stdout) as {
      results?: {
        source: { path: string };
        packages: {
          package: { name: string; version: string };
          vulnerabilities: { id: string; summary?: string }[];
          groups?: { ids: string[] }[];
        }[];
      }[];
    };
    const findings = [];
    for (const res of doc.results ?? []) {
      // osv reports absolute source paths; findings stay repo-relative
      const file = res.source.path.startsWith(`${ctx.repo}/`)
        ? res.source.path.slice(ctx.repo.length + 1)
        : res.source.path;
      for (const p of res.packages) {
        // One advisory often has several records (GO-2021-0113 and its GHSA alias);
        // osv groups them, and each group is one finding, named by its Go ID when it has one.
        const groups = p.groups ?? p.vulnerabilities.map((v) => ({ ids: [v.id] }));
        for (const { ids } of groups) {
          const id = ids.find((i) => i.startsWith("GO-")) ?? ids[0]!;
          const summary = p.vulnerabilities.find((v) => ids.includes(v.id) && v.summary)?.summary ?? id;
          findings.push({
            engine: "osv-scanner",
            rule: id,
            severity: "warning" as Severity,
            file,
            line: 1, // lockfiles have no meaningful line for a dependency
            message: `${p.package.name}@${p.package.version}: ${summary}`,
          });
        }
      }
    }
    return findings;
  },
};

function hasEntry(path: string): boolean {
  try {
    return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
  } catch (err) {
    // ENOTDIR: a parent is a file on this side (base or head), so nothing exists below it.
    if ((err as NodeJS.ErrnoException).code === "ENOTDIR") return false;
    throw err;
  }
}

/** Nearest directory at or above `file` (repo-relative) that holds a go.mod, or null. */
export function goModuleRoot(repo: string, file: string): string | null {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    if (hasEntry(join(repo, dir, "go.mod"))) return dir;
    if (dir === "." || dir === "/") return null;
  }
}

/** Module root of a changed Go file, or null when there is none to scan: no go.mod above it,
 * or a fixture module under testdata/, which the go command never builds. */
function goScanRoot(repo: string, file: string): string | null {
  // A caller-supplied path that leaves the repository has no module here to scan.
  if (isAbsolute(file) || file.split("/").includes("..")) return null;
  const root = goModuleRoot(repo, file);
  return root === null || root.split("/").includes("testdata") ? null : root;
}

/** Throws if any path in the checkout resolves outside it. The checkout is hostile, and go
 * reads more than .go files (go.mod, go.sum, vendor/modules.txt, replace targets, headers), so
 * the rule covers every path rather than guessing which ones go opens: a symlink whose target
 * leaves the repository (/dev/zero, a host file or directory) or a FIFO or device is refused. */
async function assertCheckoutContained(repoReal: string, dir = repoReal): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== ".git") await assertCheckoutContained(repoReal, path);
    } else if (entry.isSymbolicLink()) {
      // A dangling link resolves nowhere, so go cannot read through it either.
      const real = await realpath(path).catch(() => null);
      if (real && !pathIsInside(repoReal, real)) {
        throw new Error(`govulncheck: ${relative(repoReal, path)} links outside the repository`);
      }
    } else if (!entry.isFile()) {
      throw new Error(`govulncheck: ${relative(repoReal, path)} is not a regular file`);
    }
  }
}

interface GovulnFrame {
  module: string;
  version?: string | null;
  package?: string | null;
  function?: string | null;
  receiver?: string | null;
  position?: { filename: string; line: number } | null;
}

interface GovulnFinding {
  osv: string;
  fixed_version?: string;
  trace: GovulnFrame[];
}

const govulncheck: Engine = {
  id: "govulncheck",
  bin: "govulncheck",
  // Reachability changes with any Go source edit, not only go.mod, so every Go file selects.
  select: (ctx) =>
    ctx.files.filter(
      (f) => (f.endsWith(".go") || ["go.mod", "go.sum"].includes(f.split("/").pop() ?? "")) && goScanRoot(ctx.repo, f) !== null,
    ),
  async scan(ctx, selected) {
    const roots = [...new Set(selected.map((f) => goScanRoot(ctx.repo, f)!))];
    // ENGINE_ENVIRONMENT sets GOTOOLCHAIN=local (a reviewed go.mod must not make the scan download and run
    // another Go toolchain), CGO_ENABLED=0 (package loading must not feed the checkout's C to a compiler) and
    // GOWORK=off (a go.work in or above the checkout must not pull in outside modules).
    const repoReal = realpathSync(ctx.repo);
    await assertCheckoutContained(repoReal);
    const findings = [];
    const seen = new Set<string>();
    for (const root of roots) {
      const dir = join(ctx.repo, root);
      const dirReal = realpathSync(dir);
      const mod = await run(ctx, "go", ["mod", "edit", "-json"], dir);
      if (mod.code !== 0) throw new Error(`go mod edit rc=${mod.code} in ${root}: ${mod.stderr.slice(0, 300)}`);
      const modFile = JSON.parse(mod.stdout) as {
        Module?: { Path?: string };
        Replace?: { New: { Path: string; Version?: string } }[] | null;
      };
      const modulePath = modFile.Module?.Path;
      // A replace with a local path makes go load that directory as source; it must stay inside.
      const localDirs = (modFile.Replace ?? []).filter((r) => !r.New.Version).map((r) => resolve(dirReal, r.New.Path));
      for (const local of localDirs) {
        const real = existsSync(local) ? realpathSync(local) : local;
        if (!pathIsInside(repoReal, real)) throw new Error(`govulncheck: ${root}/go.mod replaces a module with a path outside the repository`);
      }
      // Loading packages downloads the module's dependencies: only the Go proxy and databases are reachable.
      const r = await run(ctx, "govulncheck", ["-format", "json", "./..."], dir, { egress: GO_EGRESS });
      if (r.code !== 0) throw new Error(`govulncheck rc=${r.code} in ${root}: ${r.stderr.slice(0, 300)}`);
      const summaries = new Map<string, string | undefined>();
      const hits: GovulnFinding[] = [];
      // The output is a stream of pretty-printed JSON objects, not one document.
      for (const chunk of r.stdout.split(/\n(?=\{)/).filter((c) => c.trim())) {
        const msg = JSON.parse(chunk) as { osv?: { id: string; summary?: string }; finding?: GovulnFinding };
        if (msg.osv) summaries.set(msg.osv.id, msg.osv.summary);
        if (msg.finding) hits.push(msg.finding);
      }
      for (const hit of hits) {
        const [vuln, ...callers] = hit.trace;
        // Standard-library hits describe the Go toolchain installed beside Leveret, not the
        // reviewed project. Module- and package-level hits have no caller, so only reachable
        // (symbol-level) hits get past the call-site lookup below.
        if (!vuln || vuln.module === "stdlib") continue;
        // The nearest frame in the scanned module is the call site the reviewer can act on.
        const pos = callers.find((c) => c.module === modulePath && c.position)?.position;
        if (!pos) continue;
        const file = root === "." ? pos.filename : `${root}/${pos.filename}`;
        const key = `${hit.osv}\0${file}\0${pos.line}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const where = `${vuln.module}${vuln.version ? `@${vuln.version}` : ""}`;
        const symbol = `${vuln.package}.${vuln.receiver ? `${vuln.receiver}.` : ""}${vuln.function}`;
        const fixed = hit.fixed_version ? ` (fixed in ${hit.fixed_version})` : "";
        findings.push({
          engine: "govulncheck",
          rule: hit.osv,
          severity: "warning" as Severity,
          file,
          line: pos.line,
          message: `${where} ${symbol}: ${summaries.get(hit.osv) ?? hit.osv}${fixed}`,
        });
      }
    }
    return findings;
  },
};

const astGrep: Engine = {
  id: "ast-grep",
  bin: "ast-grep",
  // Runs only when the profile declares a rule pack; without one there is nothing to match.
  select: (ctx) => (ctx.rules?.length ? ctx.files : []),
  async scan(ctx, selected) {
    const findings = [];
    for (const config of ctx.rules ?? []) {
      const r = await run(ctx, "ast-grep", ["scan", "--config", config, "--json", ...selected]);
      const doc = JSON.parse(r.stdout) as {
        ruleId: string;
        severity: string;
        message: string;
        file: string;
        lines: string;
        range: { start: { line: number }; end: { line: number } };
      }[];
      for (const x of doc) {
        findings.push({
          engine: "ast-grep",
          rule: x.ruleId,
          severity: sev(x.severity, { error: "error", warning: "warning", info: "info", hint: "info" }),
          file: x.file,
          line: x.range.start.line + 1, // lines are 0-based
          endLine: x.range.end.line + 1,
          message: x.message,
          snippet: x.lines,
        });
      }
    }
    return findings;
  },
};

const typos: Engine = {
  id: "typos",
  bin: "typos",
  select: (ctx) => ctx.files, // typos skips binaries on its own
  async scan(ctx, selected) {
    const r = await run(ctx, "typos", ["--format", "json", ...selected]);
    // typos exits 0 (clean) or 2 (typos found); anything else is a crash — e.g. a
    // malformed _typos.toml in the scanned repo exits 78 with EMPTY stdout, which
    // the line parser would otherwise fail-open into a lying "clean".
    if (r.code !== 0 && r.code !== 2) {
      throw new Error(`typos rc=${r.code}${r.signal ? ` signal=${r.signal}` : ""}: ${r.stderr.slice(0, 300)}`);
    }
    const findings = [];
    for (const line of r.stdout.split("\n")) {
      if (!line.trim()) continue;
      const x = JSON.parse(line) as {
        type: string;
        path: string;
        line_num: number;
        typo: string;
        corrections: string[];
      };
      if (x.type !== "typo") continue;
      findings.push({
        engine: "typos",
        rule: "typo",
        severity: "info" as Severity,
        file: x.path,
        line: x.line_num,
        message: `"${x.typo}" -> "${x.corrections.join('", "')}"`,
      });
    }
    return findings;
  },
};

const jscpd: Engine = {
  id: "jscpd",
  bin: "jscpd",
  // Duplication needs a corpus wider than the diff; the profile supplies it and
  // thereby opts the repo in (whole-corpus runs cost real time).
  select: (ctx) => (ctx.engineProfile?.corpus?.length ? ctx.files : []),
  async scan(ctx, selected) {
    const args = [
      "--reporters",
      "json",
      "--output",
      "/tmp/jscpd",
      "--silent",
      "--min-tokens",
      String(ctx.engineProfile?.minTokens ?? 50),
    ];
    for (const g of ctx.engineProfile?.corpus ?? []) args.push("--pattern", g);
    // The report is a file in the sandbox's /tmp, printed once jscpd succeeds.
    const r = await run(ctx, "sh", ["-c", 'jscpd "$@" >&2 && cat /tmp/jscpd/jscpd-report.json', "sh", ...args, "."]);
    if (r.code !== 0) throw new Error(`jscpd rc=${r.code}: ${r.stderr.slice(0, 300)}`);
    const doc = JSON.parse(r.stdout) as {
      duplicates: {
        firstFile: { name: string; startLoc: { line: number }; endLoc: { line: number } };
        secondFile: { name: string; startLoc: { line: number }; endLoc: { line: number } };
      }[];
    };
    const changed = new Set(selected);
    const findings = [];
    for (const d of doc.duplicates) {
      for (const [mine, other] of [
        [d.firstFile, d.secondFile],
        [d.secondFile, d.firstFile],
      ] as const) {
        if (!changed.has(mine.name)) continue;
        findings.push({
          engine: "jscpd",
          rule: "duplication",
          severity: "info" as Severity,
          file: mine.name,
          line: mine.startLoc.line,
          endLine: mine.endLoc.line,
          message: `duplicates ${other.name}:${other.startLoc.line}-${other.endLoc.line}`,
        });
      }
    }
    return findings;
  },
};

export const ENGINES: Engine[] = [gitleaks, semgrep, shellcheck, ruff, actionlint, zizmor, osvScanner, govulncheck, astGrep, typos, jscpd];
