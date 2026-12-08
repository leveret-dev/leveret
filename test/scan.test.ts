import { engineTmp } from "./engine-tmp.js";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { astSearch } from "../src/astsearch.js";
import { memoryList, remember } from "../src/memory.js";
import { scan } from "../src/scan.js";
import { engineIt } from "./engines-ready.js";

// Real-tool integration test: plants one known defect per engine in a scratch git
// repo and asserts the normalized finding surfaces. Fails on regression in engine
// invocation, JSON parsing, or selection logic.

let repo: string;

const git = (args: string[]) =>
  execFileSync("git", args, {
    cwd: repo,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@t",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@t",
    },
  });

beforeAll(() => {
  repo = engineTmp(join(tmpdir(), "leveret-test-"));
  execFileSync("git", ["init", "-b", "main"], { cwd: repo });
  writeFileSync(join(repo, "base.txt"), "clean\n");
  git(["add", "."]);
  git(["-c", "commit.gpgsign=false", "commit", "-m", "base"]);
  git(["branch", "base"]);

  // shellcheck: SC2086 unquoted variable
  writeFileSync(join(repo, "bad.sh"), "#!/bin/sh\nf=$1\ncat $f\n");
  // ruff: F821 undefined name
  writeFileSync(join(repo, "bad.py"), "print(undefined_name)\n");
  // gitleaks: fabricated token matching the github-pat pattern (not a real credential;
  // AWS's documented AKIA...EXAMPLE key is on gitleaks' default allowlist, so it
  // cannot serve as the plant). Assembled at runtime so the contiguous pattern never
  // exists in THIS repo's tree — GitHub push protection and gitleaks-on-leveret would
  // both flag a literal.
  writeFileSync(join(repo, "leak.txt"), ["ghp", "_wWPw5k4aXcaT4fNP0UcnZwJUVFk6LO0pINUx\n"].join(""));
  // actionlint: unknown runner label
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(
    join(repo, ".github/workflows/ci.yml"),
    "on: push\njobs:\n  a:\n    runs-on: no-such-runner\n    steps:\n      - run: echo hi\n",
  );
  git(["add", "."]);
  git(["-c", "commit.gpgsign=false", "commit", "-m", "planted defects"]);
});

