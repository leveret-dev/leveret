import { run, safeChildEnvironment } from "../exec.js";
import type { ChangeManifest } from "../change-evidence.js";

/**
 * The host's facts for lens selection (#104 sections 1.1 to 1.4 and 1.6): the Git and Linguist marks of every changed
 * path at base and at head, what changed between them, a sure-or-`uncertain` label per file, and the lenses no
 * selection may skip. The reviewed checkout is hostile: a file counts as generated, vendored or binary only when base
 * and head both mark it, so a pull request cannot take its own code out of review.
 */
export type Mark = "generated" | "vendored" | "documentation" | "binary" | "no-diff";
export type FileLabel = "docs" | "asset" | "test" | "generated" | "vendored" | "binary" | "uncertain";
export interface AttributeChange { path: string; added: Mark[]; removed: Mark[] }
export interface SelectionFacts {
  /** Every changed path's label: sure only where a path cannot be read two ways, else `uncertain`. */
  labels: Record<string, FileLabel>;
  /** Changed files base and head both mark generated or vendored: reading material, not review targets. */
  readingMaterial: string[];
  /** Changed files base and head both mark binary, or binary assets Git reads as binary: not reviewed. */
  binary: string[];
  /** Marks that differ between base and head, on changed files and on files a changed attribute file reaches. */
  attributeChanges: AttributeChange[];
  /** Changed `.gitattributes` (any depth) and `.github/linguist.yml`, always listed. */
  attributeFiles: string[];
  /** Lenses that run whatever selection says (section 1.6). */
  forced: string[];
}

const ATTRIBUTES = ["linguist-generated", "linguist-vendored", "linguist-documentation", "binary", "diff"] as const;
const isAttributeFile = (path: string) => /(^|\/)\.gitattributes$/.test(path) || path === ".github/linguist.yml";

/**
 * A few of Linguist's own path rules (`vendor.yml`, `generated.rb`), which mark files without any attribute.
 * shortcut: path rules only, none of Linguist's content checks (minified or "generated" headers); port more when a
 * replay shows a generated file reviewed as a target.
 */
const LINGUIST_VENDORED = [/(^|\/)vendors?\//, /(^|\/)node_modules\//, /(^|\/)bower_components\//, /(^|\/)(3rd|[Tt]hird)[-_]?[Pp]arty\//, /(^|\/)dist\//, /(\.|-)min\.(js|css)$/, /(^|\/)gradle\/wrapper\//, /(^|\/)gradlew(\.bat)?$/];
const LINGUIST_GENERATED = [
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Cargo\.lock|Gemfile\.lock|poetry\.lock|Pipfile\.lock|go\.sum|Gopkg\.lock|flake\.lock)$/,
  /\.pb\.(go|cc|h)$/, /_pb2(_grpc)?\.py$/, /\.designer\.cs$/,
];
const LINGUIST_RULES = { generated: LINGUIST_GENERATED, vendored: LINGUIST_VENDORED } as const;

const ASSET = /\.(png|jpe?g|gif|webp|bmp|ico|tiff?|woff2?|ttf|otf|eot|pdf|mp[34]|wav|ogg|webm|zip|gz|tgz|xz|bz2|7z)$/i;
// requirements files and CMakeLists.txt are build input, not prose
const DOCS = /\.(md|markdown|rst|adoc|txt)$/i;
// agent and tool instructions (`AGENTS.override.md`, `CLAUDE.local.md`, anything in a dot-directory such as
// `.github/` or `.windsurf/`) steer whoever reads the checkout: a security surface, not prose
const NOT_DOCS = /(^|\/)(CMakeLists\.txt|requirements[^/]*\.txt|constraints[^/]*\.txt|(AGENTS?|CLAUDE|GEMINI)(\.[^/]*)?\.md|SKILL\.md)$|(^|\/)\.[^/]+\//i;
const TEST_DIR = /(^|\/)(tests?|__tests__|specs?|testing)\//;
const TEST_NAME = /(_test\.(go|py|rb|exs?)|\.(test|spec)\.[cm]?[jt]sx?|(^|\/)test_[^/]+\.py|Tests?\.(java|kt|php|cs|scala)|_spec\.rb)$/;

/** The script's label (section 1.4): sure only where the path cannot be read two ways; everything else `uncertain`. */
export function pathLabel(path: string): FileLabel {
  if (ASSET.test(path)) return "asset";
  if (DOCS.test(path) && !NOT_DOCS.test(path)) return "docs";
  // Go's compiler alone decides `_test.go`, so its name is enough; elsewhere both directory and name must say test
  if (/_test\.go$/.test(path) || (TEST_DIR.test(path) && TEST_NAME.test(path))) return "test";
  return "uncertain";
}

