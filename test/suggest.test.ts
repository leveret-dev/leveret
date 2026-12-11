import { describe, expect, it } from "vitest";
import { checkSuggestion, parseSuggest, suggestionBlock, suggestText, syntaxOf, type SuggestTarget } from "../src/runner/suggest.js";
import { renderInline, type ReportItem, type VerifyOutput } from "../src/app/render.js";

const file = ["export function total(items: number[]): number {", "  let sum = 0;", "  for (let i = 0; i < items.length - 1; i++) sum += items[i]!;", "  return sum;", "}", ""].join("\n");
const target: SuggestTarget = { id: "local-logic/C1", file: "src/a.ts", line: 3, title: "The loop skips the last item", evidence: "e" };
const hunks = new Map([["src/a.ts", [[2, 4]] as const]]);
const fix = { id: target.id, start_line: 3, end_line: 3, replacement: "  for (let i = 0; i < items.length; i++) sum += items[i]!;" };

describe("fix suggestions (#206)", () => {
  it("gives a session each finding with the numbered head lines of its hunk", () => {
    expect(JSON.parse(suggestText([target], hunks, new Map([["src/a.ts", file]])))).toEqual([{
      id: "local-logic/C1", location: "src/a.ts:3", title: "The loop skips the last item", evidence: "e",
      replaceable_lines: "2:   let sum = 0;\n3:   for (let i = 0; i < items.length - 1; i++) sum += items[i]!;\n4:   return sum;",
    }]);
  });

  it("takes one row per finding of the slice, a fix or none", () => {
    expect(parseSuggest({ rows: [fix] }, [target.id])).toHaveLength(1);
    expect(parseSuggest({ rows: [{ id: target.id, none: "spans two files" }] }, [target.id])).toHaveLength(1);
    expect(() => parseSuggest({ rows: [] }, [target.id])).toThrow(`no row for ${target.id}`);
    expect(() => parseSuggest({ rows: [fix, fix] }, [target.id])).toThrow("duplicate row");
    expect(() => parseSuggest({ rows: [{ ...fix, id: "x/C9" }] }, [target.id])).toThrow("outside this slice");
  });

  it("posts a suggestion only when it applies to the finding's lines at head, is complete and still parses", async () => {
    expect(await checkSuggestion(target, fix, file, hunks)).toEqual({ start_line: 3, line: 3, code: fix.replacement });
    // a trailing newline is the model's, not a line of the fix
    expect(await checkSuggestion(target, { ...fix, replacement: `${fix.replacement}\n` }, file, hunks)).toMatchObject({ code: fix.replacement });
    const rejected = async (row: object, content = file) => (await checkSuggestion(target, { ...fix, ...row } as never, content, hunks) as { rejected: string }).rejected;
    expect(await rejected({ none: "needs a design choice", start_line: undefined, end_line: undefined, replacement: undefined })).toBe("no fix");
    expect(await checkSuggestion(target, fix, undefined, hunks)).toEqual({ rejected: "file unreadable at head" });
    // the range must hold the finding's line and stay inside its hunk
    expect(await rejected({ start_line: 4, end_line: 4 })).toBe("range outside the finding's hunk");
    expect(await rejected({ start_line: 1, end_line: 3 })).toBe("range outside the finding's hunk");
    expect(await rejected({ start_line: 2, end_line: 5 })).toBe("range outside the finding's hunk");
    expect(await rejected({ replacement: "  for (let i = 0; i < items.length - 1; i++) sum += items[i]!;" })).toBe("replacement changes nothing");
    expect(await rejected({ replacement: "  // ...\n  return sum;" })).toBe("replacement is a sketch");
    expect(await rejected({ replacement: "  ```" })).toBe("replacement holds a fence");
    expect(await rejected({ replacement: "  for (let i = 0; i < items.length; i++ sum += items[i]!;" })).toBe("does not parse");
    const long = [[1, 40]] as const;
    expect((await checkSuggestion(target, { ...fix, start_line: 1, end_line: 31 }, `${"x;\n".repeat(40)}`, new Map([["src/a.ts", long]])) as { rejected: string }).rejected).toBe("range too long");
    expect((await checkSuggestion(target, { ...fix, start_line: 1, end_line: 5 }, "x;\n", new Map([["src/a.ts", long]])) as { rejected: string }).rejected).toBe("range outside the file");
    // a file that did not parse before says nothing against the fix
    expect(await checkSuggestion(target, { ...fix, replacement: "  for (let i = 0; i < items.length; i++ sum" }, `${file}\n(((`, hunks)).toMatchObject({ start_line: 3 });
  });

  it("parses with a cheap check where one exists, and only a syntax error counts", async () => {
    expect(await syntaxOf("a.ts", "const a: number = 1;")).toBe("ok");
    expect(await syntaxOf("a.mjs", "export const a = (;")).toBe("invalid");
    // strip mode cannot read an enum: no check, not a failure
    expect(await syntaxOf("a.ts", "enum E { A }")).toBe("unchecked");
    expect(await syntaxOf("a.py", "x = (\n")).toBe("invalid");
    expect(await syntaxOf("a.py", "x = 1\n")).toBe("ok");
    expect(await syntaxOf("a.sh", "if true; then\n")).toBe("invalid");
    expect(await syntaxOf("a.rb", "def (")).toBe("unchecked");
  });

  it("builds the block in code and posts it on a comment that spans the suggestion's lines", () => {
    const item = (id: string, fields: Partial<ReportItem> = {}): ReportItem => ({ id, file: "src/a.ts", line: 3, title: `title ${id}`, tier: "minor", severity: "warning", scope: "in-diff", evidence: "e", ...fields });
    const v = (report: ReportItem[]): VerifyOutput => ({ report, verdicts: [], coverage: { lenses: [], files: [] } });
    const [comment] = renderInline(v([item("a", { suggestion: { start_line: 2, line: 4, code: "  x();" } })]));
    expect(comment).toMatchObject({ path: "src/a.ts", start_line: 2, line: 4 });
    expect(comment!.body).toMatch(/— title a\n\ne\n\n```suggestion\n  x\(\);\n```$/);
    // one line needs no start
    expect(renderInline(v([item("a", { suggestion: { start_line: 3, line: 3, code: "y();" } })]))[0]).not.toHaveProperty("start_line");
    // two findings on one line share a comment, which can hold no single suggestion
    const shared = renderInline(v([item("a", { suggestion: { start_line: 3, line: 3, code: "y();" } }), item("b")]));
    expect(shared).toHaveLength(1);
    expect(shared[0]!.body).not.toContain("```suggestion");
    expect(shared[0]!.line).toBe(3);
    expect(suggestionBlock({ start_line: 3, line: 4, code: "" })).toBe("```suggestion\n```");
  });
});
