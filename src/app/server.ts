#!/usr/bin/env node
import { setTimeout as delay } from "node:timers/promises";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { auditConfig, createAuditRun, type AuditWriter, redactAuditText, withAuditTrace } from "../audit.js";
import { materializeChangeEvidence, openChangeEvidence, type ChangeManifest } from "../change-evidence.js";
import { createEvidencePack, EVIDENCE_PACK_SCHEMA, writeEvidencePack, type EvidencePack } from "../evidence-pack.js";
import { createGuidanceResult, writeGuidanceResult, SEMANTIC_DATA_SHA256, SEMANTIC_RULE_SET_SHA256, type GuidanceResult } from "../semantic-checks.js";
import { CAVEAT_CARD_SET_SHA256 } from "../caveat-cards.js";
import { loadProfile, parseProfile } from "../profile.js";
import { projectFacts, type ProjectFacts } from "../project-facts.js";
import { appAccess, canWrite, pendingReview, compareDiff, fetchReviews, fetchReviewThreads, fileAtCommit, makeApp, reactToComment, reviewForCommand, reviewForRetry, postComment, postReview, replyInThread, tokenAccess, updateComment, type GitHubAccess } from "./github.js";
import { ReviewActivity, type ActiveReview, type ReviewOutcome } from "./activity.js";
import { Settler, type SettleTicket } from "./settle.js";
import { PausedPullRequests } from "./pr-reviews.js";
import { Instances } from "../dashboard/instances.js";
import { OperatorLearnings } from "./learnings.js";
import { extractLearnings, gathered, ingestReplies } from "./learn-ingest.js";
import { instanceSocketDir, listenForInstance } from "./instance-api.js";
import { describeContainers } from "./review-details.js";
import type { DetailItem } from "../runner/operator-progress.js";
import { ReviewHistory } from "./review-history.js";
import { CONFIG_VARIABLES, configReloader, routingOverlay, RUNNER_TIMEOUT_MS, runnerArgv, type LoadedConfig } from "./config.js";
import { readDiscussion } from "./discussion.js";
import { bare, lastReviewedHead, parsePreviousFindings, parsePriorThreads, resolvedThreads, threadReplies, type PreviousFinding, type PriorFinding } from "./incremental.js";
import { changeFromDiff, lastReview, majorChangeScope, prChange, reviewScope, scopeLifecycle, unchangedSinceReview, type PrChange, type ReviewScope } from "../review-scope.js";
import {
  convertManifestCode,
  loadCredentials,
  page,
  renderCallbackPage,
  renderConfiguredPage,
  renderSetupPage,
  restartCommand,
  saveCredentials,
  type AppCredentials,
} from "./manifest.js";
import { ackMessage, autoOffMessage, doneMessage, failMessage, pausedMessage, QUEUED_MESSAGE, renderInline, renderWalkthrough, skipMessage, unchangedMessage, type VerifyOutput } from "./render.js";
import { markPostWalkLeadPublication } from "../runner/post-walk-leads.js";
import { formatLine, makeLogger } from "./log.js";
import { materializeTrustedReviewState, versionedMemory, type TrustedMemoryOverlay, type TrustedReviewState } from "../trusted-state.js";
import { FULL_REVIEW_ACTION, isManualReview, REVIEW_COMMAND_ACTION, preBodyReject, readCappedBody, reviewSkip, routeEvent, verifySignature, type Job } from "./webhook.js";
import { relayChallengeAllowed, relayConfigFromEnv, verifyRelayDelivery } from "./relay.js";
import { localAccess, requestedReview, startPolling } from "./local.js";
import { handleLocalMcp, localHosts } from "./local-mcp.js";
import { missingHostCommands, mustRun, run, runStreaming, safeChildEnvironment } from "../exec.js";
import { writeWorkItem } from "../work-item.js";
import { DEFAULT_HARNESS, harnessTelemetry } from "../runner/harness-env.js";
import { HARNESS_IDS } from "../runner/harness.js";
import { discoveryScheduler } from "../runner/experiment.js";
import { parseDuration } from "../runner/runner.js";
import { ownSignals, removeLeftoverContainers, removeOperatorContainers, resolveSandbox, shareWithContainer, type ContainerRuntime } from "../runner/container.js";
import { acknowledge, jobQueue, shutdown } from "./journal.js";
import { autoupdateSettings, scheduleUpdates } from "../runner/harness-install.js";
import {
  ReviewCache,
  findingSnapshot,
  incrementalDependencyBoundary,
  publicationDecisions,
  projectFactsCacheSchema,
  stableJson,
  type LastCompleted,
} from "../review-cache.js";

type Env = NodeJS.ProcessEnv;

/** The default route as leveret-runner resolves it from the flags the configuration file gives it; no model is the harness's own default. */
const runnerRoute = ({ route }: LoadedConfig) => ({ harness: route.harness ?? DEFAULT_HARNESS, model: route.model ?? "harness default", effort: route.effort ?? "medium" });

/** The operator's web settings as leveret-runner reads them (the trusted base .leveret.yml may narrow them further). */
const runnerWeb = (env: Env) => ({ web: env.LEVERET_WEB ?? "on", agents: env.LEVERET_WEB_AGENTS ?? null });

// The App layer: GitHub plumbing only. It holds the App key and webhook secret —
// never a model credential. The BYOAI seam is LEVERET_RUNNER: a user-supplied
// command (their agent, their provider, their hardware) that turns the bounded
// evidence pack into a verified report. Without one, a review fails.
//
// Unconfigured servers boot into SETUP MODE: /setup drives GitHub's App Manifest
// flow, creating an App the USER owns (webhook pre-pointed here) and storing the
// returned credentials on this machine only.

const DATA_DIR = process.env.LEVERET_DATA ?? join(homedir(), ".leveret-app");
const CONFIG_PATH = process.env.LEVERET_CONFIG ?? join(DATA_DIR, "config.yml");
const operatorLearnings = new OperatorLearnings(join(DATA_DIR, "operator-learnings"));

// The live configuration: main() loads it before serving; every review and every SIGHUP reloads it.
// what main() bound once: a change to these takes a restart
let bound: { port: number; runtime: string | undefined } | undefined;
// the details view inspects containers on the reviews' runtime; none on PATH leaves their state unknown
const operatorActivity = new ReviewActivity((names, outputDir) => {
  let runtime: ContainerRuntime | undefined;
  try { runtime = resolveSandbox({ runtime: liveEnv().LEVERET_CONTAINER_RUNTIME }); } catch { /* no runtime on PATH */ }
  return describeContainers(runtime, names, outputDir);
}, () => configuration.current.prices);
/** Starts a job through the journal, so a drain waits for it and a restart resumes it; main() sets it. */
let enqueue: ((job: Job, access: GitHubAccess) => Promise<void>) | undefined;
const listenPort = (env: Env): number => Number(env.PORT ?? 8090);
const liveEnv = (): Env => ({ ...process.env, ...configuration.current.env });
// a SIGHUP before main() takes its handlers (a blue/green peer's handover) must not end the process
process.on("SIGHUP", () => {});
const configuration = configReloader(CONFIG_PATH, process.env, {
  loaded(next) {
    const env = { ...process.env, ...next.env };
    const stale = bound ? [
      ...(listenPort(env) !== bound.port ? ["server.port"] : []),
      ...(env.LEVERET_CONTAINER_RUNTIME !== bound.runtime ? ["runner.containerRuntime (harness updates)"] : []),
    ] : [];
    const restart = stale.length > 0 ? { restart_required: stale } : {};
    process.stdout.write(`${formatLine("info", "configuration loaded", { component: "app", path: next.path, sha256: next.sha256, ...restart })}\n`);
  },
  rejected(error, kept) {
    process.stderr.write(`${formatLine("error", "configuration rejected; keeping the last good one", { component: "app", path: kept.path, sha256: kept.sha256 }, { err: error })}\n`);
  },
});
const APP_CHILD_TIMEOUT_MS = 15 * 60_000;