async function git(repo: string, args: string[]) {
  // no user or system attribute file: only the commit's own `.gitattributes` (and the host's own `info/attributes`,
  // which nothing writes) may mark a path
  const env = { ...safeChildEnvironment(), GIT_ATTR_NOSYSTEM: "1" };
  const result = await run("git", ["-c", "core.attributesFile=/dev/null", ...args], repo, { timeoutMs: 120_000, env });
  if (result.code !== 0 || result.truncated) throw new Error(`git ${args[0]} failed: ${result.stderr.trim().slice(0, 500) || `exit ${result.code}`}`);
  return result.stdout;
}

type Values = Map<string, string>;
/** Each path's attribute values (`set`, `unset`, `unspecified` or a value) as commit `sha`'s `.gitattributes` set them (`--source` needs Git 2.40). */
export async function attributeValues(repo: string, sha: string, paths: readonly string[]): Promise<Map<string, Values>> {
  const values = new Map<string, Values>(paths.map((path) => [path, new Map()]));
  for (let start = 0; start < paths.length; start += 1000) {
    const fields = (await git(repo, ["check-attr", "-z", `--source=${sha}`, ...ATTRIBUTES, "--", ...paths.slice(start, start + 1000)])).split("\0");
    for (let index = 0; index + 2 < fields.length; index += 3) values.get(fields[index]!)?.set(fields[index + 1]!, fields[index + 2]!);
  }
  return values;
}

/** One side's marks: its attributes, then Linguist's path rules (from `linguistPath`) where no attribute decides. */
function marks(values: Values | undefined, linguistPath: string | undefined): Set<Mark> {
  const on = (attribute: string) => ["set", "true"].includes(values?.get(attribute) ?? "");
  const result = new Set<Mark>();
  for (const mark of ["generated", "vendored"] as const) {
    const value = values?.get(`linguist-${mark}`) ?? "unspecified";
    if (on(`linguist-${mark}`) || (value === "unspecified" && linguistPath !== undefined && LINGUIST_RULES[mark].some((rule) => rule.test(linguistPath)))) result.add(mark);
  }
  if (on("linguist-documentation")) result.add("documentation");
  if (on("binary")) result.add("binary");
  if (values?.get("diff") === "unset") result.add("no-diff");
  return result;
}

const TEST_LENSES = ["test-honesty", "test-soundness"];
/**
 * Section 1.6's floor: `claims-vs-code` and `project-rules` always; the test lenses when tests changed; `security`
 * when code may have changed (tests run too) or an attribute did.
 */
export function forcedLenses(labels: Record<string, FileLabel>, attributesChanged: boolean): string[] {
  const all = Object.values(labels);
  const tests = all.includes("test");
  return [
    "claims-vs-code", "project-rules",
    ...tests ? TEST_LENSES : [],
    ...tests || all.includes("uncertain") || attributesChanged ? ["security"] : [],
  ];
}

export async function selectionFacts(repo: string, manifest: ChangeManifest): Promise<SelectionFacts> {
  const { head, files } = manifest;
  // the diff runs from the merge-base (`base...head`), so the base side's attributes are read there too
  const base = (await git(repo, ["merge-base", manifest.base, head])).trim();
  const changed = files.map((file) => file.path);
  // a rename's old path changed too; a copy's source did not
  const attributeFiles = [...new Set(files.flatMap((file) => file.status === "rename" ? [file.oldPath, file.newPath] : [file.path]).filter(isAttributeFile))];
  // a new or changed pattern reaches files this change leaves alone, which a later change would then find marked
  const tree = attributeFiles.length ? (await git(repo, ["ls-tree", "-r", "-z", "--name-only", head])).split("\0").filter(Boolean) : [];
  const paths = [...new Set([...changed, ...tree])];
  // the base side of a renamed or copied file is its old path; a new file takes the base's patterns at its own path
  const basePaths = [...new Set([...paths, ...files.map((file) => file.oldPath)])];
  const [atBase, atHead] = await Promise.all([attributeValues(repo, base, basePaths), attributeValues(repo, head, paths)]);
  const byPath = new Map(files.map((file) => [file.path, file]));
  // a null prototype: a file may be named `__proto__`
  const labels: SelectionFacts["labels"] = Object.create(null);
  const readingMaterial: string[] = [];
  const binary: string[] = [];
  const attributeChanges: AttributeChange[] = [];
  for (const path of paths) {
    const file = byPath.get(path);
    // Linguist's path rules mark a side only where the file is there: a file new here, or moved under `vendor/`, is
    // this change's own choice of name, as a new `.gitattributes` line would be; a copy is a new file
    const before = !file ? marks(atBase.get(path), path)
      : file.status === "rename" ? marks(atBase.get(file.oldPath), file.oldPath)
      : file.status === "add" || file.status === "copy" ? marks(atBase.get(path), undefined)
      : marks(atBase.get(path), path);
    // a deleted file hides nothing: it keeps the marks it had
    const after = file && !file.new.exists ? before : marks(atHead.get(path), path);
    const added = [...after].filter((mark) => !before.has(mark));
    const removed = [...before].filter((mark) => !after.has(mark));
    if (added.length || removed.length) attributeChanges.push({ path, added, removed });
    if (!file) continue;
    const both = (mark: Mark) => before.has(mark) && after.has(mark);
    // a rename keeps a sure label only when its old path had the same one: `script.sh` moved to `guide.md` is not docs,
    // and a test moved anywhere keeps the test lenses
    const [oldLabel, newLabel] = [file.status === "rename" ? pathLabel(file.oldPath) : pathLabel(path), pathLabel(path)];
    const named: FileLabel = oldLabel === newLabel ? newLabel : oldLabel === "test" || newLabel === "test" ? "test" : "uncertain";
    // a file the change newly marks stays a target, whatever else marks it
    const label: FileLabel = added.length ? named
      // Git's own binary detection drops an asset only when it was one before too: text renamed to `.png` stays
      : both("binary") || (file.binary && ASSET.test(path) && (file.status === "add" || file.status === "copy" || ASSET.test(file.oldPath))) ? "binary"
      : both("generated") ? "generated"
      : both("vendored") ? "vendored"
      // `linguist-documentation` does not make code docs: only the path does
      : named;
    labels[path] = label;
    if (label === "binary") binary.push(path);
    else if (label === "generated" || label === "vendored") readingMaterial.push(path);
  }
  const attributesChanged = attributeFiles.length > 0 || attributeChanges.some((change) => change.added.length > 0);
  return { labels, readingMaterial, binary, attributeChanges, attributeFiles, forced: forcedLenses(labels, attributesChanged) };
}

