// Dry run of learning from replies (#196) over a server's learn feed. Nothing it does reaches a server's learnings.
//
//   npx tsx bench/learn-replay.mts collect <learn-feed.jsonl> <out-dir>   with GITHUB_TOKEN set
//   npx tsx bench/learn-replay.mts extract <out-dir> <server-config.yml> <data-dir> [max-threads-per-repo]
//
// `collect` reads each thread from GitHub; `extract` runs the learn agent on the server's routes and writes, per
// repository, the learnings as the server would store them, and a report of what each stage dropped.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadServerConfig } from "../src/app/config.js";
import { tokenAccess } from "../src/app/github.js";
import { collectThreads, extractLearnings, toEntry, type CollectedThread } from "../src/app/learn-ingest.js";

interface FeedLine { repo: string; pr: number; inReplyTo: number; receivedAt: string }
interface Collected { repo: string; lines: number; threads: number; fixed: number; unanswered: number; gone: number; collected: (CollectedThread & { at: string })[] }

const [command, ...args] = process.argv.slice(2);
const fileOf = (repo: string): string => repo.replace("/", "__");

if (command === "collect") {
  const [feed, out] = args as [string, string];
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required");
  await mkdir(out, { recursive: true });
  const access = tokenAccess(token);
  const lines = (await readFile(feed, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as FeedLine);
  for (const [repo, own] of Map.groupBy(lines, (line) => line.repo)) {
    const total: Collected = { repo, lines: own.length, threads: 0, fixed: 0, unanswered: 0, gone: 0, collected: [] };
    for (const [pr, replies] of Map.groupBy(own, (line) => line.pr)) {
      const ids = new Set(replies.map((line) => line.inReplyTo));
      const { threads, fixed, unanswered } = await collectThreads(access, repo, pr, ids);
      total.threads += ids.size;
      total.fixed += fixed;
      total.unanswered += unanswered;
      total.gone += ids.size - threads.length - fixed - unanswered;
      total.collected.push(...threads.map((thread) => ({ ...thread, at: replies.findLast((line) => line.inReplyTo === thread.commentId)!.receivedAt })));
    }
    total.collected.sort((a, b) => a.at.localeCompare(b.at));
    await writeFile(join(out, `${fileOf(repo)}.threads.json`), JSON.stringify(total));
    console.log(`${repo}: ${total.lines} replies, ${total.threads} threads; ${total.fixed} only confirm a fix, ${total.unanswered} without a maintainer's reply, ${total.gone} gone; ${total.collected.length} for the agent`);
  }
} else if (command === "extract") {
  const [out, configPath, dataDir, max = "Infinity"] = args as [string, string, string, string?];
  const config = await loadServerConfig(configPath, process.env);
  await Promise.all((await readdir(out)).filter((file) => file.endsWith(".threads.json")).map(async (name) => {
    const { repo, collected, ...counts } = JSON.parse(await readFile(join(out, name), "utf8")) as Collected;
    const threads = collected.slice(-Number(max));
    if (!threads.length) return;
    const { results, usage } = await extractLearnings({ known: [], threads: threads.map(({ thread }) => thread) }, config, process.env, dataDir);
    const byId = new Map(threads.map((item) => [item.thread.id, item]));
    const learned = results.flatMap((result) => ("learning" in result && result.learning ? [{ ...result, learning: result.learning, item: byId.get(result.id)! }] : []));
    const failed = results.filter((result) => "error" in result);
    await writeFile(join(out, `${fileOf(repo)}.results.json`), JSON.stringify({ ...counts, usage, results }, null, 1));
    await writeFile(join(out, `${fileOf(repo)}.jsonl`), learned.map(({ learning, item }) => `${JSON.stringify({ ...toEntry(learning, item.author, item.at), source: item.source })}\n`).join(""));
    console.log(`${repo}: ${threads.length} threads read, ${learned.length} learnings, ${threads.length - learned.length - failed.length} without one, ${failed.length} failed; tokens ${JSON.stringify(usage)}`);
  }));
} else {
  throw new Error("usage: learn-replay.mts collect|extract ...");
}