async function reviewJob(job: Extract<Job, { kind: "review" }>, access?: GitHubAccess, active?: ActiveReview): Promise<ReviewOutcome> {
  const wallStartedAt = performance.now();
  // this review's settings: an edit to the configuration file applies from the next review on
  const config = await configuration.reload();
  active?.signal.throwIfAborted();
  const env: Env = { ...process.env, ...config.env };
  const route = runnerRoute(config);
  const runId = active?.id ?? randomUUID();
  const bound = { runId, prUrl: `https://github.com/${job.repo}/pull/${job.pr}` };
  const runnerCommand = env.LEVERET_RUNNER;
  if (!runnerCommand) {
    // fail before the acknowledgement and the clone: without a runner there is nothing to review with
    const error = new Error("no runner is configured (runner.command or LEVERET_RUNNER): there is nothing to review with");
    active?.beginPublication();
    process.stdout.write(`${formatLine("error", "review failed", bound, { err: error })}\n`);
    if (access) await postComment(access, job.repo, job.pr, failMessage(error, runId)).catch(() => {});
    throw error;
  }
  let audit;
  try {
    audit = await createAuditRun(auditConfig(DATA_DIR, env), runId);
  } catch (error) {
    active?.beginPublication();
    process.stdout.write(`${formatLine("error", "audit initialization failed", bound, { err: error, completeness: "lost" })}\n`);
    if (access) await postComment(access, job.repo, job.pr, failMessage(error, runId)).catch(() => {});
    throw error;
  }
  const log = makeLogger(bound, undefined, (record) => { void audit?.record("operational", "log", record).catch(() => {}); });
  log.info("review job started", { headSha: job.headSha, action: job.action });
  await audit?.record("app", "review_job_received", job);
  await audit?.record("app", "work_item_captured", job.workItem);
  await audit?.writeCapabilities({ node: process.version });
  let ackId: number | undefined;
  /** What posting did, comment by comment, for the operator: a failure's notice joins what was posted before it. */
  const posted: DetailItem[] = [];
  const work = await mkdtemp(join(tmpdir(), "leveret-app-"));
  // a root App runs the harness container as an unprivileged uid, which must read the clone; nobody else may
  await shareWithContainer(work);
  const runnerWork = await mkdtemp(join(tmpdir(), "leveret-runner-"));
  let trusted: TrustedReviewState | undefined;
  let cache: ReviewCache | undefined;
  let cacheCompletion: Omit<LastCompleted, "schema" | "version" | "repository_sha256" | "pull_request" | "completed_at"> | undefined;
  let failure: unknown;
  let outcome: ReviewOutcome = "succeeded";
  let runnerLaunched = false;
  try {
    await withAuditTrace(audit, async () => {
      active?.signal.throwIfAborted();
      active?.stage("prepare", { state: "running" });
      const token = await access?.token();
      const gitEnv = {
        ...safeChildEnvironment(process.env),
        ...(token ? {
          GIT_CONFIG_COUNT: "1",
          GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
          GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
        } : {}),
      };
      const gitOptions = { timeoutMs: APP_CHILD_TIMEOUT_MS, signal: active?.signal };
      await mustRun("git", ["clone", "--quiet", job.cloneUrl, work], "/", { ...gitOptions, env: gitEnv });
      // the base too: a merged pull request's base branch may be gone
      await mustRun("git", ["fetch", "--quiet", "origin", `pull/${job.pr}/head`, job.baseSha], work, { ...gitOptions, env: gitEnv });
      await mustRun("git", ["checkout", "--quiet", job.headSha], work, gitOptions);
      const baseRef = `${job.baseRef}@${job.baseSha}`;
      const resolvedBase = await run("git", ["rev-parse", "--verify", `${job.baseSha}^{commit}`], work, { timeoutMs: APP_CHILD_TIMEOUT_MS });
      if (resolvedBase.code !== 0 || resolvedBase.stdout.trim() !== job.baseSha) throw new Error("failed to resolve exact webhook base SHA");
      const base = job.baseSha;
      let memoryOverlay: TrustedMemoryOverlay | undefined;
      const versioned = (await versionedMemory(work, base)) ?? "";
      const memory = await operatorLearnings.override(job.repo, versioned);
      await operatorLearnings.observe(job.repo, versioned)
        .catch((error: unknown) => log.warn("could not snapshot repository learnings for the operator", { err: error }));
      if (memory !== undefined) {
        const path = join(runnerWork, "operator-memory.jsonl");
        await writeFile(path, memory, { mode: 0o600 });
        memoryOverlay = { path, sha256: createHash("sha256").update(memory).digest("hex") };
      }
      trusted = await materializeTrustedReviewState(work, base, memoryOverlay);
      active?.signal.throwIfAborted();

      // the repo's config may ask Leveret to stand down — say so once, then leave
      const profile = await loadProfile(trusted.profilePath);
      // as the runner reads them; the configuration's load already refused a bad one
      const scheduler = discoveryScheduler(env.LEVERET_DISCOVERY_SCHEDULER, env.LEVERET_DISCOVERY_CONCURRENCY);
      await audit?.record("repository", "effective_configuration", {
        host: {
          source: config.sha256 ? "configuration file and process environment" : "process environment",
          config_file: { path: config.path, sha256: config.sha256 },
          runner: runnerCommand,
          harness: route.harness,
          model: route.model,
          thinking: route.effort,
          web: runnerWeb(env),
          // lenses/v1 has no scheduler: it starts every selected lens at once, as far as the account limit lets it
          discovery: env.LEVERET_DISCOVERY_MODE === "lenses/v1"
            ? { mode: "lenses/v1", scheduler: null, concurrency_bound: null }
            : { mode: env.LEVERET_DISCOVERY_MODE ?? "single", scheduler: scheduler.id, concurrency_bound: scheduler.concurrency_bound },
          model_routing: config.routing
            ? { source: "configuration-file", sha256: config.routing.sha256, config_sha256: config.sha256 }
            : { source: "runner-default-fixed", sha256: null },
          cache: { enabled: env.LEVERET_CACHE !== "0", root: join(DATA_DIR, "cache", "review-v1"), owner: "host" },
          trace: audit?.config,
        },
        trusted_base: { source: baseRef, sha: base, profile },
      });
      const skip = reviewSkip(profile.review, job.action, job.title);
      if (skip) {
        active?.beginPublication();
        outcome = "skipped";
        active?.skipBecause(skip.reason);
        log.info("review skipped by the repository's configuration", { reason: skip.reason });
        await announceSkip(job, access, skip, audit);
        return;
      }
      // the friendly heads-up, EDITED to the outcome when the job ends — a PR should
      // never show a silent bot or an eternal "working on it"; a draft posts nothing but its pending review
      if (access && !access.draft) {
        try {
          ackId = await postComment(access, job.repo, job.pr, ackMessage(job.headSha, `${route.harness}/${route.model}`));
          await audit?.record("app", "publication_completed", { action: "ack-comment", comment_id: ackId });
        } catch (error) {
          await audit?.record("app", "publication_failed", { action: "ack-comment", error });
          log.warn("acknowledgement publication failed", { err: error });
        }
      }
      const preparationStartedAt = performance.now();
      cache = await ReviewCache.open({
        dataRoot: DATA_DIR,
        repoRoot: work,
        repository: job.repo,
        pullRequest: job.pr,
        enabled: env.LEVERET_CACHE !== "0",
      });
      const lastCompleted = await cache.readLastCompleted();
      // a disabled cache is a cold run: its record narrows nothing, though the App's reviews on the pull request do
      const basis = await lastReview({
        full: job.action === FULL_REVIEW_ACTION,
        cached: cache.enabled ? lastCompleted : null,
        fromPullRequest: async () => access ? lastReviewedHead(await fetchReviews(access, job.repo, job.pr), await access.botLogin()) : null,
      });
      const lastReviewRecord = { source: basis.source, head: basis.last?.head ?? null, reason: basis.reason, ...(basis.review_id ? { review_id: basis.review_id } : {}) };
      await audit?.record("repository", "cache_metadata", { ...cache.lastCompletedDecision, last_review: lastReviewRecord });
      // a scope that cannot be worked out costs a full review, never the review itself
      let change: PrChange | undefined;
      let scope: ReviewScope;
      let scoped = true;
      try {
        change = await prChange(work, base, job.headSha);
        scope = majorChangeScope(await reviewScope(work, base, job.headSha, change, basis.last, (sha) =>
          mustRun("git", ["fetch", "--quiet", "origin", sha], work, { ...gitOptions, env: gitEnv }),
        // a head a force-push left unreachable: GitHub still serves its diff
        async (sha) => access ? changeFromDiff(await compareDiff(access, job.repo, base, sha)) : null), change, base);
      } catch (error) {
        log.warn("review scope failed; reviewing the whole change", { err: error });
        scoped = false;
        scope = { schema: "leveret.review-scope/v1", mode: "full", from: base, head: job.headSha, files: Object.keys(change ?? {}).sort(), interdiff: "", reason: "the change since the last review could not be worked out" };
      }
      // with no review to narrow to, why: none on record, the reviews could not be read, or a full review was asked for
      if (!basis.last) scope = { ...scope, ...(scoped ? { reason: basis.reason } : {}), ...(basis.source === "full-review-requested" ? { requested: true as const } : {}) };
      // after the scope: it fetches a last reviewed head the clone lacks, which the boundary then reads
      const boundary = await incrementalDependencyBoundary(work, basis.last?.head ?? null, job.headSha);
      await audit?.record("repository", "incremental_range", { ...boundary, last_review_source: basis.source });
      active?.signal.throwIfAborted();
      await audit?.record("repository", "review_scope", scope);
      if (unchangedSinceReview(scope)) {
        active?.beginPublication();
        outcome = "skipped";
        active?.skipBecause("no change since the last reviewed head");
        log.info("review skipped: no change since the last reviewed head", { from: scope.from });
        if (access && !access.draft) {
          const notice = { name: ackId ? "acknowledgement comment" : "unchanged comment", note: "no change since the last review" };
          try {
            if (ackId) await updateComment(access, job.repo, ackId, unchangedMessage(scope));
            else await postComment(access, job.repo, job.pr, unchangedMessage(scope));
            posted.push({ ...notice, state: ackId ? "updated" : "posted" });
            await audit?.record("app", "publication_completed", { action: "unchanged-comment", comment_id: ackId ?? null });
          } catch (error) {
            if (!posted.length) posted.push({ ...notice, state: "failed" });
            await audit?.record("app", "publication_failed", { action: "unchanged-comment", error });
          } finally {
            active?.stage("publish", { state: posted.some((item) => item.state === "failed") ? "failed" : "done", details: [{ title: "Comments", items: posted }] });
          }
        }
        return;
      }
      active?.stage("prepare", {
        state: "done",
        details: [{
          title: "Checkout",
          items: [
            { name: `head ${job.headSha.slice(0, 12)}`, state: "done", note: `pull/${job.pr}/head` },
            { name: `base ${base.slice(0, 12)}`, state: "done", note: job.baseRef },
            { name: "repository learnings", state: "done", note: memoryOverlay ? "with the operator's and the review threads' additions" : "the base's own file, if any" },
            { name: `scope: ${scope.mode}`, state: "chosen", note: scope.reason, counts: { out: scope.files.length } },
            ...(access ? [{ name: "acknowledgement comment", state: ackId ? "posted" as const : "failed" as const }] : []),
          ],
        }],
      });
      active?.stage("analysis", { state: "running" });
      const evidencePath = join(runnerWork, "change-evidence.v1.json");
      const manifestKey = cache.key("change-manifest", base, job.headSha, {
        schema_version: 1,
        range: `${base}..${job.headSha}`,
      }, boundary);
      const cachedManifest = await cache.get<ChangeManifest>(manifestKey);
      await audit?.record("repository", "cache_decision", cachedManifest.decision);
      let evidence;
      if (cachedManifest.value) {
        try {
          await writeFile(evidencePath, `${JSON.stringify(cachedManifest.value)}\n`);
          evidence = await openChangeEvidence(work, evidencePath);
        } catch (error) {
          await audit?.record("repository", "cache_decision", cache.invalidate(manifestKey, `cached manifest failed checkout validation: ${String(error)}`));
          evidence = await materializeChangeEvidence(work, base, evidencePath, job.headSha);
          cache.stage(manifestKey, evidence.manifest);
        }
      } else {
        evidence = await materializeChangeEvidence(work, base, evidencePath, job.headSha);
        cache.stage(manifestKey, evidence.manifest);
      }
      const auditPatch = await evidence.auditPatch();
      await audit?.record("repository", "review_diff", {
        base_ref: baseRef,
        base_sha: evidence.manifest.base,
        head_sha: evidence.manifest.head,
        changed_files: evidence.manifest.files.map((file) => file.path),
        change_manifest: evidence.manifest,
        unified_diff: auditPatch.patch,
        sha256: auditPatch.sha256,
        bytes: auditPatch.bytes,
      });
      const profileSha256 = createHash("sha256").update(stableJson(profile)).digest("hex");
      const manifestSha256 = createHash("sha256").update(stableJson(evidence.manifest)).digest("hex");
      const factsKey = cache.key("project-facts", base, job.headSha, {
        manifest_sha256: manifestSha256,
        project_facts_version: 1,
      }, boundary);
      const cachedFacts = await cache.get<unknown>(factsKey);
      await audit?.record("repository", "cache_decision", cachedFacts.decision);
      const parsedFacts = cachedFacts.value === undefined ? undefined : projectFactsCacheSchema.safeParse(cachedFacts.value);
      if (parsedFacts && !parsedFacts.success) await audit?.record("repository", "cache_decision", cache.invalidate(factsKey, `cached project facts failed strict schema validation: ${parsedFacts.error.message}`));
      const cachedProjectFacts: ProjectFacts | undefined = parsedFacts?.success ? parsedFacts.data : undefined;
      if (lastCompleted?.head !== job.headSha && boundary.reusable_artifacts.includes("project-facts")) {
        await audit?.record("repository", "cache_decision", cache.fallback(factsKey, "cross-head project-facts reuse not proven against exact checkout; recomputing owning artifact"));
      }
      const facts = cachedProjectFacts ?? await projectFacts(work);
      if (!cachedProjectFacts) cache.stage(factsKey, facts);
      const evidencePackPath = join(runnerWork, "evidence-pack.json");
      const evidenceKey = cache.key("evidence-pack", base, job.headSha, {
        manifest_sha256: manifestSha256,
        project_key: cache.keyDigest(factsKey),
        profile_sha256: profileSha256,
        trusted_base: base,
        evidence_pack_schema: EVIDENCE_PACK_SCHEMA,
      }, boundary);
      const cachedPack = await cache.get<EvidencePack>(evidenceKey);
      await audit?.record("repository", "cache_decision", cachedPack.decision);
      const evidencePack = cachedPack.value ?? await createEvidencePack({
        repo: work,
        manifest: evidence.manifest,
        profile,
        profilePath: trusted.profilePath,
        project: facts,
      });
      if (!cachedPack.value) cache.stage(evidenceKey, evidencePack);
      const evidencePackFile = await writeEvidencePack(work, evidencePackPath, evidencePack);
      const guidancePath = join(runnerWork, "guidance-result.v1.json");
      const guidanceKey = cache.key("guidance-selection", base, job.headSha, {
        evidence_pack_sha256: evidencePackFile.sha256,
        trusted_base: base,
        guidance_schema: "leveret.guidance-result/v1",
        card_set_sha256: CAVEAT_CARD_SET_SHA256,
        rule_set_sha256: SEMANTIC_RULE_SET_SHA256,
        data_sha256: SEMANTIC_DATA_SHA256,
      }, boundary);
      const cachedGuidance = await cache.get<GuidanceResult>(guidanceKey);
      await audit?.record("repository", "cache_decision", cachedGuidance.decision);
      const guidance = cachedGuidance.value ?? await createGuidanceResult(work, evidencePackFile);
      if (!cachedGuidance.value) cache.stage(guidanceKey, guidance);
      const guidanceFile = await writeGuidanceResult(work, guidancePath, guidance);
      await audit?.record("repository", "evidence_pack", {
        pack: evidencePack,
        schema: evidencePack.schema,
        sha256: evidencePackFile.sha256,
        bytes: evidencePackFile.bytes,
      });
      await audit?.record("repository", "guidance_result", {
        guidance: guidanceFile.guidance,
        schema: guidanceFile.guidance.schema,
        sha256: guidanceFile.sha256,
        bytes: guidanceFile.bytes,
        selected_card_ids: guidanceFile.guidance.selectedCards.map((card) => card.id),
        selected_rule_ids: guidanceFile.guidance.selectedCards.flatMap((card) => card.ruleId ? [card.ruleId] : []),
        emitted_rule_lead_ids: guidanceFile.guidance.ruleLeads.map((lead) => lead.id),
        selected_mutation_ids: [...new Set(guidanceFile.guidance.mutationLeads.map((lead) => lead.mutationId))].sort(),
        hashes: guidanceFile.guidance.provenance,
      });
      await audit?.writeCapabilities({
        evidence_pack: { schema: evidencePack.schema, sha256: evidencePackFile.sha256, bytes: evidencePackFile.bytes },
        guidance: { schema: guidanceFile.guidance.schema, sha256: guidanceFile.sha256, bytes: guidanceFile.bytes },
        node: process.version,
      });

      // incremental re-review: hand the runner the bot's own unresolved threads
      let prior: PriorFinding[] = [];
      // threads resolved before this review: the verifier does not see them, but they close their cached findings
      let resolvedBefore: PriorFinding[] = [];
      let previous: PreviousFinding[] = [];
      let priorUnread = false;
      if (access && job.action !== "opened") {
        let threads: Parameters<typeof parsePriorThreads>[0] | undefined;
        let botLogin = "";
        try {
          threads = await fetchReviewThreads(access, job.repo, job.pr, active?.signal) as Parameters<typeof parsePriorThreads>[0];
          botLogin = await access.botLogin();
        } catch (err) {
          threads = undefined;
          active?.signal.throwIfAborted();
          log.warn("prior-thread fetch failed; reviewing without incremental context", { err });
          priorUnread = true;
        }
        // only a failed read is GitHub's: a failed write below fails the review like any other disk error
        if (threads) {
          prior = parsePriorThreads(threads, botLogin);
          resolvedBefore = parsePriorThreads(threads, botLogin, true);
          if (prior.length > 0) {
            await writeFile(join(runnerWork, "prior.json"), JSON.stringify(prior, null, 1));
          }
          // the lenses get every earlier finding with its state (#104 section 2), whatever this review's scope
          const found = parsePreviousFindings(threads, botLogin);
          if (found.length > 0) await writeFile(join(runnerWork, "previous.json"), JSON.stringify(found, null, 1));
          previous = found;
        }
      }

      const { body, author_login: author } = job.workItem.fields;
      const discussion = access ? await readDiscussion(access, job.repo, job.pr, { body: body.value ?? "", author: author.value ?? "" }, { signal: active?.signal }) : undefined;
      if (discussion) {
        await writeFile(join(runnerWork, "discussion.json"), JSON.stringify(discussion));
        if (discussion.not_read.length) log.warn("pull requests or issues of the discussion could not be read", { numbers: discussion.not_read });
        if (discussion.unanswered) log.warn("GitHub did not say whether some people have write access; their text is left out of the decisions", { people: discussion.unanswered });
        // what was selected, without its text
        await audit?.record("repository", "discussion", {
          ...discussion,
          sources: discussion.sources.map((source) => ({ ...source, comments: source.comments.length, threads: source.threads.length })),
        });
      }

      // without the replies: the record holds no raw thread content
      await audit?.record("repository", "prior_findings", prior.map(({ replies: _replies, ...thread }) => thread));
      active?.signal.throwIfAborted();
      const cards = guidanceFile.guidance.selectedCards.map((card) => card.id);
      active?.stage("analysis", { state: "done", details: cards.length ? [{ title: "Caveat cards chosen", items: cards.map((id) => ({ name: id, state: "chosen" as const })) }] : [] });
      const modelStartedAt = performance.now();
      let verify: VerifyOutput;
      const workItemFile = await writeWorkItem(runnerWork, job.workItem);
      await audit?.record("app", "work_item_materialized", {
        schema: job.workItem.schema,
        path_role: "outside-checkout runner input",
        sha256: workItemFile.sha256,
        bytes: workItemFile.bytes,
      });
      // the default route the configuration file sets reaches the runner as its flags
      const [cmd, ...args] = runnerArgv(runnerCommand, config) as [string, ...string[]];
      const runnerTimeout = Number(env.LEVERET_RUNNER_TIMEOUT_MS ?? RUNNER_TIMEOUT_MS);
      if (!Number.isFinite(runnerTimeout) || runnerTimeout <= 0) {
        throw new Error("LEVERET_RUNNER_TIMEOUT_MS must be a positive number");
      }
      const cacheRunPath = join(runnerWork, "cache-run.v1.json");
      const scopePath = join(runnerWork, "review-scope.v1.json");
      await writeFile(scopePath, `${JSON.stringify(scope)}\n`);
      // per-phase routes from the configuration file reach the runner as its routing file
      const routingEnv = await routingOverlay(config, runnerWork);
      await writeFile(cacheRunPath, `${stableJson({
        schema: "leveret.review-cache-run/v1",
        enabled: cache.enabled,
        incremental: boundary,
        artifacts: cache.decisions,
        optional_dependency_sandbox: "disabled",
      })}\n`);
      const progressPath = join(runnerWork, "operator-progress.json");
      active?.trackProgress(progressPath);
      const runnerEnv: Env = {
        ...env,
        ...routingEnv,
        // pool turns, in-flight sessions and rate limits, shared by every review on the host
        LEVERET_POOL_STATE: join(DATA_DIR, "pool-state.json"),
        // each set of rulings sorted into topics once, for every later review
        LEVERET_RULINGS_CACHE: join(DATA_DIR, "cache", "rulings"),
        LEVERET_REPO: work,
        LEVERET_BASE: base,
        LEVERET_WORK_ITEM: workItemFile.path,
        LEVERET_CHANGE_MANIFEST: evidencePath,
        LEVERET_EVIDENCE_PACK: evidencePackFile.path,
        LEVERET_EVIDENCE_PACK_SHA256: evidencePackFile.sha256,
        LEVERET_GUIDANCE: guidanceFile.path,
        LEVERET_CACHE_RUN: cacheRunPath,
        LEVERET_GUIDANCE_SHA256: guidanceFile.sha256,
        LEVERET_REQUIRE_INDEXES: env.LEVERET_REQUIRE_INDEXES ?? "1",
        ...(prior.length > 0 ? { LEVERET_PRIOR: join(runnerWork, "prior.json") } : {}),
        ...(discussion ? { LEVERET_DISCUSSION: join(runnerWork, "discussion.json") } : {}),
        ...(previous.length > 0 ? { LEVERET_PREVIOUS: join(runnerWork, "previous.json") } : {}),
        ...(scope.mode === "incremental" ? { LEVERET_SCOPE: scopePath } : {}),
        ...(active ? { LEVERET_OPERATOR_PROGRESS: progressPath, LEVERET_OPERATOR_RUN_ID: active.id } : {}),
        ...(memoryOverlay ? { LEVERET_TRUSTED_MEMORY: memoryOverlay.path, LEVERET_TRUSTED_MEMORY_SHA256: memoryOverlay.sha256 } : {}),
        ...(audit ? { LEVERET_TRACE_DIR: audit.partialDir, LEVERET_RUN_ID: runId, LEVERET_DATA: DATA_DIR } : {}),
      };
      delete runnerEnv.LEVERET_DASHBOARD_TOKEN;
      delete runnerEnv.LEVERET_METRICS_TOKEN;
      if (!memoryOverlay) {
        delete runnerEnv.LEVERET_TRUSTED_MEMORY;
        delete runnerEnv.LEVERET_TRUSTED_MEMORY_SHA256;
      }
      await audit?.record("lifecycle", "runner_started", { argv: [cmd, ...args], cwd: runnerWork, environment_names: Object.keys(runnerEnv).sort() });
      let diagnosticBuffer = "";
      const emitDiagnostic = (line: string): void => {
        const detail = redactAuditText(line);
        log.info("runner diagnostic", {
          ...(audit?.config.policies.operational === "full" ? { detail: detail.slice(0, 2000) } : {}),
          bytes: Buffer.byteLength(line),
          sha256: createHash("sha256").update(line).digest("hex"),
          truncated: detail.length > 2000,
        });
      };
      active?.signal.throwIfAborted();
      runnerLaunched = true;
      const r = await runStreaming(cmd, args, runnerWork, {
        maxBuffer: 64 * 1024 * 1024,
        timeoutMs: runnerTimeout,
        signal: active?.signal,
        env: runnerEnv,
        onStderr: (chunk) => {
          diagnosticBuffer += chunk.toString("utf8");
          const lines = diagnosticBuffer.split("\n");
          diagnosticBuffer = lines.pop() ?? "";
          for (const line of lines) emitDiagnostic(line);
        },
      });
      if (diagnosticBuffer) emitDiagnostic(diagnosticBuffer);
      log.info("runner exited", { code: r.code, signal: r.signal, timedOut: r.timedOut, truncated: r.truncated });
      active?.signal.throwIfAborted();
      if (r.code !== 0) throw new Error(`runner failed with exit ${r.code}${r.signal ? ` (${r.signal})` : ""}`);
      await audit?.record("result", "runner_output_received", { raw: r.stdout });
      await audit?.validateCapturedEvents();
      verify = JSON.parse(r.stdout) as VerifyOutput;
      await audit?.record("result", "runner_output_parsed", { raw: r.stdout, parsed: verify });
      const modelDurationMs = Math.max(0, performance.now() - modelStartedAt);
      const snapshots = verify.report.map((item) => {
        const grade = verify.verdicts.find((verdict) => verdict.id === item.id)?.grade ?? "unverifiable";
        return findingSnapshot({
          id: item.id,
          concernSource: item.id,
          rule: item.title.split(":")[0] ?? item.title,
          file: item.file,
          start: item.line,
          context: `${item.title}\n${item.evidence}`,
          evidenceHashes: [createHash("sha256").update(item.evidence).digest("hex")],
          grade,
        });
      });
      // resolved threads (by the verifier now, or before this review) close the carried findings at their locations
      const { lifecycle, carried } = scopeLifecycle(scope, snapshots, lastCompleted?.findings, resolvedThreads(prior, resolvedBefore, verify.resolutions ?? []));
      const findingPublications = publicationDecisions(lifecycle);
      for (const publication of findingPublications) await audit?.record("app", "finding_publication_decision", publication);
      const publishedIds = new Set(findingPublications.filter((item) => item.publish).map((item) => item.id));
      // the App's own warning: whatever the runner put there is dropped
      const { prior_unread: _runnerClaim, ...runnerVerify } = verify;
      const publicationVerify: VerifyOutput = { ...runnerVerify, report: verify.report.filter((item) => publishedIds.has(item.id)), ...(priorUnread ? { prior_unread: true as const } : {}) };
      const runConfiguration = (verify.run_configuration ??= {}) as Record<string, unknown>;
      const cacheConfiguration = {
        schema: "leveret.review-cache-run/v1",
        enabled: cache.enabled,
        root: "host LEVERET_DATA/cache/review-v1 (outside reviewed checkout)",
        incremental: boundary,
        artifacts: cache.decisions,
        optional_dependency_sandbox: "disabled",
      };
      runConfiguration.cache = cacheConfiguration;
      const suppliedTimings: Record<string, unknown> = runConfiguration.timings && typeof runConfiguration.timings === "object" && !Array.isArray(runConfiguration.timings)
        ? runConfiguration.timings as Record<string, unknown>
        : {};
      runConfiguration.timings = {
        preparation_ms: Math.max(0, modelStartedAt - preparationStartedAt),
        model_ms: typeof suppliedTimings.model_ms === "number" ? suppliedTimings.model_ms : modelDurationMs,
        verification_ms: typeof suppliedTimings.verification_ms === "number" ? suppliedTimings.verification_ms : null,
        publication_ms: null,
        wall_ms: null,
        summed_worker_compute_ms: typeof suppliedTimings.summed_worker_compute_ms === "number" ? suppliedTimings.summed_worker_compute_ms : null,
      };
      const resultKey = cache.key("final-result", base, job.headSha, {
        evidence_pack_sha256: evidencePackFile.sha256,
        guidance_sha256: guidanceFile.sha256,
        trusted_base: base,
        runner: runnerCommand,
        ...route,
        // the model the runner reports serving: a routed or failed-over one, or a harness default with its CLI
        model: typeof runConfiguration.model === "string" ? runConfiguration.model : route.model,
        // per-phase routes; a configuration without them keeps earlier keys
        ...(config.routing ? { routing: config.routing.sha256 } : {}),
        // the runner caps every route at the host's maximum effort; unset keeps earlier keys
        ...(env.LEVERET_MAX_EFFORT ? { max_effort: env.LEVERET_MAX_EFFORT } : {}),
        // A result reviewed with other web access is not this one; unset settings keep earlier keys.
        ...(env.LEVERET_WEB || env.LEVERET_WEB_AGENTS ? { web: runnerWeb(env) } : {}),
        system_prompt: JSON.parse(stableJson(runConfiguration.system_prompt ?? null)),
      }, boundary);
      const priorResult = await cache.get(resultKey);
      await audit?.record("repository", "cache_decision", priorResult.decision);
      if (priorResult.value) {
        await audit?.record("repository", "cache_decision", cache.fallback(resultKey, "prior result retained as data; prompts, policy, knowledge, and verdicts are reevaluated"));
      }
      cacheConfiguration.artifacts = cache.decisions;
      cache.stage(resultKey, verify);
      // a partial review is not the last completed one: the next review covers again all that changed since that one
      cacheCompletion = verify.not_checked ? undefined : {
        base,
        head: job.headSha,
        range: boundary.range ?? `${base}..${job.headSha}`,
        artifact_keys: {},
        findings: [...lifecycle.map((item) => ({ finding: item.finding, state: item.state })), ...carried],
        ...(change ? { change } : {}),
      };
      await audit?.writeResult(verify);
      const recordLeadPublication = async (published: boolean): Promise<void> => {
        const postWalk = verify.post_walk_leads;
        if (!postWalk) return;
        postWalk.accounting = markPostWalkLeadPublication(
          postWalk.accounting,
          publicationVerify.report.map((report) => report.id),
          published,
        );
        await audit?.record("result", "post_walk_publication_accounting", postWalk.accounting);
        await audit?.writeResult(verify);
      };

      active?.beginPublication();
      active?.stage("publish", { state: "running", counts: { in: publicationVerify.report.length } });
      const publicationStartedAt = performance.now();
      if (access) {
        await audit?.record("app", "publication_started", { repository: job.repo, pr: job.pr, head_sha: job.headSha, findings: publicationVerify.report.length, decisions: findingPublications });
        let reviewPublication: Awaited<ReturnType<typeof postReview>>;
        try {
          reviewPublication = await postReview(
            access,
            job.repo,
            job.pr,
            job.headSha,
            (inlinePosted) => renderWalkthrough(publicationVerify, scope, inlinePosted),
            renderInline(publicationVerify),
          );
        } catch (error) {
          await audit?.record("app", "publication_failed", { action: "review", error });
          await recordLeadPublication(false);
          active?.stage("publish", { details: [{ title: "Comments", items: [{ name: "review", state: "failed" }] }] });
          throw error;
        }
        posted.push({ name: "review", state: "posted", note: reviewPublication.inline ? `with ${publicationVerify.report.length} findings, inline where they can be` : "without inline comments: GitHub refused them" });
        if (ackId) {
          try {
            await updateComment(access, job.repo, ackId, doneMessage(publicationVerify));
            posted.push({ name: "acknowledgement comment", state: "updated", note: "the outcome" });
          } catch (error) {
            posted.push({ name: "acknowledgement comment", state: "failed" });
            await audit?.record("app", "publication_failed", { action: "ack-completion-edit", comment_id: ackId, error });
          }
        }
        // act on the verifier's resolutions: a short reply, leaving the thread open (resolving needs contents: write, #140)
        // a draft posts nothing but its pending review
        for (const reply of access.draft ? [] : threadReplies(verify.resolutions ?? [], prior, job.headSha)) {
          try {
            if (!reply.commentId) throw new Error("the thread's first comment has no id to reply to");
            await replyInThread(access, job.repo, job.pr, reply.commentId, reply.body);
            posted.push({ name: `reply in thread ${reply.threadId}`, state: "posted", note: reply.status });
            await audit?.record("app", "review_thread_verified", { thread_id: reply.threadId, comment_id: reply.commentId, status: reply.status, note: reply.body });
          } catch (err) {
            posted.push({ name: `reply in thread ${reply.threadId}`, state: "failed", note: reply.status });
            await audit?.record("app", "publication_failed", { action: "thread-verification-reply", thread_id: reply.threadId, error: err });
            log.warn("thread verification reply failed", { threadId: reply.threadId, err });
          }
        }
        log.info("review posted", {
          findings: publicationVerify.report.length,
          resolved: (verify.resolutions ?? []).filter((r) => r.status === "resolved").length,
        });
        if (reviewPublication.inlineFailure) {
          await audit?.record("app", "publication_failed", { action: "inline-review", retried_without_inline: true, error: reviewPublication.inlineFailure });
        }
        await audit?.record("app", "publication_completed", {
          repository: job.repo,
          pr: job.pr,
          review_id: reviewPublication.id,
          inline: reviewPublication.inline,
          inline_failure: reviewPublication.inlineFailure,
          ack_comment_id: ackId,
          findings: publicationVerify.report.length,
        });
      } else {
        const walkthrough = renderWalkthrough(publicationVerify, scope);
        log.info("review completed without GitHub publication", {
          findings: publicationVerify.report.length,
          walkthroughBytes: Buffer.byteLength(walkthrough),
          walkthroughSha256: createHash("sha256").update(walkthrough).digest("hex"),
        });
        await recordLeadPublication(false);
      }
      const timings = (runConfiguration.timings ?? {}) as Record<string, unknown>;
      timings.publication_ms = Math.max(0, performance.now() - publicationStartedAt);
      active?.stage("publish", { state: "done", ...(access ? { details: [{ title: "Comments", items: posted }] } : { note: "no GitHub access: nothing posted" }) });
      timings.wall_ms = Math.max(0, performance.now() - wallStartedAt);
      await audit?.record("result", "run_metrics", { timings, cache: runConfiguration.cache });
      await audit?.writeResult(verify);
    });
  } catch (err) {
    failure = err;
    const cancelled = active?.signal.aborted;
    if (cancelled) log.info("review cancelled by operator");
    else {
      active?.beginPublication();
      log.error("review job failed", { err });
    }
    // the crash report reaches the PR with the run id even when the ack never posted
    if (access && (!cancelled || ackId !== undefined)) {
      // the retry command needs the App's login; without it the notice still says how to retry
      const body = cancelled ? "🐇 **Review cancelled by the instance operator.**" : failMessage(err, runId,
        await access.botLogin().then((login) => `@${bare(login)}`, () => undefined), job.action === FULL_REVIEW_ACTION);
      const notice = cancelled ? "cancellation notice" : "failure notice";
      try {
        if (ackId) await updateComment(access, job.repo, ackId, body);
        else await postComment(access, job.repo, job.pr, body);
        posted.push({ name: notice, state: ackId ? "updated" : "posted", note: ackId ? "on the acknowledgement comment" : "a new comment" });
      } catch (publicationError) {
        posted.push({ name: notice, state: "failed" });
        await audit?.record("app", "publication_failed", { action: "failure-notice", error: publicationError }).catch(() => {});
      }
      active?.stage("publish", { state: posted.some((item) => item.state === "failed") ? "failed" : "done", details: [{ title: "Comments", items: posted }] });
    }
    throw err;
  } finally {
    const cleanup: Record<string, unknown> = {};
    if (active?.signal.aborted && runnerLaunched) {
      try {
        await removeOperatorContainers(resolveSandbox({ runtime: env.LEVERET_CONTAINER_RUNTIME }), active.id);
        cleanup.operator_containers = "removed";
      } catch (error) {
        cleanup.operator_containers = "failed";
        log.warn("cancelled runner container cleanup failed", { err: error });
      }
    }
    try {
      await trusted?.close();
      cleanup.trusted_state = trusted ? "closed" : "not-opened";
    } catch (error) {
      cleanup.trusted_state = "failed";
      cleanup.trusted_state_error = error;
    }
    // the operator's details view keeps the runner's last progress and output, which go with its folder
    await active?.settle().catch(() => {});
    for (const [name, path] of [["checkout", work], ["runner_work", runnerWork]] as const) {
      try {
        await rm(path, { recursive: true, force: true });
        cleanup[name] = "removed";
      } catch (error) {
        cleanup[name] = "failed";
        cleanup[`${name}_error`] = error;
      }
    }
    await audit?.record("lifecycle", "app_cleanup", cleanup);
    let finalized;
    try {
      finalized = await audit?.finalize(failure ? "failed" : "complete", failure);
    } catch (auditError) {
      if (audit?.config.failurePolicy === "fail") throw auditError;
      process.stdout.write(`${formatLine("error", "audit finalization failed; continuing by owner policy", bound, { err: auditError, completeness: "lost" })}\n`);
    }
    if (finalized) {
      process.stdout.write(`${formatLine("info", "audit finalized", bound, {
        status: finalized.status,
        runDir: finalized.runDir,
        archivePath: finalized.archive?.path,
        archiveSha256: finalized.archive?.sha256,
        archiveBytes: finalized.archive?.bytes,
        archiveMediaType: finalized.archive?.mediaType,
        degradation: finalized.degradation,
        completeness: finalized.completeness,
      })}\n`);
    }
    if (finalized?.status === "complete" && finalized.completeness === "complete" && cache?.enabled && cacheCompletion) {
      await cache.commitCompleted(cacheCompletion);
    } else {
      cache?.discard();
    }
  }
  return outcome;
}