/** At most `LIST_CAP` lines per list of files the change leaves alone, which a broad pattern can make every file of a large tree (the record keeps them all); changed files are listed in full, as the brief lists them anyway. */
const LIST_CAP = 100;
const capped = (lines: readonly string[]) => [...lines.slice(0, LIST_CAP), ...lines.length > LIST_CAP ? [`- and ${lines.length - LIST_CAP} more`] : []].join("\n");
const list = (paths: readonly string[]) => paths.map((path) => `- ${JSON.stringify(path)}`).join("\n");

/** What every stage reads: which files are reading material, which are dropped, and what the change did to the attributes. */
export function selectionFactsText(facts: SelectionFacts): string {
  const marked = facts.attributeChanges.filter((change) => change.added.length);
  const widened = facts.attributeChanges.filter((change) => !change.added.length);
  const outside = marked.filter((change) => !(change.path in facts.labels));
  const widenedLine = (change: AttributeChange) => `- ${JSON.stringify(change.path)}: ${change.removed.join(", ")}`;
  const markLine = (change: AttributeChange) => `- ${JSON.stringify(change.path)}: ${change.added.join(", ")}${change.removed.length ? ` (removed: ${change.removed.join(", ")})` : ""}`;
  return [
    ...facts.readingMaterial.length ? [
      "\n## Reading material, not review targets (base and head both mark them generated or vendored)\n",
      "Read only the parts you need, as evidence. File a finding against one only for a hand edit to generated output, drift between a generator's input and its output (one changed without the other), or an attribute change below.",
      list(facts.readingMaterial),
    ] : [],
    ...facts.binary.length ? ["\n## Binary files (not reviewed)\n", list(facts.binary)] : [],
    ...marked.length || facts.attributeFiles.length ? [
      "\n## Attribute changes in this change (suspicious: a change can mark its own code generated, vendored or binary to hide it from review)\n",
      ...facts.attributeFiles.length ? ["Attribute files changed:", list(facts.attributeFiles)] : [],
      ...marked.length ? [
        "Newly marked at head (`no-diff` hides the diff from human reviewers too); each changed file here is still a review target:",
        // every changed file in full: only files the change leaves alone are capped
        ...marked.filter((change) => change.path in facts.labels).map(markLine),
        ...outside.length ? [capped(outside.map(markLine))] : [],
        "For `security` and `project-rules`: each is a finding unless evidence clears it: a generator in the repository that produces this path, a \"generated, do not edit\" header that generator writes, or vendored content matching a known upstream version.",
      ] : [],
    ] : [],
    ...widened.length ? ["\nMarks removed at head (noted only: they widen review):", ...widened.filter((change) => change.path in facts.labels).map(widenedLine), capped(widened.filter((change) => !(change.path in facts.labels)).map(widenedLine))] : [],
  ].join("\n");
}

/** Selection's own facts: the script's label per file and the lenses it may not skip. */
export function selectionLabelsText(facts: SelectionFacts): string {
  return [
    "\n## File labels (the host's script: sure only where a path cannot be read two ways; overrule one when the change shows it wrong)\n",
    ...Object.entries(facts.labels).map(([path, label]) => `- ${JSON.stringify(path)}: ${label}`),
    `\nThese lenses run whatever you decide: ${facts.forced.map((lens) => `\`${lens}\``).join(", ")}.`,
  ].join("\n");
}