describe("scan", () => {
  engineIt("surfaces one normalized finding per planted defect, diff-scoped from base", async () => {
    const result = await scan({ repo, base: "base" });
    const rules = (engine: string) =>
      result.findings.filter((f) => f.engine === engine).map((f) => f.rule);

    expect(rules("shellcheck")).toContain("SC2086");
    expect(rules("ruff")).toContain("F821");
    expect(rules("gitleaks").length).toBeGreaterThan(0);
    expect(rules("actionlint").length).toBeGreaterThan(0);

    const finding = result.findings.find((f) => f.rule === "SC2086");
    expect(finding).toMatchObject({ engine: "shellcheck", file: "bad.sh", line: 3 });
  });

  engineIt("reports not-applicable engines and never fabricates findings for them", async () => {
    const result = await scan({ repo, files: ["base.txt"] });
    // typos applies to any text file and comes back clean; everything else has
    // nothing to select on a plain text file.
    for (const r of result.engines) {
      expect(r.status).toBe(r.engine === "typos" ? "clean" : "not-applicable");
      expect(r.selectedFiles).toEqual(r.engine === "typos" ? ["base.txt"] : []);
      expect(r.durationMs).toEqual(expect.any(Number));
    }
    expect(result.findings).toEqual([]);
  });

  it("engine restriction runs only the named engine", async () => {
    const result = await scan({ repo, base: "base", engines: ["shellcheck"] });
    expect(result.engines.map((r) => r.engine)).toEqual(["shellcheck"]);
    expect(result.findings.every((f) => f.engine === "shellcheck")).toBe(true);
  });

  it("reports a profile's custom engine as not run when custom engines are disabled, never dropping it silently", async () => {
    const dir = mkdtempSync(join(tmpdir(), "leveret-custom-off-"));
    const profilePath = join(dir, "profile.yml");
    writeFileSync(profilePath, 'custom:\n  - id: local-check\n    command: ["sh", "./check.sh"]\n    files: ["**"]\n');
    const result = await scan({ repo, base: "base", engines: ["local-check"], profilePath, allowCustomEngines: false });
    expect(result.engines).toEqual([expect.objectContaining({ engine: "local-check", status: "not-applicable", detail: "custom engines are disabled in this invocation" })]);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe("profile", () => {
  const profile = `
engines:
  shellcheck:
    paths: ["scripts/**"]
suppress:
  - rule: ruff/F821
    reason: fixture plants an undefined name on purpose
`;

  engineIt("scopes engines by path and suppresses rules with a reported reason", async () => {
    writeFileSync(join(repo, ".leveret.yml"), profile);
    const result = await scan({ repo, base: "base" });
    // bad.sh sits at the repo root, outside shellcheck's scoped paths
    expect(result.findings.filter((f) => f.engine === "shellcheck")).toEqual([]);
    // ruff still ran, but F821 is suppressed and the suppression is reported
    expect(result.findings.filter((f) => f.rule === "F821")).toEqual([]);
    const sup = result.suppressed.find((s) => s.rule === "ruff/F821");
    expect(sup).toMatchObject({
      count: 1,
      reason: "fixture plants an undefined name on purpose",
    });
    // untouched engines keep their findings
    expect(result.findings.some((f) => f.engine === "gitleaks")).toBe(true);
  });

  engineIt("explicit profilePath overrides the in-repo default", async () => {
    const alt = join(tmpdir(), `leveret-profile-${process.pid}.yml`);
    writeFileSync(alt, "suppress:\n  - rule: shellcheck/SC2086\n    reason: alt profile\n");
    const result = await scan({ repo, base: "base", profilePath: alt });
    expect(result.findings.some((f) => f.rule === "SC2086")).toBe(false);
    expect(result.suppressed.find((s) => s.rule === "shellcheck/SC2086")?.reason).toBe(
      "alt profile",
    );
  });

  it("a suppress entry without a reason is a config error, not a silent drop", async () => {
    writeFileSync(join(repo, ".leveret.yml"), "suppress:\n  - rule: ruff/F821\n");
    await expect(scan({ repo, base: "base" })).rejects.toThrow(/reason/);
  });
});

describe("memory", () => {
  // Runs after the profile suite: the last profile test left an INVALID .leveret.yml
  // in the fixture repo, so rewrite a benign one first.
  engineIt("a remembered class grade auto-applies on the next scan, tallied with its reason", async () => {
    writeFileSync(join(repo, ".leveret.yml"), "# empty profile\n");
    const before = await scan({ repo, base: "base", engines: ["shellcheck"] });
    expect(before.findings.some((f) => f.rule === "SC2086")).toBe(true);

    await remember({
      repo,
      fp: "shellcheck/SC2086/bad.sh",
      grade: "priced-noise",
      reason: "fixture: unquoted on purpose",
    });
    const after = await scan({ repo, base: "base", engines: ["shellcheck"] });
    expect(after.findings.some((f) => f.rule === "SC2086")).toBe(false);
    expect(
      after.suppressed.find((s) => s.rule === "shellcheck/SC2086/bad.sh"),
    ).toMatchObject({ reason: "fixture: unquoted on purpose" });
  });

  engineIt("an anchored memory dies when its line changes; grade no longer auto-applies", async () => {
    const memPath = join(repo, ".leveret", "memory.jsonl");
    rmSync(memPath, { force: true });
    const anchored = await scan({ repo, base: "base", engines: ["shellcheck"] });
    const target = anchored.findings.find((f) => f.rule === "SC2086");
    expect(target).toBeDefined();
    await remember({
      repo,
      fp: "shellcheck/SC2086/bad.sh",
      grade: "false-positive",
      reason: "anchored pricing",
      anchorFile: "bad.sh",
      anchorLine: target!.line,
    });
    // memory applies while the anchor line is untouched
    const held = await scan({ repo, base: "base", engines: ["shellcheck"] });
    expect(held.findings.some((f) => f.rule === "SC2086")).toBe(false);
    // rewrite the anchored line: same rule fires elsewhere in the file
    writeFileSync(join(repo, "bad.sh"), "#!/bin/sh\ng=$2\ncat $g\n");
    const stale = await scan({ repo, files: ["bad.sh"], engines: ["shellcheck"] });
    expect(stale.findings.some((f) => f.rule === "SC2086")).toBe(true);
  });

  it("remember rejects a grade of actionable — only drops are stored", async () => {
    await expect(
      remember({ repo, fp: "ruff/F821/bad.py", grade: "actionable" as never, reason: "x" }),
    ).rejects.toThrow(/grade/);
  });

  engineIt("memoryList surfaces entries with lastApplied for hygiene", async () => {
    const entries = await memoryList({ repo });
    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0]).toHaveProperty("fp");
    expect(entries[0]).toHaveProperty("reason");
  });

  engineIt("verdict file stays append-only: lastApplied lives in the sidecar, not memory.jsonl", async () => {
    rmSync(join(repo, ".leveret"), { recursive: true, force: true });
    await remember({ repo, fp: "shellcheck/SC2086/**", grade: "priced-noise", reason: "fixture" });
    const before = readFileSync(join(repo, ".leveret", "memory.jsonl"), "utf8");
    const applied = await scan({ repo, files: ["bad.sh"], engines: ["shellcheck"] });
    expect(applied.suppressed.some((s) => s.rule === "shellcheck/SC2086/**")).toBe(true);
    // applying a memory must not rewrite the versioned verdict file
    expect(readFileSync(join(repo, ".leveret", "memory.jsonl"), "utf8")).toBe(before);
    expect(before).not.toContain("lastApplied");
    // ...but the hygiene stamp still surfaces through memoryList, from the sidecar
    const entry = (await memoryList({ repo })).find((e) => e.fp === "shellcheck/SC2086/**");
    expect(entry?.lastApplied).toBeDefined();
    expect(existsSync(join(repo, ".leveret", "applied.json"))).toBe(true);
  });

  it("the store ships its own .gitignore so the sidecar never gets committed", async () => {
    rmSync(join(repo, ".leveret"), { recursive: true, force: true });
    await remember({ repo, fp: "ruff/F821/**", grade: "priced-noise", reason: "fixture" });
    const ignore = readFileSync(join(repo, ".leveret", ".gitignore"), "utf8");
    expect(ignore).toContain("applied.json");
    expect(ignore).not.toContain("memory.jsonl");
  });
});

describe("P4 engines", () => {
  engineIt("zizmor flags the unpinned-credentials checkout in the workflow", async () => {
    writeFileSync(join(repo, ".leveret.yml"), "# empty profile\n");
    rmSync(join(repo, ".leveret"), { recursive: true, force: true });
    writeFileSync(
      join(repo, ".github/workflows/ci.yml"),
      "on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: echo hi\n",
    );
    const result = await scan({ repo, files: [".github/workflows/ci.yml"], engines: ["zizmor"] });
    const finding = result.findings.find((f) => f.rule === "artipacked");
    expect(finding).toMatchObject({ engine: "zizmor", file: ".github/workflows/ci.yml", line: 6 });
  });

  engineIt("osv-scanner reports known CVEs from a lockfile", async () => {
    writeFileSync(
      join(repo, "package-lock.json"),
      JSON.stringify({
        name: "x",
        version: "1.0.0",
        lockfileVersion: 3,
        requires: true,
        packages: {
          "": { name: "x", version: "1.0.0", dependencies: { lodash: "4.17.15" } },
          "node_modules/lodash": { version: "4.17.15" },
        },
      }),
    );
    const result = await scan({ repo, files: ["package-lock.json"], engines: ["osv-scanner"] });
    expect(result.findings.some((f) => f.engine === "osv-scanner" && /GHSA-|CVE-/.test(f.rule))).toBe(
      true,
    );
    expect(result.findings[0]!.message).toMatch(/lodash@4\.17\.15/);
  });

  describe("govulncheck", () => {
    const GO_SUM =
      "golang.org/x/text v0.3.5 h1:i6eZZ+zk0SOf0xgBpEpPD18qWcJda6q1sxt3S0kzyUQ=\n" +
      "golang.org/x/text v0.3.5/go.mod h1:5Zoc/QRtKVWzQhOtBMvqHzDpF6irO9z98xDceosuGiQ=\n" +
      "golang.org/x/tools v0.0.0-20180917221912-90fa682c2a6e/go.mod h1:n7NCudcB/nEzxVGmLbDWY5pfWTLqBcC2KZ6jyYvM4mQ=\n";

    beforeAll(() => {
      mkdirSync(join(repo, "gosvc/cmd"), { recursive: true });
      mkdirSync(join(repo, "gosvc/lib"), { recursive: true });
      // A quoted module path is valid go.mod syntax and must still match the trace frames.
      writeFileSync(join(repo, "gosvc/go.mod"), 'module "example.com/gosvc"\n\ngo 1.21\n\nrequire golang.org/x/text v0.3.5\n');
      writeFileSync(join(repo, "gosvc/go.sum"), GO_SUM);
      writeFileSync(
        join(repo, "gosvc/lib/lib.go"),
        // Parse and MustParse on one line: two hits of one advisory at one call site.
        'package lib\n\nimport "golang.org/x/text/language"\n\nfunc Tag(s string) string {\n\tt, _ := language.Parse(s); return language.MustParse(s).String() + t.String()\n}\n',
      );
      writeFileSync(
        join(repo, "gosvc/cmd/main.go"),
        'package main\n\nimport (\n\t"fmt"\n\t"net/http"\n\n\t"example.com/gosvc/lib"\n)\n\nfunc main() {\n\tfmt.Println(lib.Tag("en"), http.CanonicalHeaderKey("x"))\n}\n',
      );
      // A fixture module under testdata/ that does not build; the go command skips such dirs.
      mkdirSync(join(repo, "gosvc/testdata/broken"), { recursive: true });
      writeFileSync(join(repo, "gosvc/testdata/broken/go.mod"), "module example.com/broken\n\ngo 1.21\n");
      writeFileSync(join(repo, "gosvc/testdata/broken/x.go"), 'package x\n\nimport _ "nope.invalid/x"\n');
    });

    engineIt("reports a reachable vulnerability at the nearest call site in the module", async () => {
      const result = await scan({
        repo,
        files: ["gosvc/cmd/main.go", "gosvc/testdata/broken/x.go"],
        engines: ["govulncheck"],
      });
      expect(result.engines[0]).toMatchObject({ engine: "govulncheck", status: "findings" });
      const hits = result.findings.filter((f) => f.rule === "GO-2021-0113");
      expect(hits).toHaveLength(1);
      expect(hits[0]).toMatchObject({
        engine: "govulncheck",
        file: "gosvc/lib/lib.go",
        line: 6,
        message: expect.stringMatching(/^golang\.org\/x\/text@v0\.3\.5 golang\.org\/x\/text\/language\.(Must)?Parse: .*\(fixed in v0\.3\.7\)$/),
      });
      // The net/http call reaches stdlib vulnerabilities while the host Go is older than
      // their fix; those describe Leveret's toolchain, not the reviewed module.
      expect(result.findings.filter((f) => f.message.startsWith("stdlib@"))).toEqual([]);
    });

    engineIt("supersedes osv-scanner's go.mod finding for an advisory the code reaches", async () => {
      const result = await scan({
        repo,
        files: ["gosvc/go.mod", "gosvc/cmd/main.go"],
        engines: ["govulncheck", "osv-scanner"],
      });
      const osv = result.findings.filter((f) => f.engine === "osv-scanner").map((f) => f.rule);
      // One finding per advisory: the GHSA alias of a GO- record is not reported again.
      expect(new Set(osv).size).toBe(osv.length);
      expect(osv.some((r) => r.startsWith("GHSA-"))).toBe(false);
      // Reached advisories keep only the call site; unreached ones stay on go.mod.
      expect(osv).not.toContain("GO-2021-0113");
      expect(osv).toContain("GO-2022-1059");
      expect(result.findings.some((f) => f.engine === "govulncheck" && f.rule === "GO-2021-0113")).toBe(true);
    });

    // Each hostile layout gets its own directory: the engine checks the whole checkout.
    const tree = (files: Record<string, string>, links: Record<string, string> = {}) => {
      const r = engineTmp(join(tmpdir(), "leveret-gotree-"));
      for (const [f, body] of Object.entries(files)) {
        mkdirSync(join(r, dirname(f)), { recursive: true });
        writeFileSync(join(r, f), body);
      }
      for (const [f, target] of Object.entries(links)) {
        mkdirSync(join(r, dirname(f)), { recursive: true });
        symlinkSync(target, join(r, f));
      }
      return r;
    };
    const MAIN = "package main\n\nfunc main() {}\n";
    const gomod = (name: string, extra = "") => `module example.com/${name}\n\ngo 1.21\n${extra}`;
    const govuln = async (r: string, files: string[]) => (await scan({ repo: r, files, engines: ["govulncheck"] })).engines[0];
    const git = (r: string, args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd: r });

    engineIt("never fetches the toolchain a reviewed go.mod asks for", async () => {
      const r = tree({ "go.mod": "module example.com/gonew\n\ngo 1.99\n", "x.go": "package x\n" });
      expect(await govuln(r, ["x.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("GOTOOLCHAIN=local") });
    });

    engineIt("refuses a go.mod that is a symlink", async () => {
      const outside = tree({ "go.mod": gomod("outside") });
      const r = tree({ "x.go": "package x\n" }, { "go.mod": join(outside, "go.mod") });
      expect(await govuln(r, ["x.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("go.mod links outside the repository") });
    });

    engineIt("refuses a symlinked Go source anywhere in the checkout", async () => {
      const outside = tree({ "x.go": "package lib\n" });
      const r = tree({ "go.mod": gomod("m"), "main.go": MAIN }, { "testdata/p/x.go": join(outside, "x.go") });
      expect(await govuln(r, ["main.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("testdata/p/x.go links outside the repository") });
    });

    engineIt("refuses a symlinked directory leading outside the repository", async () => {
      const outside = tree({ "x.go": "package priv\n" });
      const r = tree({ "go.mod": gomod("m"), "main.go": 'package main\n\nimport _ "example.com/m/_priv"\n\nfunc main() {}\n' }, { _priv: outside });
      expect(await govuln(r, ["main.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("_priv links outside the repository") });
    });

    engineIt("refuses a symlink behind a fake nested go.mod", async () => {
      const outside = tree({ "x.go": "package p\n" });
      const r = tree({ "go.mod": gomod("m"), "main.go": MAIN, "p/go.mod/keep": "" }, { "p/x.go": join(outside, "x.go") });
      expect(await govuln(r, ["main.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("p/x.go links outside the repository") });
    });

    engineIt("refuses a link outside the repository from a dot directory or a non-Go file", async () => {
      const outside = tree({ "go.mod": gomod("outside"), "modules.txt": "" });
      const dotted = tree({ ".ci/m/x.go": "package x\n" }, { ".ci/m/go.mod": join(outside, "go.mod") });
      expect(await govuln(dotted, [".ci/m/x.go"])).toMatchObject({ status: "error", detail: expect.stringContaining(".ci/m/go.mod links outside") });
      const vendored = tree({ "go.mod": gomod("m"), "main.go": MAIN }, { "vendor/modules.txt": join(outside, "modules.txt") });
      expect(await govuln(vendored, ["main.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("vendor/modules.txt links outside") });
    });

    engineIt("accepts links that stay inside the repository", async () => {
      const r = tree(
        { "go.mod": gomod("m"), "main.go": MAIN, "AGENTS.md": "x\n", "web/pkg/index.js": "" },
        { "CLAUDE.md": "AGENTS.md", "web/node_modules/pkg": "../pkg", "web/node_modules/.bin/tsc": "../pkg/index.js", dangling: "nowhere" },
      );
      expect(await govuln(r, ["main.go"])).toMatchObject({ status: "clean" });
    });

    engineIt("refuses a local replace that points outside the repository", async () => {
      const outside = tree({ "go.mod": gomod("z") });
      const r = tree({ "go.mod": gomod("m", `\nreplace example.com/z => ${outside}\n`), "main.go": MAIN });
      expect(await govuln(r, ["main.go"])).toMatchObject({ status: "error", detail: expect.stringContaining("outside the repository") });
    });

    it("is not applicable to Go files outside any module or outside the repository", async () => {
      const r = tree({ "loose.go": "package loose\n", "repo/x.txt": "", "go.mod": gomod("parent"), "x.go": "package x\n" });
      expect(await govuln(join(r, "repo"), ["../x.go", join(r, "x.go")])).toMatchObject({ status: "not-applicable" });
      expect(await govuln(tree({ "loose.go": "package loose\n" }), ["loose.go"])).toMatchObject({ status: "not-applicable" });
    });

    engineIt("ignores a go.work that does not list the module", async () => {
      const r = tree({ "go.work": "go 1.21\n\nuse ./other\n", "m/go.mod": gomod("m"), "m/main.go": MAIN });
      expect(await govuln(r, ["m/main.go"])).toMatchObject({ status: "clean" });
    });

    describe("delta", () => {
      const VULN = 'package svc\n\nimport "golang.org/x/text/language"\n\nfunc Tag() string { return language.MustParse("en").String() }\n';
      const XTEXT = "\nrequire golang.org/x/text v0.3.5\n";
      const deltaScan = async (base: Record<string, string>, head: (r: string) => void) => {
        const r = tree(base);
        git(r, ["init", "-q", "-b", "main"]);
        git(r, ["add", "."]);
        git(r, ["commit", "-qm", "base"]);
        git(r, ["branch", "base"]);
        head(r);
        git(r, ["add", "-A"]);
        git(r, ["commit", "-qm", "head"]);
        const result = await scan({ repo: r, base: "base", engines: ["govulncheck"] });
        expect(result.engines[0]).toMatchObject({ engine: "govulncheck" });
        return result;
      };

      engineIt("keeps a reachable vulnerability pre-existing when the change only adds Go files", async () => {
        const result = await deltaScan({ "go.mod": gomod("svc", XTEXT), "go.sum": GO_SUM, "a.go": VULN }, (r) =>
          writeFileSync(join(r, "new.go"), "package svc\n"),
        );
        expect(result.findings).toEqual([]);
        expect(result.preExisting).toBeGreaterThan(0);
      });

      engineIt("scans the base module when the change splits a new module out of it", async () => {
        const result = await deltaScan({ "go.mod": gomod("root", XTEXT), "go.sum": GO_SUM, "svc/a.go": VULN }, (r) => {
          writeFileSync(join(r, "svc/go.mod"), gomod("svc", XTEXT));
          writeFileSync(join(r, "svc/go.sum"), GO_SUM);
          writeFileSync(join(r, "svc/new.go"), "package svc\n");
        });
        expect(result.findings).toEqual([]);
        expect(result.preExisting).toBeGreaterThan(0);
      });

      engineIt("survives a path that is a file at base and a directory at head", async () => {
        const result = await deltaScan({ "go.mod": gomod("m"), "main.go": MAIN, a: "x\n" }, (r) => {
          rmSync(join(r, "a"));
          mkdirSync(join(r, "a"));
          writeFileSync(join(r, "a/x.go"), "package a\n");
        });
        expect(result.engines[0]).toMatchObject({ status: "clean" });
      });

      engineIt("reports an advisory the change newly reaches as introduced", async () => {
        const unused = 'package main\n\nimport "golang.org/x/text/language"\n\nfunc tag() string { return language.MustParse("en").String() }\n\nfunc main() {}\n';
        const result = await scan({
          repo: (() => {
            const r = tree({ "go.mod": gomod("m", XTEXT), "go.sum": GO_SUM, "main.go": unused });
            git(r, ["init", "-q", "-b", "main"]);
            git(r, ["add", "."]);
            git(r, ["commit", "-qm", "base"]);
            git(r, ["branch", "base"]);
            writeFileSync(join(r, "main.go"), unused.replace("func main() {}", "func main() { _ = tag() }"));
            writeFileSync(join(r, "go.mod"), `${gomod("m", XTEXT)}// touched\n`);
            git(r, ["commit", "-qam", "head"]);
            return r;
          })(),
          base: "base",
          engines: ["govulncheck", "osv-scanner"],
        });
        const hits = result.findings.filter((f) => f.rule === "GO-2021-0113");
        expect(hits).toEqual([expect.objectContaining({ engine: "govulncheck", file: "main.go", line: 5, provenance: "introduced" })]);
      });

      engineIt("scans the base module when the change merges a nested module back", async () => {
        const result = await deltaScan(
          { "go.mod": gomod("root", XTEXT), "go.sum": GO_SUM, "a.go": VULN, "svc/go.mod": gomod("svc"), "svc/b.go": "package svc\n" },
          (r) => {
            rmSync(join(r, "svc/go.mod"));
            writeFileSync(join(r, "svc/b.go"), "package svc\n\nconst B = 1\n");
          },
        );
        expect(result.findings).toEqual([]);
        expect(result.preExisting).toBeGreaterThan(0);
      });
    });
  });

  engineIt("profile-declared custom semgrep rules surface with their own rule id", async () => {
    mkdirSync(join(repo, "rules"), { recursive: true });
    writeFileSync(
      join(repo, "rules/no-eval.yml"),
      "rules:\n  - id: leveret-no-eval\n    languages: [python]\n    severity: WARNING\n    message: eval is dangerous\n    pattern: eval(...)\n",
    );
    writeFileSync(join(repo, "bad2.py"), "y = eval('2+2')\n");
    writeFileSync(join(repo, ".leveret.yml"), 'engines:\n  semgrep:\n    rules: ["rules/no-eval.yml"]\n');
    const result = await scan({ repo, files: ["bad2.py"], engines: ["semgrep"] });
    // Custom packs keep semgrep's path-derived ids (the directories leading to the pack), as they always had.
    expect(result.findings.map((f) => f.rule)).toEqual([expect.stringMatching(/(^|\.)rules\.leveret-no-eval$/)]);
  });

  engineIt("profile-declared ast-grep rule packs run as their own engine", async () => {
    mkdirSync(join(repo, "sgrules"), { recursive: true });
    writeFileSync(
      join(repo, "sgrules/no-eval.yml"),
      "id: sg-no-eval\nlanguage: python\nseverity: warning\nmessage: eval is dangerous\nrule:\n  pattern: eval($X)\n",
    );
    writeFileSync(join(repo, "sgconfig.yml"), 'ruleDirs: ["sgrules"]\n');
    writeFileSync(join(repo, ".leveret.yml"), 'engines:\n  ast-grep:\n    rules: ["sgconfig.yml"]\n');
    const result = await scan({ repo, files: ["bad2.py"], engines: ["ast-grep"] });
    const finding = result.findings.find((f) => f.rule === "sg-no-eval");
    expect(finding).toMatchObject({ engine: "ast-grep", file: "bad2.py", severity: "warning" });
  });

  it("without a rule pack the ast-grep engine is not applicable", async () => {
    writeFileSync(join(repo, ".leveret.yml"), "# empty profile\n");
    const result = await scan({ repo, files: ["bad2.py"], engines: ["ast-grep"] });
    expect(result.engines).toEqual([expect.objectContaining({ engine: "ast-grep", status: "not-applicable", selectedFiles: [], durationMs: expect.any(Number) })]);
  });
});

describe("ast_search", () => {
  engineIt("matches structurally, 1-based lines", async () => {
    const matches = await astSearch({ repo, pattern: "cat $F", lang: "bash", paths: ["bad.sh"] });
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ file: "bad.sh", line: 3 });
  });
});