/** Learns from the threads of one pull request replied to in the same two minutes: a round of replies shares one session. */
const ingest = gathered<{ repo: string; pr: number; access: GitHubAccess }>(2 * 60_000, async ({ repo, pr, access }) => {
  const bound = { component: "app", repo, pr };
  try {
    const counts = await ingestReplies({
      access, repo, pr, learnings: operatorLearnings,
      extract: async (input) => extractLearnings(input, await configuration.reload(), process.env, DATA_DIR),
    });
    process.stdout.write(`${formatLine(counts?.failed ? "warn" : "info", "replies read for learnings", bound, counts ?? { skipped: "the repository turned Leveret off" })}\n`);
  } catch (error) {
    process.stderr.write(`${formatLine("warn", "learning from replies failed", bound, { err: error })}\n`);
  }
});

/** A writer's reply on a finding: kept raw in the feed, then read for what it teaches. */
async function learnFeedJob(job: Extract<Job, { kind: "learn-feed" }>, access?: GitHubAccess): Promise<void> {
  // learnings come only from people with write access to the repository
  const writer = access ? await canWrite(access, job.repo, job.author).catch((error: unknown) => {
    process.stderr.write(`${formatLine("warn", "learning dropped: permission lookup failed", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
    return undefined;
  }) : undefined;
  if (writer === false) {
    process.stdout.write(`${formatLine("info", "learning ignored: no write access", { component: "app", repo: job.repo, pr: job.pr, author: job.author })}\n`);
  }
  if (!writer) return;
  // only a writer's reply is activity: an outsider's replies never hold a review back
  settler.note(prKey(job));
  await mkdir(DATA_DIR, { recursive: true });
  await appendFile(
    join(DATA_DIR, "learn-feed.jsonl"),
    `${JSON.stringify({ ...job, receivedAt: new Date().toISOString() })}\n`,
  );
  // a server without a runner has no model to read it with
  if (access && liveEnv().LEVERET_RUNNER) await ingest(prKey(job), { repo: job.repo, pr: job.pr, access });
}

/** One routed job's work; a review command becomes a review only when its author may ask. */
async function dispatch(job: Job, access?: GitHubAccess): Promise<void> {
  // a review command counts once it is one: a mention of another App or a reader's request is no activity
  if (job.kind === "review") settler.note(prKey(job));
  if (job.kind === "learn-feed") return learnFeedJob(job, access);
  if (job.kind === "pull-request-closed") return paused.resume(job);
  if (job.kind === "review") return trackReview(job, access);
  if (!access) return;
  const review = await reviewForCommand(job, access).catch((error: unknown) => {
    process.stderr.write(`${formatLine("warn", "review command failed", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
    return null;
  });
  if (!review) {
    // no comment body: a mention of another App, a user without write access, or a pull request closed without merging
    process.stdout.write(`${formatLine("info", "review command ignored", { component: "app", repo: job.repo, pr: job.pr, author: job.author, mention: job.mention })}\n`);
    return;
  }
  settler.note(prKey(job));
  await trackReview(review, access);
}

type Skip = NonNullable<ReturnType<typeof reviewSkip>>;

/** The note a skipped review leaves on the pull request, when its settings ask for one. */
async function announceSkip(job: Extract<Job, { kind: "review" }>, access: GitHubAccess | undefined, skip: Skip, audit?: AuditWriter): Promise<void> {
  if (!access || access.draft || skip.notice === "none") return;
  try {
    const mention = `@${bare(await access.botLogin())}`;
    const notice = skip.notice === "auto-off" ? autoOffMessage(mention) : skipMessage(skip.reason, mention);
    const commentId = await postComment(access, job.repo, job.pr, notice);
    await audit?.record("app", "publication_completed", { action: "skip-comment", comment_id: commentId });
  } catch (error) {
    await audit?.record("app", "publication_failed", { action: "skip-comment", error });
  }
}

/** The trusted base's own `.leveret.yml` turns this review down, read through the API without a clone; null when
 * it reviews, or when the settings could not be read (the review then reads them from its clone). */
async function settingsSkip(job: Extract<Job, { kind: "review" }>, access: GitHubAccess): Promise<Skip | null> {
  try {
    const raw = await fileAtCommit(access, job.repo, job.baseSha, ".leveret.yml");
    return reviewSkip(parseProfile(raw ?? "").review, job.action, job.title);
  } catch (error) {
    process.stderr.write(`${formatLine("warn", "could not read the repository's settings ahead of the review", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
    return null;
  }
}

/** One review request, from its arrival to its review. */
async function trackReview(job: Extract<Job, { kind: "review" }>, access?: GitHubAccess): Promise<void> {
  const active = operatorActivity.start(job, access ? async () => {
    const retry = await reviewForRetry(job, access);
    if (!retry) return false;
    if (!enqueue) throw new Error("the server is still starting");
    await enqueue(retry, access);
    return true;
  } : undefined);
  // registered on arrival: the reads below finish in any order, and arrival decides which request goes ahead
  const ticket = job.event === "operator" ? undefined : settler.enter(prKey(job), isManualReview(job.action), job.action === FULL_REVIEW_ACTION);
  let outcome: ReviewOutcome = "failed";
  let reviewed = job;
  const skipBecause = (reason: string): void => {
    outcome = "skipped";
    active.skipBecause(reason);
  };
  // the server's own switch, read as the request arrives and again once it settled: an edit applies to what still waits
  const serverOff = async (): Promise<boolean> => {
    if (isManualReview(job.action) || (await configuration.reload()).autoReview) return false;
    active.beginPublication();
    process.stdout.write(`${formatLine("info", "automatic review skipped by server configuration", { component: "app", repo: job.repo, pr: job.pr, action: job.action })}\n`);
    skipBecause("automatic reviews are off in the server configuration");
    return true;
  };
  try {
    // a review the settings turn down is skipped at once: the quiet period only debounces reviews that run. The
    // server's own switch is a local read, so it decides first and the repository's file is not fetched
    if (await serverOff()) return;
    const skip = access ? await settingsSkip(job, access) : null;
    active.signal.throwIfAborted();
    if (skip) {
      skipBecause(skip.reason);
      active.beginPublication();
      process.stdout.write(`${formatLine("info", "review skipped by the repository's configuration", { component: "app", repo: job.repo, pr: job.pr, reason: skip.reason })}\n`);
      await announceSkip(job, access, skip);
      return;
    }
    // seen at once, reviewed once the pull request settles; a repository whose settings turn the review down hears nothing
    if (access && job.event === "issue_comment" && job.commentId) {
      await reactToComment(access, job.repo, job.commentId).catch((error: unknown) =>
        process.stderr.write(`${formatLine("warn", "review command reaction failed", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`));
    }
    const manual = isManualReview(job.action);
    // a push while a review of the pull request runs is active development, whether or not that review ends
    // before this request settles
    if (!manual) {
      const early = await automaticHeld(job, access);
      if (early) return skipBecause(early);
    }
    // a manual request that finds a review running waits for it at once: its quiet period would let that review end
    // unseen, and an unchanged head then be reviewed again
    const busy = manual && (reviewing.has(prKey(job)) || await peerReview(job) !== undefined);
    if (busy && ticket) settler.leave(ticket, true);
    const settled = busy ? job : await settle(job, access, active.signal, ticket);
    if (typeof settled === "string") return skipBecause(settled);
    if (await serverOff()) return;
    reviewed = settled;
    const key = prKey(reviewed);
    // this request, once it waits for the running review: the manual requests made meanwhile join it
    let queued: { full: boolean } | undefined;
    // this request's turn, once it took it, and how it ends for the requests that wait for it
    let mine: Turn | undefined;
    let finished: (end: Finished) => void = () => {};
    const take = (): Turn => {
      const ended = new Promise<Finished>((resolve) => { finished = resolve; });
      mine = { head: reviewed.headSha, end: (signal) => until(ended, signal) };
      reviewing.set(key, mine);
      return mine;
    };
    const release = (): void => {
      if (!mine) return;
      if (reviewing.get(key) === mine) reviewing.delete(key);
      mine = undefined;
      finished({ head: reviewed.headSha, outcome });
    };
    try {
      for (;;) {
        if (!mine) {
          if (!manual) {
            const held = await automaticHeld(reviewed, access);
            if (held) return skipBecause(held);
          }
          const running = reviewing.get(key) ?? await peerReview(reviewed);
          if (running) {
            if (!manual) continue;
            const waiter = waiting.get(key);
            if (waiter && waiter !== queued) {
              waiter.full ||= queued?.full || reviewed.action === FULL_REVIEW_ACTION;
              return skipBecause("queued with the request that waits for the running review of this pull request");
            }
            // registered before the notice is posted, so a request made meanwhile joins it
            const first = !queued;
            queued ??= { full: reviewed.action === FULL_REVIEW_ACTION };
            waiting.set(key, queued);
            if (first && access) await notify(reviewed, access, async () => QUEUED_MESSAGE);
            const after = await running.end(active.signal);
            // the requests made from here on queue behind this one
            waiting.delete(key);
            // another request of this instance took the turn as that review ended
            if (reviewing.has(key)) continue;
            // the turn is this request's while it reads the pull request again: a request made meanwhile waits for it
            const turn = take();
            if (access) {
              const current = await waitedFor(reviewed, access, queued.full, after);
              // shortcut: a relay token past its hour reads nothing either, so its request ends here, as a resumed relay job does
              if (!current) return skipBecause("the pull request closed, or could not be read, while its review waited");
              reviewed = current;
              turn.head = reviewed.headSha;
            }
          } else {
            // another request of this instance took the turn during the lookups
            if (reviewing.has(key)) continue;
            take();
          }
        }
        active.review(reviewed.headSha);
        // a peer that took the turn in the same moment: both step back (shortcut: then neither reviews; a manual
        // request waits for the other and runs, an automatic one pauses; it takes two instances deciding on one
        // pull request within the same milliseconds of a deploy)
        if (await peerReview(reviewed)) {
          active.review(null);
          release();
          continue;
        }
        // checked as the turn is taken: the person may have submitted their draft while this request waited
        if (access?.draft && await pendingReview(access, reviewed.repo, reviewed.pr)) {
          return skipBecause(`@${await access.botLogin()} has a pending review on this pull request, and GitHub allows one: submit or delete it, then push or ask with @${await access.botLogin()} review or the review_pull_request tool`);
        }
        // a request someone made lifts the pause
        if (manual) await paused.resume(reviewed);
        outcome = await reviewJob(reviewed, access, active);
        return;
      }
    } finally {
      release();
      if (queued && waiting.get(key) === queued) waiting.delete(key);
    }
  } finally {
    // a no-op once the ticket's wait has ended; else it never waited its turn out, and hands it on
    if (ticket) settler.leave(ticket, true);
    active.finish(active.signal.aborted ? "cancelled" : outcome);
  }
}

type ReviewJob = Extract<Job, { kind: "review" }>;
/** How the review a request waited for ended, when it ran on this instance. */
type Finished = { head: string; outcome: ReviewOutcome } | undefined;
/** The review that holds a pull request's turn: the head it reviews, and its end. */
interface Turn { head: string; end(signal: AbortSignal): Promise<Finished> }
// one review of a pull request at a time: the reviews this instance runs, and the manual request that waits for each
const reviewing = new Map<string, Turn>();
const waiting = new Map<string, { full: boolean }>();
const paused = new PausedPullRequests(join(DATA_DIR, "paused"));
// a blue/green peer's reviews, read from its instance API; `instance` is this server's own
const instances = new Instances(instanceSocketDir(DATA_DIR));
let instance = "";

const until = <T>(promise: Promise<T>, signal: AbortSignal): Promise<T> => Promise.race([promise, new Promise<never>((_resolve, reject) => {
  signal.throwIfAborted();
  signal.addEventListener("abort", () => reject(signal.reason), { once: true });
})]);

const running = (review: { status: string }): boolean => review.status === "running" || review.status === "cancelling";

/** The review of the pull request a blue/green peer runs. A server older than the `reviewing` field counts each of
 * its unfinished requests as one, and a peer that does not answer counts as reviewing it: two reviews never run
 * together. Its end gives how the review ended, as this instance's own reviews do. */
async function peerReview(job: { repo: string; pr: number }): Promise<Turn | undefined> {
  const reviews = await instances.list(true).catch((error: unknown) => {
    process.stderr.write(`${formatLine("warn", "a blue/green peer did not answer: its reviews count as running", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
    return undefined;
  });
  const found = reviews ? reviews.find((review) => review.instance !== instance && prKey(review) === prKey(job) && running(review) && review.reviewing !== null)
    : { id: "", headSha: "", reviewing: undefined };
  if (!found) return undefined;
  return { head: found.reviewing ?? found.headSha, end: async (signal) => {
    do await delay(15_000, undefined, { signal }); while (await peerReview(job));
    const last = (await instances.list().catch(() => [])).find((review) => review.id === found.id);
    return last && !running(last)
      ? { head: last.reviewing ?? last.headSha, outcome: last.status as ReviewOutcome } : undefined;
  } };
}

/** Why an automatic request does not run: its pull request is paused, or another review of it runs, which pauses it,
 * with one notice. */
async function automaticHeld(job: ReviewJob, access: GitHubAccess | undefined): Promise<string | null> {
  if (await paused.paused(job)) return "follow-up reviews of this pull request are paused";
  const running = reviewing.get(prKey(job)) ?? await peerReview(job);
  if (!running) return null;
  // a redelivery, or a draft marked ready: nothing changed while the review ran
  if (running.head === job.headSha) return "a review of this head is running";
  if (await paused.pause(job) && access) await notify(job, access, async () => pausedMessage(`@${bare(await access.botLogin())}`));
  return "another review of this pull request is running: follow-up reviews are paused";
}

/** The waited-for request, on the pull request's newest head, incremental from the review it waited for: a full one
 * stays full unless that review succeeded on this same head. Null when the pull request closed or cannot be read. */
async function waitedFor(job: ReviewJob, access: GitHubAccess, full: boolean, after: Finished): Promise<ReviewJob | null> {
  return reviewForRetry(job, access, { ...job, action: (head) => !full ? job.action
    : after?.outcome === "succeeded" && after.head === head ? REVIEW_COMMAND_ACTION : FULL_REVIEW_ACTION });
}

/** Posts a notice; a failure loses the comment, never the request's decision. */
async function notify(job: ReviewJob, access: GitHubAccess, body: () => Promise<string>): Promise<void> {
  try {
    await postComment(access, job.repo, job.pr, await body());
  } catch (error) {
    process.stderr.write(`${formatLine("warn", "notice publication failed", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
  }
}

const settler = new Settler();
const prKey = ({ repo, pr }: { repo: string; pr: number }): string => `${repo.toLowerCase()}#${pr}`;

/** Waits until the pull request has been quiet for `review.settle`, then returns the review to run, or why it does
 * not run: another request reviews the pull request instead, or it has closed. An operator retry starts at once. */
async function settle(job: Extract<Job, { kind: "review" }>, access: GitHubAccess | undefined, signal: AbortSignal, ticket?: SettleTicket): Promise<Extract<Job, { kind: "review" }> | string> {
  const asked = isManualReview(job.action);
  if (!ticket) return job;
  const configured = Number(liveEnv().LEVERET_SETTLE_MS);
  const quietMs = Number.isFinite(configured) && configured >= 0 && liveEnv().LEVERET_SETTLE_MS !== undefined ? configured : 2 * 60_000;
  if (!await settler.wait(ticket, quietMs, signal)) return "another request reviews this pull request";
  if (!access || quietMs === 0) return job;
  try {
    const current = await reviewForRetry(job, access, job);
    if (!current) return "the pull request is closed or no longer reachable";
    // the same head, read again: a pull request retargeted meanwhile is reviewed against its new base
    if (current.headSha === job.headSha) return current;
    // a newer push has its own automatic request (perhaps on another instance); a request someone asked for follows the head
    return asked ? current : "a newer push has its own review";
  } catch (error) {
    process.stderr.write(`${formatLine("warn", "could not read the settled pull request; reviewing the requested head", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
    return job;
  }
}

/** where GitHub delivers webhooks: tunnel/smee channel, or the request host */
function hookUrl(req: IncomingMessage, port: number): string {
  return liveEnv().LEVERET_PUBLIC_URL ?? `http://${req.headers.host ?? `127.0.0.1:${port}`}`;
}

/** where the browser returns after App creation: the host it is already on */
function redirectBase(req: IncomingMessage, port: number): string {
  return `http://${req.headers.host ?? `127.0.0.1:${port}`}`;
}

/** The brand assets, served so the setup pages have a logo and the user has an
 * avatar file to upload. Whitelisted by name: this server sits on a public tunnel. */
const ASSETS: Record<string, string> = {
  "/assets/logo.svg": "image/svg+xml",
  "/assets/logo.png": "image/png",
};

function html(res: ServerResponse, code: number, body: string): void {
  res.writeHead(code, { "content-type": "text/html; charset=utf-8" }).end(body);
}

export async function main(): Promise<void> {
  // a configuration file that does not load refuses to start; later edits reload at each review and on SIGHUP
  await configuration.start();
  const env = liveEnv();
  bound = { port: listenPort(env), runtime: env.LEVERET_CONTAINER_RUNTIME };
  // PORT is often the platform's to set (systemd, container hosts), so it is not one to move
  const fromEnvironment = CONFIG_VARIABLES.filter((name) => name !== "PORT" && process.env[name] !== undefined);
  if (fromEnvironment.length > 0) process.stdout.write(`${formatLine("warn", "settings come from the environment; move them to the configuration file", { component: "app", path: CONFIG_PATH, variables: fromEnvironment })}\n`);
  // SIGTERM drains, SIGHUP reloads and resumes: none of that may remove the containers of a running review
  ownSignals("SIGTERM", "SIGHUP");
  process.on("SIGHUP", () => { void configuration.reload(); });
  // reviews still run without them, degraded; each review records the gap too
  const missing = await missingHostCommands();
  if (missing.length > 0) process.stdout.write(`${formatLine("error", "host commands missing; install them", { component: "app", commands: missing })}\n`);
  // local mode: one GitHub account's token, read at startup, stands in for the App and the relay
  const local = configuration.current.local;
  const localGitHub = local ? await localAccess(local, process.env) : undefined;
  const localLogin = localGitHub ? await localGitHub.botLogin() : undefined;
  // the repositories and the interval are read again at each poll; the account and publication take a restart
  const live = () => configuration.current.local ?? local!;
  let creds = local ? null : await loadCredentials(DATA_DIR, process.env);
  // an App set up in this data directory takes no webhooks here: say so, rather than leave its pull requests unreviewed
  if (local && await loadCredentials(DATA_DIR, process.env).catch(() => null)) process.stdout.write(`${formatLine("warn", "local mode ignores the GitHub App set up in this data directory: its webhooks are refused", { component: "app", data: DATA_DIR })}\n`);
  const relayConfig = local ? null : relayConfigFromEnv(process.env);
  const port = bound.port;
  instance = String(port);
  // state token -> the org the setup page was opened for (undefined = personal
  // account); the callback needs it to link at the right App settings page
  const setupStates = new Map<string, string | undefined>();
  // the token each relayed job's access runs on: its operator retry is journaled with it, App credentials or not
  const relayTokens = new WeakMap<GitHubAccess, string>();
  /** A relay delivery runs on the installation token it came with; a direct one on the App's own. */
  const accessFor = (job: Job, token?: string): GitHubAccess | undefined => {
    if (localGitHub) return localGitHub;
    if (token) {
      const relayed = tokenAccess(token, process.env.LEVERET_RELAY_BOT_LOGIN ?? "leveret-dev[bot]");
      relayTokens.set(relayed, token);
      return relayed;
    }
    if (creds && job.installationId) return appAccess(makeApp({ appId: creds.appId, privateKey: creds.privateKey }), job.installationId);
    return undefined;
  };
  // each server keeps its own journal: blue/green peers share the data directory (docs/app.md)
  // local mode keeps its own: a job the App or a relay accepted must not resume as the person's account
  const queue = jobQueue(join(DATA_DIR, "jobs", localGitHub ? `local-${port}` : String(port)), ({ job, token }) => dispatch(job, accessFor(job, token)));
  // a relayed review's retry runs on the token the original delivery brought: a server's own App credentials are
  // another App, not installed where the relay's is
  enqueue = async (job, access) => queue.accept(job, relayTokens.get(access));
  // a gone process's leftovers: its containers go before its unfinished jobs run again
  const resumeJournal = async (): Promise<void> => {
    try {
      const removed = await removeLeftoverContainers(resolveSandbox({ runtime: env.LEVERET_CONTAINER_RUNTIME }));
      if (removed.length > 0) process.stdout.write(`${formatLine("info", "leftover containers removed", { component: "app", containers: removed })}\n`);
    } catch (error) {
      process.stderr.write(`${formatLine("warn", "leftover container cleanup failed", { component: "app" }, { err: error })}\n`);
    }
    const resumed = await queue.resume();
    if (resumed > 0) process.stdout.write(`${formatLine("info", "unfinished jobs resumed", { component: "app", jobs: resumed })}\n`);
  };
  // SIGHUP also runs the jobs a stopped blue/green peer moved into this server's journal, after removing its containers
  process.on("SIGHUP", () => {
    resumeJournal().catch((error: unknown) => process.stderr.write(`${formatLine("warn", "journal resume failed", { component: "app" }, { err: error })}\n`));
  });
  const accept = (res: ServerResponse, job: Job | null, token?: string): void => { void acknowledge(queue, res, job, token); };

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");

    // local mode takes no webhooks: its MCP endpoint for this machine's agents, and a status page
    if (localGitHub) {
      if (url.pathname === "/mcp") {
        handleLocalMcp({
          repositories: () => live().repositories.map((entry) => entry.repo),
          review: async (repo, pr, full) => {
            const job = await requestedReview(localGitHub, repo, pr, full);
            await queue.accept(job);
            return { headSha: job.headSha };
          },
          reviews: () => operatorActivity.list(),
        }, port, req, res).catch((error: unknown) => {
          process.stderr.write(`${formatLine("warn", "local MCP request failed", { component: "app" }, { err: error })}\n`);
          if (!res.headersSent) res.writeHead(500).end();
        });
        return;
      }
      // what a DNS-rebinding page could read: this machine's names only, and only the status page
      if (!localHosts(port).includes(req.headers.host ?? "") || url.pathname !== "/") {
        res.writeHead(404).end();
        return;
      }
      const watched = live().repositories.length;
      html(res, req.method === "GET" ? 200 : 404, page("Leveret", `<p class="card">Running locally as @${localLogin}, reading ${watched} ${watched === 1 ? "repository" : "repositories"}. Agents on this machine reach its MCP server at <code>http://127.0.0.1:${port}/mcp</code>.</p>`));
      return;
    }

    if (req.method === "GET" && ASSETS[url.pathname]) {
      readFile(new URL(`../..${url.pathname}`, import.meta.url))
        .then((buf) => res.writeHead(200, { "content-type": ASSETS[url.pathname]! }).end(buf))
        .catch(() => res.writeHead(404).end());
      return;
    }

    if (req.method === "GET" && url.pathname === "/.well-known/leveret") {
      const repository = url.searchParams.get("repo") ?? "";
      const installationId = url.searchParams.get("iid") ?? "";
      res.writeHead(relayConfig && relayChallengeAllowed(repository, installationId, relayConfig) ? 204 : 404).end();
      return;
    }

    if (req.method === "GET" && url.pathname === "/setup") {
      if (creds) {
        html(res, 200, renderConfiguredPage(DATA_DIR));
        return;
      }
      const state = randomBytes(16).toString("hex");
      const org = url.searchParams.get("org") ?? undefined;
      setupStates.set(state, org);
      html(res, 200, renderSetupPage(hookUrl(req, port), redirectBase(req, port), state, org, {
        publicUrlConfigured: Boolean(liveEnv().LEVERET_PUBLIC_URL),
        restartCommand: restartCommand(process.env, process.argv),
      }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/setup/callback") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      if (!code || !state || !setupStates.has(state)) {
        html(res, 400, page("Leveret setup", '<p class="card err">Invalid or expired setup state — start again at <a href="/setup">/setup</a>.</p>'));
        return;
      }
      const org = setupStates.get(state);
      setupStates.delete(state);
      convertManifestCode(code)
        .then(async (c) => {
          await saveCredentials(DATA_DIR, c);
          creds = await loadCredentials(DATA_DIR, process.env);
          html(res, 200, renderCallbackPage(c.htmlUrl, org));
        })
        .catch((err) =>
          html(res, 500, page("Leveret setup", `<p class="card err">Setup failed: ${String(err)}</p>`)),
        );
      return;
    }

    if (req.method !== "POST") {
      html(
        res,
        creds || relayConfig ? 200 : 503,
        page(
          "Leveret",
          creds || relayConfig
            ? '<p class="card">Running — listening for GitHub webhooks.</p>'
            : '<p class="card">Not configured yet. <a href="/setup">Create your GitHub App</a> to get started.</p>',
        ),
      );
      return;
    }

    if (req.headers["x-leveret-signature"]) {
      if (!relayConfig) {
        res.writeHead(503).end();
        return;
      }
      void readCappedBody(req).then((body) => {
        if (body === null) {
          res.writeHead(413).end();
          return;
        }
        const verified = verifyRelayDelivery(req.headers, Buffer.from(body), relayConfig);
        if (!verified) {
          res.writeHead(401).end();
          return;
        }
        let job: Job | null = null;
        try {
          const payload = JSON.parse(body) as { repository?: { full_name?: string }; installation?: { id?: number } };
          if (payload.repository?.full_name !== verified.repository || payload.installation?.id !== verified.installationId) {
            throw new Error("signed relay fields do not match payload");
          }
          job = routeEvent(verified.event, payload as never, verified.delivery);
        } catch {
          res.writeHead(400).end();
          return;
        }
        accept(res, job, verified.token);
      });
      return;
    }

    // this endpoint is public: refuse on headers alone before buffering anything
    const reject = preBodyReject(req.headers);
    if (reject) {
      res.writeHead(reject).end();
      return;
    }
    if (!creds) {
      res.writeHead(503).end();
      return;
    }
    const webhookSecret = creds.webhookSecret;
    void readCappedBody(req).then((body) => {
      if (body === null) {
        res.writeHead(413).end();
        return;
      }
      if (!verifySignature(webhookSecret, body, req.headers["x-hub-signature-256"] as string | undefined)) {
        res.writeHead(401).end();
        return;
      }
      const event = req.headers["x-github-event"] as string;
      let job: Job | null = null;
      try {
        const delivery = req.headers["x-github-delivery"];
        job = routeEvent(event, JSON.parse(body), Array.isArray(delivery) ? delivery[0] : delivery);
      } catch {
        /* unparseable payload: acknowledge and ignore */
      }
      accept(res, job);
    });
  });
  // Harness updates on LEVERET_<HARNESS>_AUTOUPDATE (hourly or daily); a bad value refuses to start.
  const autoupdate = autoupdateSettings(env);
  // A bad LEVERET_<HARNESS>_TELEMETRY refuses to start, not at the first review.
  for (const harness of HARNESS_IDS) harnessTelemetry(harness, process.env);
  if (Object.values(autoupdate).some((setting) => setting !== "never")) {
    const runtime = resolveSandbox({ runtime: env.LEVERET_CONTAINER_RUNTIME });
    scheduleUpdates(runtime, autoupdate, (harness, error) => process.stderr.write(`${formatLine("warn", "harness update failed", { component: "app", harness, error: error.message })}\n`));
  }
  // a stop lets running reviews finish, resumed ones included; deliveries still arrive and wait in the journal
  // for the next process. A second SIGTERM stops at once, removing this process's own containers on the way out.
  let stopping = false;
  let stopPolling = (): void => {};
  process.on("SIGTERM", () => {
    if (stopping) process.exit(143);
    stopping = true;
    stopPolling();
    process.stdout.write(`${formatLine("info", "draining: running jobs finish, new ones wait in the journal", { component: "app" })}\n`);
    void shutdown(queue, server).then(() => {
      process.stdout.write(`${formatLine("info", "drained; exiting", { component: "app" })}\n`);
      process.exit(0);
    });
  });
  // finished reviews, every instance's, outlive a restart or a handover
  await operatorActivity.remember(new ReviewHistory(join(DATA_DIR, "review-history"), String(port), () => configuration.current.historyDays)).catch((error: unknown) =>
    process.stderr.write(`${formatLine("error", "review history unavailable; the dashboard shows this instance's reviews only", { component: "app" }, { err: error })}\n`));
  // the dashboard's way in, and the one a blue/green peer sees this server's reviews by: a server its peer cannot see
  // could review a pull request the peer reviews too, so one that cannot listen (a path past 107 bytes) does not start
  const socket = await listenForInstance(DATA_DIR, port, operatorActivity);
  process.stdout.write(`${formatLine("info", "instance API listening", { component: "app", socket })}\n`);
  await resumeJournal();
  if (stopping) return;
  if (localGitHub) {
    stopPolling = startPolling({
      access: localGitHub,
      // nothing else reloads the file while the repositories are quiet
      config: async () => (await configuration.reload()).local ?? local!,
      intervalMs: () => parseDuration(live().poll ?? "60s") ?? 60_000,
      statePath: join(DATA_DIR, "local", "state.json"),
      accept: (job) => queue.accept(job),
      warn: (message, fields) => process.stderr.write(`${formatLine("warn", message, { component: "app" }, fields)}\n`),
    });
  }
  // local mode answers this machine only: its MCP endpoint starts reviews on the account
  server.listen(port, localGitHub ? "127.0.0.1" : undefined, () => {
    process.stdout.write(`${formatLine("info", "server listening", {
      component: "app",
      port,
      configured: Boolean(creds || relayConfig || localGitHub),
      config: { path: CONFIG_PATH, sha256: configuration.current.sha256 },
      mode: localGitHub ? "local" : creds ? "github-app" : relayConfig ? "relay" : "setup",
      ...(localLogin ? { account: localLogin, publish: local?.publish ?? "comment" } : {}),
    })}\n`);
  });
}

main().catch((err) => {
  process.stderr.write(`${formatLine("error", "server failed", { component: "app" }, { err })}\n`);
  process.exit(1);
});
