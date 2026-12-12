/**
 * Client-side script for Leveret's operator dashboard.
 *
 * Security invariants:
 * - Zero unsafe HTML injection APIs anywhere. Every untrusted value is rendered via
 *   `textContent`, `createElement`, `createTextNode`, `setAttribute` (never `style`), or `dataset`.
 * - External links are fixed to `https://github.com/` with encoded path segments.
 * - The operator token is sent only in POST /api/session and cleared immediately;
 *   subsequent requests rely on the HttpOnly session cookie and x-leveret-session: 1.
 * - No closures or maps hold references to replaced DOM nodes.
 */
export function operatorScript(): string {
  return String.raw`
  const byId = (id) => document.getElementById(id);

  let loadedRepo = "", etag = "", activityError = "", savedText = "";
  let editorGeneration = 0;
  let refreshGeneration = 0;
  let loginGeneration = 0;
  let isSignedIn = false;
  let signingOut = false;
  let refreshTimer;

  let openReviewId = "";
  let detailsGeneration = 0;
  // each details load supersedes the ones before it: one load renders and owns the timer at a time
  let detailsLoad = 0;
  let detailsTimer;
  let currentDetails = null;
  let selectedNodeKey = "";
  let focusedContainerName = "";
  let inspectorOpenerKey = "";
  let pendingScrollToSelected = false;
  let detailsAutoScrolled = false;
  let themeMode = "auto";
  // Per-review caches and UI expansion state: cleared in resetDetailsState() when leaving a review or signing out.
  let entryCache = new Map();
  let expandedEntries = new Set();
  let sessionCache = new Map();
  let sessionEpoch = 0;
  let openInputsSteps = new Set();
  let openOutputSteps = new Set();
  let closedOutputSteps = new Set();
  let rawOutputKeys = new Set();
  let openStageContainers = new Set();

  const isActive = (run) => run && (run.status === "running" || run.status === "cancelling");
  const repoPath = (repo) => String(repo ?? "").split("/").map(encodeURIComponent).join("/");

  function timeoutSignal(ms) {
    return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(ms)
      : undefined;
  }

  // The token travels only to open a session; after that the HttpOnly session cookie, which no script can read, does.
  async function api(path, options = {}) {
    const attempt = loginGeneration;
    const response = await fetch(path, {
      ...options,
      headers: { "x-leveret-session": "1", ...options.headers },
    });
    if (!response.ok) {
      // a session ended: the sign-in form, unless a sign-in since this request opened a new one
      if (response.status === 401 && attempt === loginGeneration) signedOut();
      const body = await response.json().catch(() => ({}));
      const err = new Error(body.error || "Request failed");
      err.status = response.status;
      throw err;
    }
    return response;
  }

  function setLoginStatus(message, tone) {
    const el = byId("login-status");
    el.textContent = message;
    if (tone) el.dataset.tone = tone;
    else delete el.dataset.tone;
  }

  function hasUnsavedLearnings() {
    const field = byId("learnings");
    return !field.disabled && field.value !== savedText;
  }

  function resetDetailsState() {
    detailsGeneration++;
    stopDetailsPolling();
    openReviewId = "";
    currentDetails = null;
    selectedNodeKey = "";
    focusedContainerName = "";
    inspectorOpenerKey = "";
    pendingScrollToSelected = false;
    detailsAutoScrolled = false;
    entryCache = new Map();
    expandedEntries = new Set();
    sessionCache = new Map();
    openInputsSteps = new Set();
    openOutputSteps = new Set();
    closedOutputSteps = new Set();
    rawOutputKeys = new Set();
    openStageContainers = new Set();
  }

  function signedIn() {
    isSignedIn = true;
    setLoginStatus("");
    byId("sign-in").hidden = true;
    const loginWrap = byId("login-wrap");
    if (loginWrap) loginWrap.hidden = true;
    byId("sync-meta").hidden = false;
    byId("sign-out").hidden = false;
    if (!openReviewId) byId("dashboard").hidden = false;
    if (typeof clearTimeout === "function") clearTimeout(refreshTimer);
    if (typeof setTimeout === "function") refreshTimer = setTimeout(follow, 3000);
    if (!openReviewId) {
      const initialReviewId = readHashReviewId();
      if (initialReviewId) void openDetails(initialReviewId);
    }
  }

  // Live details polling stops; unsaved learnings stay for the next sign-in (only the Sign out button discards them).
  function signedOut() {
    const wasSignedIn = isSignedIn;
    isSignedIn = false;
    refreshGeneration++;
    if (typeof clearTimeout === "function") clearTimeout(refreshTimer);
    resetDetailsState();
    // nothing of the ended session stays on the page, to reappear under a later error
    renderActive([]);
    renderRecent([]);
    byId("pipeline-graph").replaceChildren();
    byId("details-containers").replaceChildren();
    byId("node-panel").replaceChildren();
    byId("dashboard").hidden = true;
    byId("details").hidden = true;
    byId("back-to-list").hidden = true;
    byId("sync-meta").hidden = true;
    byId("sign-out").hidden = true;
    const loginWrap = byId("login-wrap");
    if (loginWrap) loginWrap.hidden = false;
    byId("sign-in").hidden = false;
    if (wasSignedIn && !signingOut) {
      setLoginStatus(
        hasUnsavedLearnings()
          ? "Your session ended. Sign in again to continue — your unsaved learnings are still here."
          : "Your session ended. Sign in again to continue.",
        "notice",
      );
    } else if (signingOut) {
      setLoginStatus("");
    }
    byId("token").focus?.();
  }

  // The session may be fine while the instances are not: show the dashboard with the error, and keep polling.
  function showUnavailable(error) {
    signedIn();
    byId("activity-status").textContent = error.message;
    updateSyncMeta(false, error.message);
  }

  function formatDuration(ms) {
    if (ms === undefined || ms === null || !Number.isFinite(Number(ms))) return "—";
    const total = Math.max(0, Math.floor(Number(ms) / 1000));
    if (total < 60) return total + "s";
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return hours > 0 ? hours + "h " + minutes + "m" : minutes + "m " + (total % 60) + "s";
  }

  function formatDetailDuration(ms) {
    if (ms === undefined || ms === null || !Number.isFinite(Number(ms))) return "";
    const n = Math.max(0, Number(ms));
    if (n < 1000) return Math.round(n) + "ms";
    if (n < 60_000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "s";
    return formatDuration(n);
  }

  function formatRoute(route) {
    if (!route || !route.harness) return "";
    const parts = [String(route.harness), route.model ? String(route.model) : "default model"];
    if (route.effort && route.effectiveEffort && route.effectiveEffort !== route.effort) {
      parts.push(String(route.effort) + " → " + String(route.effectiveEffort));
    } else if (route.effectiveEffort || route.effort) {
      parts.push(String(route.effectiveEffort || route.effort));
    }
    return parts.join(" · ");
  }

  function tryPrettyJson(text) {
    const trimmed = String(text ?? "").trim();
    if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return null;
    try {
      const parsed = JSON.parse(trimmed);
      // only JSON that reads back as written: a number past double precision or a repeated key stays as it came
      const compact = trimmed.replace(/("(?:[^"\\]|\\.)*")|\s+/g, "$1");
      if (parsed && typeof parsed === "object" && JSON.stringify(parsed) === compact) return JSON.stringify(parsed, null, 2);
    } catch {
      // plain text
    }
    return null;
  }

  function formatEntryText(text, kind) {
    const raw = String(text ?? "");
    const direct = tryPrettyJson(raw);
    if (direct !== null) return { text: direct, isJson: true };
    if (kind === "tool") {
      const trimmed = raw.trim();
      const openIdx = trimmed.indexOf("(");
      if (openIdx > 0 && trimmed.endsWith(")")) {
        const fnName = trimmed.slice(0, openIdx);
        const inner = trimmed.slice(openIdx + 1, -1);
        if (fnName && !fnName.includes("\n")) {
          const prettyInner = tryPrettyJson(inner);
          if (prettyInner !== null) return { text: fnName + "(" + prettyInner + ")", isJson: true };
        }
      }
    }
    return { text: raw, isJson: false };
  }

  function formatJsonValue(value) {
    if (typeof value === "string") return tryPrettyJson(value) ?? value;
    try {
      return JSON.stringify(value, null, 2) ?? "null";
    } catch {
      return String(value ?? "");
    }
  }

  function formatNumber(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return "0";
    return num.toLocaleString();
  }

  function formatCompactNumber(n) {
    const num = Number(n) || 0;
    if (num >= 1_000_000) return (num / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
    if (num >= 1_000) return (num / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
    return String(num);
  }

  function totalTokensCount(t) {
    if (!t) return 0;
    return (Number(t.input) || 0) + (Number(t.cacheRead) || 0) + (Number(t.cacheWrite) || 0) + (Number(t.output) || 0);
  }

  function formatTotalsTokensCompact(totals) {
    if (!totals) return "";
    const total = totalTokensCount(totals);
    if (!total) return "";
    return formatCompactNumber(total) + " tok";
  }

  function formatOutputTokens(output, reasoning) {
    const base = formatNumber(output);
    if (Number(reasoning) > 0) {
      return base + " (" + formatNumber(reasoning) + " reasoning)";
    }
    return base;
  }

  function formatUsd(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return "";
    if (n === 0) return "$0.00";
    if (Math.abs(n) < 0.01) return "$" + n.toFixed(4);
    return "$" + n.toFixed(2);
  }

  function formatCost(cost) {
    if (!cost || cost.min === undefined || cost.min === null || cost.max === undefined || cost.max === null) return "";
    const min = Number(cost.min);
    const max = Number(cost.max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return "";
    if (Math.abs(max - min) < 1e-9) return formatUsd(min);
    return formatUsd(min) + "–" + formatUsd(max);
  }

  function formatTotalsCost(totals) {
    if (!totals) return "";
    const unpriced = Array.isArray(totals.unpriced) ? totals.unpriced : [];
    const cost = totals.cost;
    const reported = totalsReported(totals);
    if (!reported && !unpriced.length) return "not reported";
    const hasPriced = reported && cost && (Number(cost.min) > 0 || Number(cost.max) > 0 || unpriced.length === 0);
    if (!hasPriced) return "unpriced";
    return formatCost(cost) || "unpriced";
  }

  function formatTotalsCostCompact(totals) {
    const text = formatTotalsCost(totals);
    if (!text || text === "not reported") return text;
    if (text === "unpriced") return totals.unreported ? "unpriced + not reported" : text;
    return text + (totals.unpriced?.length ? " + unpriced" : "") + (totals.unreported ? " + not reported" : "");
  }

  // false when every session of the totals reported no counts
  function totalsReported(totals) {
    return Number(totals.sessions) > (Number(totals.unreported) || 0);
  }

  function formatSessions(n) {
    return String(n) + (n === 1 ? " session" : " sessions");
  }

  function formatCompactions(compactions) {
    if (!Array.isArray(compactions)) return "not reported";
    if (!compactions.length) return "0";
    return String(compactions.length) + " (at " + compactions.map((n) => formatNumber(n)).join(", ") + " tokens)";
  }

  function formatPct(share) {
    const num = Number(share);
    if (!Number.isFinite(num)) return "not reported";
    return (num * 100).toFixed(1).replace(/\.0$/, "") + "%";
  }

  function formatPp(diffShare) {
    const pp = Number(diffShare) * 100;
    if (!Number.isFinite(pp)) return "not reported";
    const abs = Math.abs(pp);
    const fixed = abs > 0 && abs < 0.1 ? pp.toFixed(2) : pp.toFixed(1).replace(/\.0$/, "");
    return fixed + " pp";
  }

  function formatWeeklyQuota(q) {
    if (!q || q.start === undefined || q.start === null || q.end === undefined || q.end === null) return "not reported";
    const start = Number(q.start);
    const end = Number(q.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "not reported";
    return formatPp(end - start) + " (" + formatPct(start) + " → " + formatPct(end) + ")";
  }

  function formatCounts(counts) {
    if (!counts) return "";
    const hasIn = counts.in !== undefined && counts.in !== null;
    const hasOut = counts.out !== undefined && counts.out !== null;
    if (hasIn && hasOut) return String(counts.in) + " → " + String(counts.out);
    if (hasIn) return "in " + String(counts.in);
    if (hasOut) return "out " + String(counts.out);
    return "";
  }

  function formatRelative(iso) {
    const ts = Date.parse(String(iso ?? ""));
    if (!Number.isFinite(ts)) return "—";
    const diffSec = Math.round((Date.now() - ts) / 1000);
    const abs = Math.abs(diffSec);
    if (abs < 5) return "just now";
    let unit;
    if (abs < 60) unit = abs + "s";
    else if (abs < 3600) unit = Math.floor(abs / 60) + "m";
    else if (abs < 86400) unit = Math.floor(abs / 3600) + "h";
    else unit = Math.floor(abs / 86400) + "d";
    return diffSec < 0 ? "in " + unit : unit + " ago";
  }

  function formatAbsolute(iso) {
    const ts = Date.parse(String(iso ?? ""));
    if (!Number.isFinite(ts)) return String(iso ?? "");
    const d = new Date(ts);
    return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") + " (" + d.toLocaleString() + ")";
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function makeStatusBadge(status, labelOverride) {
    const badge = makeEl("span", "badge state");
    badge.dataset.status = String(status ?? "").toLowerCase();
    if (status === "running") badge.append(makeEl("span", "pulse"));
    badge.append(document.createTextNode(String(labelOverride ?? status ?? "unknown")));
    return badge;
  }

  function makeStateDot(state) {
    if (state === "running") {
      const p = makeEl("span", "pulse");
      p.dataset.state = "running";
      return p;
    }
    const dot = makeEl("span", "state-dot");
    dot.dataset.state = String(state ?? "pending");
    return dot;
  }

  function makeInstanceBadge(instance) {
    if (!instance) return makeEl("span", "quiet", "—");
    const label = instance === "8090" ? "blue :8090" : instance === "8091" ? "green :8091" : ":" + instance;
    const badge = makeEl("span", "inst-badge", label);
    badge.dataset.instance = String(instance);
    return badge;
  }

  function makeExternalLink(href, className, text, title, key) {
    const link = makeEl("a", className, text);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    // two rows may link the same PR: the key names the row too
    link.dataset.focus = (key ? key + ":" : "") + href;
    if (title) link.title = title;
    return link;
  }

  function makePrElement(run) {
    const href = "https://github.com/" + repoPath(run.repo) + "/pull/" + encodeURIComponent(String(run.pr));
    return makeExternalLink(href, "pr-link", String(run.repo ?? "") + " #" + String(run.pr ?? ""), undefined, String(run.id ?? ""));
  }

  function makeShaElement(run) {
    const raw = String(run.headSha ?? "");
    if (!raw) return makeEl("span", "quiet", "—");
    const href = "https://github.com/" + repoPath(run.repo) + "/commit/" + encodeURIComponent(raw);
    return makeExternalLink(href, "sha", raw.slice(0, 7), raw, String(run.id ?? ""));
  }

  function makeTimeElement(iso) {
    const el = makeEl("time", "", formatRelative(iso));
    if (iso) {
      el.setAttribute("datetime", String(iso));
      el.title = formatAbsolute(iso);
    }
    return el;
  }

  function makeButton(text, className, fn, focusKey) {
    const el = makeEl("button", className, text);
    el.type = "button";
    if (focusKey) el.dataset.focus = focusKey;
    el.addEventListener("click", fn);
    return el;
  }

  function formatSkipReason(reason) {
    return String(reason ?? "").replace(/\x60/g, "").trim();
  }

  function makeOutcomeElement(status, reason, restored) {
    const badge = makeStatusBadge(status);
    const reasonText = status === "skipped" ? formatSkipReason(reason) : "";
    if (!reasonText && !restored) return badge;
    const wrap = makeEl("span", "outcome-cell");
    wrap.append(badge);
    if (restored) {
      const tag = makeEl("span", "restored-tag", "restored");
      tag.title = "Restored from review history after restart — cannot be retried";
      wrap.append(tag);
    }
    if (reasonText) wrap.append(makeEl("span", "skip-reason", reasonText));
    return wrap;
  }

  function readHashReviewId() {
    if (typeof window === "undefined" || !window.location) return "";
    const hash = String(window.location.hash ?? "");
    if (!hash.startsWith("#review/")) return "";
    try {
      const id = decodeURIComponent(hash.slice(8)).trim();
      // review IDs are UUIDs: anything else is ignored
      return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : "";
    } catch {
      return "";
    }
  }

  function setHash(value) {
    if (typeof window === "undefined" || !window.location) return;
    try {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState(null, "", value || "#");
      } else {
        window.location.hash = value;
      }
    } catch {
      // ignore in restricted environments
    }
  }

  function openLearningsFor(repo) {
    if (!mayDiscard()) return;
    if (openReviewId) closeDetails();
    resetEditor();
    const input = byId("repo");
    input.value = String(repo ?? "");
    input.focus();
    byId("learnings-section").scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    void loadLearnings();
  }

  function updateSyncMeta(ok, errorText) {
    const dot = byId("live-dot");
    const wrap = byId("sync-meta");
    dot.className = ok ? "live-dot" : "live-dot error";
    wrap.className = ok ? "sync-meta" : "sync-meta is-error";
    byId("sync-text").textContent = ok
      ? "Live · " + new Date().toLocaleTimeString()
      : "Sync error" + (errorText ? ": " + errorText : "");
  }

  async function control(run, action) {
    activityError = "";
    try { await api("/api/reviews/" + encodeURIComponent(String(run.id)) + "/" + action, { method: "POST" }); }
    catch (error) {
      if (!isSignedIn) return;
      activityError = error.message;
    }
    if (!isSignedIn) return;
    try { await refresh(); }
    catch (error) {
      if (isSignedIn) {
        byId("activity-status").textContent = error.message;
        updateSyncMeta(false, error.message);
      }
    }
    if (isSignedIn && openReviewId && openReviewId === String(run.id)) {
      void loadDetailsOnce(openReviewId, detailsGeneration);
    }
  }

  function renderActive(rows) {
    const container = byId("active-runs");
    const active = rows
      .filter(isActive)
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "running" ? -1 : 1));
    byId("active").textContent = active.length + " active";
    container.replaceChildren();
    if (!active.length) {
      container.append(makeEl("div", "empty-state", "All quiet — no reviews running right now."));
      return;
    }
    for (const run of active) {
      const card = makeEl("article", "run-card");
      card.dataset.status = String(run.status ?? "");

      const top = makeEl("div", "run-card-top");
      const idGroup = makeEl("div", "run-card-id");
      idGroup.append(makeStatusBadge(run.status));
      if (run.instance) idGroup.append(makeInstanceBadge(run.instance));
      idGroup.append(makePrElement(run), makeShaElement(run));

      const actions = makeEl("div", "actions");
      actions.append(makeButton("Details", "btn-sm btn-soft", () => void openDetails(run.id), run.id + ":details"));
      if (run.canCancel) actions.append(makeButton("Cancel", "btn-sm btn-danger", () => control(run, "cancel"), run.id + ":cancel"));
      actions.append(makeButton("Learnings", "btn-sm btn-ghost", () => openLearningsFor(run.repo), run.id + ":learnings"));
      top.append(idGroup, actions);

      const meta = makeEl("div", "run-card-meta");
      const trig = makeEl("span");
      trig.append(document.createTextNode("Trigger: "), makeEl("strong", "", String(run.action ?? "—")));
      const elap = makeEl("span", "num");
      elap.append(document.createTextNode("Elapsed: "), makeEl("strong", "", formatDuration(run.elapsedMs)));
      const started = makeEl("span");
      started.append(document.createTextNode("Started "), makeTimeElement(run.startedAt));
      meta.append(trig, elap, started);

      const chips = makeEl("div", "chip-groups");
      const groups = [
        ["Phases", Array.isArray(run.phases) ? run.phases : [], "chip-phase"],
        ["Containers", Array.isArray(run.containers) ? run.containers : [], "chip-container"],
      ];
      let hasChips = false;
      for (const [label, items, cls] of groups) {
        if (!items.length) continue;
        hasChips = true;
        const row = makeEl("div", "chip-row");
        row.append(makeEl("span", "chip-label", label));
        for (const item of items) row.append(makeEl("span", "chip " + cls, item));
        chips.append(row);
      }
      if (!hasChips) chips.append(makeEl("span", "quiet", "Starting up — no active phases or containers reported yet."));

      card.append(top, meta, chips);
      container.append(card);
    }
  }

  function cell(row, label, content, className) {
    const td = row.insertCell();
    if (label) td.dataset.label = label;
    if (className) td.className = className;
    if (typeof content === "string") td.textContent = content;
    else td.append(content);
    return td;
  }

  function renderRecent(rows) {
    const body = byId("runs");
    const completed = rows.filter((r) => !isActive(r));
    byId("recent-count").textContent = String(completed.length);

    const counts = { succeeded: 0, failed: 0, cancelled: 0, skipped: 0 };
    for (const run of completed) if (run.status in counts) counts[run.status]++;
    byId("recent-outcomes").textContent = ["succeeded", "failed", "cancelled", "skipped"]
      .filter((key) => counts[key] > 0)
      .map((key) => counts[key] + " " + key)
      .join(" · ");

    body.replaceChildren();
    byId("recent-table-wrap").hidden = !completed.length;
    byId("recent-empty").hidden = completed.length > 0;

    for (const run of completed) {
      const row = body.insertRow();
      cell(row, "", makePrElement(run), "cell-pr");
      cell(row, "Commit", makeShaElement(run));
      cell(row, "Instance", makeInstanceBadge(run.instance));
      cell(row, "Outcome", makeOutcomeElement(run.status, run.reason, run.restored));
      cell(row, "Trigger", makeEl("span", "trigger-tag", String(run.action ?? "—")));
      cell(row, "Duration", formatDuration(run.elapsedMs), "num");
      cell(row, "Started", makeTimeElement(run.startedAt));
      const group = makeEl("div", "actions");
      group.append(makeButton("Details", "btn-sm btn-soft", () => void openDetails(run.id), run.id + ":details"));
      if (run.canRetry && !run.restored && run.status !== "skipped") group.append(makeButton("Retry", "btn-sm", () => control(run, "retry"), run.id + ":retry"));
      group.append(makeButton("Learnings", "btn-sm btn-ghost", () => openLearningsFor(run.repo), run.id + ":learnings"));
      cell(row, "", group, "actions-col");
    }
  }

  // true once this refresh rendered; false when a newer one superseded it
  async function refresh() {
    const generation = ++refreshGeneration;
    let rows;
    try {
      const sig = timeoutSignal(20000);
      rows = await (await api("/api/activity", sig ? { signal: sig } : {})).json();
    } catch (error) {
      // A 401 ended the session (api() signed out, which also supersedes this refresh): the caller still hears of it.
      if (generation !== refreshGeneration && error.status !== 401) return false;
      throw error;
    }
    if (generation !== refreshGeneration) return false;
    const root = byId("dashboard");
    const activeEl = document.activeElement;
    const focus = root.contains(activeEl) ? activeEl.dataset.focus : "";
    renderActive(rows);
    renderRecent(rows);
    if (focus) [...root.querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === focus)?.focus({ preventScroll: true });
    byId("activity-status").textContent = activityError;
    updateSyncMeta(true);
    return true;
  }

  async function follow() {
    try { await refresh(); }
    catch (error) {
      // a 401 either signed this session out or belongs to an earlier one: neither is this session's error
      if (isSignedIn && error.status !== 401) {
        byId("activity-status").textContent = error.message;
        updateSyncMeta(false, error.message);
      }
    }
    if (isSignedIn && typeof setTimeout === "function") {
      // one poll loop: a late one from an earlier session replaces the timer rather than adding one
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(follow, 3000);
    }
  }

  /* ==================== Review Details & Pipeline Graph ==================== */

  function stopDetailsPolling() {
    if (typeof clearTimeout === "function") clearTimeout(detailsTimer);
    detailsTimer = undefined;
  }

  function closeDetails() {
    resetDetailsState();
    byId("details").hidden = true;
    byId("dashboard").hidden = false;
    byId("back-to-list").hidden = true;
    setHash("");
  }

  async function openDetails(id) {
    const reviewId = String(id ?? "");
    if (!reviewId) return;
    resetDetailsState();
    const generation = detailsGeneration;
    openReviewId = reviewId;

    byId("dashboard").hidden = true;
    byId("details").hidden = false;
    byId("back-to-list").hidden = false;
    byId("details-error").textContent = "";
    byId("details-poll-status").textContent = "Loading…";
    byId("details-header-meta").replaceChildren();
    byId("details-title-group").replaceChildren(makeEl("h2", "", "Loading review…"));
    byId("details-actions").replaceChildren();
    byId("pipeline-graph").replaceChildren(makeEl("div", "empty-state", "Loading pipeline…"));
    byId("details-containers").replaceChildren();
    byId("node-panel").hidden = true;
    byId("details-workspace").className = "details-workspace";
    setHash("#review/" + encodeURIComponent(reviewId));
    // the Details button that had focus is hidden now: keyboard users land on the view that replaced it
    byId("details").focus?.();

    await loadDetailsOnce(reviewId, generation);
  }

  function scheduleDetails(reviewId, generation) {
    stopDetailsPolling();
    if (typeof setTimeout === "function") detailsTimer = setTimeout(() => void loadDetailsOnce(reviewId, generation), 2500);
  }

  async function loadDetailsOnce(reviewId, generation) {
    const load = ++detailsLoad;
    let data;
    try {
      const sig = timeoutSignal(15000);
      data = await (await api("/api/reviews/" + encodeURIComponent(reviewId), sig ? { signal: sig } : {})).json();
    } catch (error) {
      if (generation !== detailsGeneration || load !== detailsLoad || openReviewId !== reviewId) return;
      // the server refuses this review for good (gone, or an ID it rejects): polling stops; a 401 has signed out
      if (error.status >= 400 && error.status < 500 && error.status !== 401) {
        stopDetailsPolling();
        byId("details-error").textContent = (error.status === 404 ? "Review not found" : error.message) + " — live updates stopped.";
        byId("details-poll-status").textContent = "Stopped (" + error.status + ")";
        return;
      }
      byId("details-error").textContent = error.message || "Failed to load review details.";
      if (!currentDetails || isActive(currentDetails)) {
        byId("details-poll-status").textContent = "Retrying…";
        scheduleDetails(reviewId, generation);
      } else {
        byId("details-poll-status").textContent = "Update failed";
      }
      return;
    }
    if (generation !== detailsGeneration || load !== detailsLoad || openReviewId !== reviewId) return;

    // a finished review's sessions come from the history's copy, which may hold fewer: read them again
    if (currentDetails && isActive(currentDetails) && !isActive(data)) {
      sessionCache.clear();
      // a read still on its way is the live folder's
      sessionEpoch++;
    }
    currentDetails = data;
    byId("details-error").textContent = "";
    renderDetails(data);

    if (isActive(data)) {
      byId("details-poll-status").textContent = "Live · 2.5s";
      scheduleDetails(reviewId, generation);
    } else {
      stopDetailsPolling();
      byId("details-poll-status").textContent = "Final state";
    }
  }

  function addFact(tbody, label, value) {
    if (value === undefined || value === null || value === "") return;
    const tr = tbody.insertRow();
    const th = makeEl("th", "", label);
    th.setAttribute("scope", "row");
    tr.append(th);
    const td = tr.insertCell();
    if (typeof value === "string") td.textContent = value;
    else td.append(value);
  }

  function entryKey(containerName, ref) {
    return String(containerName ?? "") + "\0" + String(ref ?? "");
  }

  function containersForStep(details, step) {
    const all = Array.isArray(details.containers) ? details.containers : [];
    const byName = new Map(all.map((c) => [c.name, c]));
    const list = [];
    const seen = new Set();
    for (const name of Array.isArray(step.containers) ? step.containers : []) {
      if (seen.has(name)) continue;
      seen.add(name);
      list.push({ name, container: byName.get(name) || null });
    }
    for (const c of all) {
      if (seen.has(c.name)) continue;
      if (Array.isArray(c.steps) && c.steps.includes(step.id)) {
        seen.add(c.name);
        list.push({ name: c.name, container: c });
      }
    }
    return list;
  }

  function containersForStage(details, stage) {
    const all = Array.isArray(details.containers) ? details.containers : [];
    const list = [];
    const seen = new Set();
    const steps = Array.isArray(stage.steps) ? stage.steps : [];
    for (const c of all) {
      if (Array.isArray(c.stages) && c.stages.includes(stage.id)) {
        seen.add(c.name);
        list.push({ name: c.name, container: c });
      }
    }
    for (const step of steps) {
      for (const item of containersForStep(details, step)) {
        if (seen.has(item.name)) continue;
        seen.add(item.name);
        list.push(item);
      }
    }
    return list;
  }

  function linkedContainerNames(details, key) {
    const linked = new Set();
    const sel = findSelection(details, key);
    if (!sel) return linked;
    if (sel.type === "step") {
      for (const item of containersForStep(details, sel.step)) linked.add(item.name);
    } else if (sel.type === "stage") {
      for (const item of containersForStage(details, sel.stage)) linked.add(item.name);
    } else if (sel.type === "container") {
      linked.add(sel.container.name);
    }
    return linked;
  }

  function resolveContainerTarget(details, containerName) {
    const stages = Array.isArray(details.stages) ? details.stages : [];
    const containers = Array.isArray(details.containers) ? details.containers : [];
    const container = containers.find((c) => c.name === containerName);

    const stepMap = new Map();
    for (const stage of stages) {
      for (const step of Array.isArray(stage.steps) ? stage.steps : []) {
        stepMap.set(step.id, { step, stage });
      }
    }

    const candidateSteps = [];
    const seenSteps = new Set();
    const addStepId = (id) => {
      if (seenSteps.has(id)) return;
      const found = stepMap.get(id);
      if (found) {
        seenSteps.add(id);
        candidateSteps.push(found);
      }
    };
    if (container && Array.isArray(container.steps)) {
      for (const id of container.steps) addStepId(id);
    }
    for (const stage of stages) {
      for (const step of Array.isArray(stage.steps) ? stage.steps : []) {
        if (Array.isArray(step.containers) && step.containers.includes(containerName)) addStepId(step.id);
      }
    }
    if (candidateSteps.length) {
      const primary = candidateSteps.find((item) => !item.step.parent) || candidateSteps[0];
      return "step:" + String(primary.step.id);
    }

    if (container && Array.isArray(container.stages)) {
      for (const stageId of container.stages) {
        if (stages.some((s) => s.id === stageId)) return "stage:" + String(stageId);
      }
    }
    return "container:" + String(containerName);
  }

  function selectNode(key) {
    selectedNodeKey = key;
    focusedContainerName = "";
    inspectorOpenerKey = key;
    pendingScrollToSelected = false;
    if (currentDetails) renderDetails(currentDetails);
  }

  function selectContainer(name) {
    if (!currentDetails) return;
    selectedNodeKey = resolveContainerTarget(currentDetails, name);
    focusedContainerName = name;
    inspectorOpenerKey = "container:" + String(name);
    pendingScrollToSelected = true;
    renderDetails(currentDetails);
  }

  async function fetchFullEntry(containerName, ref) {
    const reviewId = openReviewId;
    const generation = detailsGeneration;
    if (!reviewId || !containerName || !ref) return;
    const key = entryKey(containerName, ref);
    entryCache.set(key, { status: "loading" });
    if (currentDetails) renderDetails(currentDetails);
    try {
      const sig = timeoutSignal(15000);
      const path = "/api/reviews/" + encodeURIComponent(reviewId)
        + "/entries/" + encodeURIComponent(String(containerName))
        + "/" + encodeURIComponent(String(ref));
      const body = await (await api(path, sig ? { signal: sig } : {})).json();
      if (generation !== detailsGeneration || openReviewId !== reviewId) return;
      entryCache.set(key, { status: "loaded", text: String(body.text ?? "") });
    } catch (error) {
      if (generation !== detailsGeneration || openReviewId !== reviewId) return;
      const message = error.status === 404
        ? "Full entry is no longer available (the output rotated out or was cut). Reload the review to refresh."
        : (error.message || "Failed to load full entry.");
      entryCache.set(key, { status: "error", error: message });
    }
    if (currentDetails) renderDetails(currentDetails);
  }

  function toggleEntryExpand(containerName, ref) {
    const key = entryKey(containerName, ref);
    if (expandedEntries.has(key)) {
      expandedEntries.delete(key);
      // a streamed entry can grow while live: opening it again reads it again
      entryCache.delete(key);
      if (currentDetails) renderDetails(currentDetails);
      return;
    }
    expandedEntries.add(key);
    const cached = entryCache.get(key);
    if (!cached || cached.status === "error") {
      void fetchFullEntry(containerName, ref);
    } else if (currentDetails) {
      renderDetails(currentDetails);
    }
  }

  async function ensureStepSessions(step, silent) {
    const reviewId = openReviewId;
    const generation = detailsGeneration;
    const stepId = String(step.id);
    const epoch = sessionEpoch;
    if (!reviewId || !stepId) return;
    const existing = sessionCache.get(stepId);
    const wantedCount = Number(step.sessions) || 0;
    if (existing && existing.status === "loading") return;
    if (existing && existing.status === "loaded" && existing.fetchedState === step.state && existing.fetchedCount === wantedCount) return;

    sessionCache.set(stepId, {
      status: "loading",
      sessions: existing && existing.sessions ? existing.sessions : undefined,
      fetchedState: step.state,
      fetchedCount: wantedCount,
    });
    if (!silent && currentDetails) renderDetails(currentDetails);
    try {
      const sig = timeoutSignal(15000);
      const path = "/api/reviews/" + encodeURIComponent(reviewId) + "/sessions/" + encodeURIComponent(stepId);
      const body = await (await api(path, sig ? { signal: sig } : {})).json();
      if (generation !== detailsGeneration || openReviewId !== reviewId || epoch !== sessionEpoch) return;
      sessionCache.set(stepId, {
        status: "loaded",
        sessions: Array.isArray(body.sessions) ? body.sessions : [],
        notKept: false,
        fetchedState: step.state,
        fetchedCount: wantedCount,
      });
    } catch (error) {
      if (generation !== detailsGeneration || openReviewId !== reviewId || epoch !== sessionEpoch) return;
      if (error.status === 404) {
        sessionCache.set(stepId, {
          status: "loaded",
          sessions: [],
          notKept: true,
          fetchedState: step.state,
          fetchedCount: wantedCount,
        });
      } else {
        sessionCache.set(stepId, {
          status: "error",
          error: error.message || "Failed to load session data.",
          fetchedState: step.state,
          fetchedCount: wantedCount,
        });
      }
    }
    if (currentDetails) renderDetails(currentDetails);
  }

  function toggleStepInputs(step) {
    const stepId = String(step.id);
    if (openInputsSteps.has(stepId)) {
      openInputsSteps.delete(stepId);
      if (currentDetails) renderDetails(currentDetails);
      return;
    }
    openInputsSteps.add(stepId);
    if (!closedOutputSteps.has(stepId)) openOutputSteps.add(stepId);
    void ensureStepSessions(step, false);
    if (currentDetails) renderDetails(currentDetails);
  }

  function toggleStepOutput(step) {
    const stepId = String(step.id);
    if (openOutputSteps.has(stepId)) {
      openOutputSteps.delete(stepId);
      closedOutputSteps.add(stepId);
      if (currentDetails) renderDetails(currentDetails);
      return;
    }
    openOutputSteps.add(stepId);
    closedOutputSteps.delete(stepId);
    void ensureStepSessions(step, false);
    if (currentDetails) renderDetails(currentDetails);
  }

  function makeStepNode(step, childSteps) {
    const stepKey = "step:" + String(step.id);
    const group = makeEl("div", "node-group" + (selectedNodeKey === stepKey ? " is-selected" : ""));
    group.dataset.state = String(step.state ?? "pending");

    const btn = makeEl("button", "graph-node");
    btn.type = "button";
    btn.dataset.nodeId = stepKey;
    btn.dataset.focus = stepKey;
    btn.setAttribute("aria-pressed", selectedNodeKey === stepKey ? "true" : "false");
    btn.addEventListener("click", () => selectNode(stepKey));

    const top = makeEl("div", "graph-node-top");
    const label = makeEl("span", "graph-node-label");
    label.append(makeStateDot(step.state), document.createTextNode(String(step.label ?? step.id)));
    top.append(label);
    if (step.durationMs !== undefined) {
      top.append(makeEl("span", "graph-node-dur", formatDuration(step.durationMs)));
    }
    btn.append(top);

    const routeText = formatRoute(step.route);
    if (routeText) {
      btn.append(makeEl("div", "graph-node-route", routeText));
    }

    const countsText = formatCounts(step.counts);
    const tokensText = formatTotalsTokensCompact(step.totals);
    const costText = formatTotalsCostCompact(step.totals);
    if (countsText || tokensText || costText) {
      const meta = makeEl("div", "graph-node-meta");
      if (countsText) meta.append(makeEl("span", "node-pill", countsText));
      if (tokensText) meta.append(makeEl("span", "node-pill", tokensText));
      if (costText) meta.append(makeEl("span", "node-pill node-pill-cost", costText));
      btn.append(meta);
    }

    if (step.note) {
      btn.append(makeEl("div", "graph-node-note", step.note));
    }
    group.append(btn);

    for (const child of childSteps) {
      const childKey = "step:" + String(child.id);
      const sub = makeEl("button", "graph-subnode" + (selectedNodeKey === childKey ? " is-selected" : ""));
      sub.type = "button";
      sub.dataset.nodeId = childKey;
      sub.dataset.focus = childKey;
      sub.setAttribute("aria-pressed", selectedNodeKey === childKey ? "true" : "false");
      sub.addEventListener("click", () => selectNode(childKey));
      const subTop = makeEl("div", "graph-subnode-top");
      const left = makeEl("span", "graph-subnode-left");
      left.append(makeStateDot(child.state), document.createTextNode(String(child.label ?? child.id)));
      subTop.append(left);
      if (child.durationMs !== undefined) {
        subTop.append(makeEl("span", "num", formatDuration(child.durationMs)));
      }
      sub.append(subTop);
      const childRoute = formatRoute(child.route);
      if (childRoute) {
        sub.append(makeEl("div", "graph-subnode-route", childRoute));
      }
      group.append(sub);
    }

    return group;
  }

  function updatePipelineScrollCues() {
    const wrap = byId("pipeline-scroll-wrap");
    const scrollEl = byId("pipeline-scroll");
    if (!wrap || !scrollEl) return;
    const left = Number(scrollEl.scrollLeft) || 0;
    const width = Number(scrollEl.clientWidth) || 0;
    const total = Number(scrollEl.scrollWidth) || 0;
    wrap.dataset.canScrollLeft = left > 2 ? "true" : "false";
    wrap.dataset.canScrollRight = total > width + 2 && left + width < total - 2 ? "true" : "false";
  }

  function renderPipeline(details) {
    const scrollEl = byId("pipeline-scroll");
    const prevScrollLeft = scrollEl ? Number(scrollEl.scrollLeft) || 0 : 0;

    const graph = byId("pipeline-graph");
    graph.replaceChildren();
    const stages = Array.isArray(details.stages) ? details.stages : [];
    if (!stages.length) {
      graph.append(makeEl("div", "empty-state", "No pipeline stages reported for this review."));
      updatePipelineScrollCues();
      return;
    }

    let autoFocusCol = null;
    let selectedCol = null;

    for (let i = 0; i < stages.length; i++) {
      const stage = stages[i];
      if (i > 0) {
        const conn = makeEl("div", "stage-connector");
        conn.setAttribute("aria-hidden", "true");
        const reached = stage.state && stage.state !== "pending" && stage.state !== "skipped";
        conn.dataset.active = reached ? "true" : "false";
        conn.append(makeEl("div", "stage-connector-line"));
        graph.append(conn);
      }

      const stageKey = "stage:" + String(stage.id);
      const steps = Array.isArray(stage.steps) ? stage.steps : [];
      const isSingle = steps.length === 0;

      const col = makeEl("section", "stage-col" + (isSingle ? " is-single" + (selectedNodeKey === stageKey ? " is-selected" : "") : ""));
      col.dataset.stageId = String(stage.id ?? "");
      col.dataset.state = String(stage.state ?? "pending");
      if (!autoFocusCol && (stage.state === "running" || stage.state === "failed")) autoFocusCol = col;
      if (selectedNodeKey === stageKey || steps.some((s) => "step:" + String(s.id) === selectedNodeKey)) selectedCol = col;

      if (isSingle) {
        const btn = makeEl("button", "stage-single-btn");
        btn.type = "button";
        btn.dataset.nodeId = stageKey;
        btn.dataset.focus = stageKey;
        btn.setAttribute("aria-pressed", selectedNodeKey === stageKey ? "true" : "false");
        btn.addEventListener("click", () => selectNode(stageKey));

        const top = makeEl("div", "graph-node-top");
        const title = makeEl("span", "stage-col-title");
        title.append(makeStateDot(stage.state), document.createTextNode(String(stage.label ?? stage.id)));
        top.append(title);
        if (stage.durationMs !== undefined) {
          top.append(makeEl("span", "graph-node-dur", formatDuration(stage.durationMs)));
        }
        btn.append(top);

        const countsText = formatCounts(stage.counts);
        const tokensText = formatTotalsTokensCompact(stage.totals);
        const costText = formatTotalsCostCompact(stage.totals);
        const meta = makeEl("div", "graph-node-meta");
        if (countsText) meta.append(makeEl("span", "node-pill", countsText));
        if (tokensText) meta.append(makeEl("span", "node-pill", tokensText));
        if (costText) meta.append(makeEl("span", "node-pill node-pill-cost", costText));
        if (!countsText && !tokensText && !costText) meta.append(makeEl("span", "", String(stage.state ?? "pending")));
        btn.append(meta);

        if (stage.note) {
          btn.append(makeEl("div", "graph-node-note", stage.note));
        }
        col.append(btn);
      } else {
        const headBtn = makeEl("button", "stage-col-head" + (selectedNodeKey === stageKey ? " is-selected" : ""));
        headBtn.type = "button";
        headBtn.dataset.nodeId = stageKey;
        headBtn.dataset.focus = stageKey;
        headBtn.setAttribute("aria-pressed", selectedNodeKey === stageKey ? "true" : "false");
        headBtn.addEventListener("click", () => selectNode(stageKey));

        const title = makeEl("div", "stage-col-title");
        title.append(makeStateDot(stage.state), document.createTextNode(String(stage.label ?? stage.id)));
        headBtn.append(title);

        const stats = makeEl("div", "stage-col-stats");
        if (stage.durationMs !== undefined) stats.append(makeEl("span", "", formatDuration(stage.durationMs)));
        const cText = formatCounts(stage.counts);
        if (cText) stats.append(makeEl("span", "", cText));
        const tText = formatTotalsTokensCompact(stage.totals);
        if (tText) stats.append(makeEl("span", "", tText));
        const costText = formatTotalsCostCompact(stage.totals);
        if (costText) stats.append(makeEl("span", "", costText));
        if (stats.children.length) headBtn.append(stats);
        col.append(headBtn);

        const nodesWrap = makeEl("div", "stage-col-nodes");
        const stepIds = new Set(steps.map((s) => s.id));
        const childrenByParent = new Map();
        const topSteps = [];
        for (const step of steps) {
          if (step.parent && stepIds.has(step.parent)) {
            const list = childrenByParent.get(step.parent) || [];
            list.push(step);
            childrenByParent.set(step.parent, list);
          } else {
            topSteps.push(step);
          }
        }
        for (const step of topSteps) {
          nodesWrap.append(makeStepNode(step, childrenByParent.get(step.id) || []));
        }
        col.append(nodesWrap);
      }

      graph.append(col);
    }

    if (pendingScrollToSelected && selectedCol) {
      pendingScrollToSelected = false;
      if (scrollEl && Number(scrollEl.clientWidth) > 0 && selectedCol.offsetLeft !== undefined) {
        const target = Number(selectedCol.offsetLeft) - Math.max(0, (Number(scrollEl.clientWidth) - Number(selectedCol.offsetWidth || 0)) / 2);
        scrollEl.scrollLeft = Math.max(0, Math.round(target));
      }
      selectedCol.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "center" });
    } else if (!detailsAutoScrolled) {
      detailsAutoScrolled = true;
      if (autoFocusCol && scrollEl && Number(scrollEl.clientWidth) > 0) {
        const target = Number(autoFocusCol.offsetLeft) - Math.max(0, (Number(scrollEl.clientWidth) - Number(autoFocusCol.offsetWidth)) / 2);
        scrollEl.scrollLeft = Math.max(0, Math.round(target));
      }
    } else if (scrollEl) {
      scrollEl.scrollLeft = prevScrollLeft;
    }
    updatePipelineScrollCues();
  }

  const CONTAINER_ROLES = [
    { role: "harness", label: "Harness" },
    { role: "egress proxy", label: "Egress proxy" },
    { role: "engine", label: "Engine" },
    { role: "code intelligence", label: "Code intelligence" },
    { role: "project command", label: "Project command" },
  ];

  function renderContainersStrip(details) {
    const wrap = byId("details-containers");
    wrap.replaceChildren();
    const containers = Array.isArray(details.containers) ? details.containers : [];
    const head = makeEl("div", "containers-strip-head");
    head.append(
      makeEl("span", "containers-strip-title", "Review containers"),
      makeEl("span", "count-pill", String(containers.length)),
    );
    wrap.append(head);

    if (!containers.length) {
      wrap.append(makeEl("span", "quiet", "No containers recorded for this review."));
      return;
    }

    const linked = linkedContainerNames(details, selectedNodeKey);
    const byRole = new Map();
    for (const c of containers) {
      const roleKey = String(c.role ?? "other");
      const list = byRole.get(roleKey) || [];
      list.push(c);
      byRole.set(roleKey, list);
    }

    const orderedGroups = [];
    for (const def of CONTAINER_ROLES) {
      const items = byRole.get(def.role);
      if (items && items.length) {
        orderedGroups.push({ role: def.role, label: def.label, items });
        byRole.delete(def.role);
      }
    }
    for (const [role, items] of byRole) {
      orderedGroups.push({ role, label: role, items });
    }

    const groupsWrap = makeEl("div", "container-groups");
    for (const grp of orderedGroups) {
      const row = makeEl("div", "container-group");
      row.dataset.role = grp.role;
      row.append(makeEl("span", "container-group-label", grp.label));

      const list = makeEl("div", "container-pill-list");
      for (const c of grp.items) {
        const key = "container:" + String(c.name);
        const isFocused = focusedContainerName === c.name || selectedNodeKey === key;
        const isLinked = linked.has(c.name);
        const cls = "container-pill" + (isFocused ? " is-selected" : isLinked ? " is-linked" : "");
        const pill = makeEl("button", cls);
        pill.type = "button";
        pill.dataset.nodeId = key;
        pill.dataset.focus = key;
        if (isLinked || isFocused) pill.dataset.linked = "true";
        pill.setAttribute("aria-pressed", isFocused ? "true" : "false");
        pill.addEventListener("click", () => selectContainer(c.name));
        const dotState = c.state === "running" ? "running"
          : c.state === "dead" || (c.state === "exited" && c.exitCode !== undefined && c.exitCode !== 0) ? "failed"
          : c.state === "exited" ? "done" : "pending";
        const routeOrHarness = formatRoute(c.route) || (c.harness ? String(c.harness) : "");
        const tagParts = [];
        if (routeOrHarness) tagParts.push(routeOrHarness);
        tagParts.push(String(c.state ?? "unknown"));
        pill.append(
          makeStateDot(dotState),
          document.createTextNode(String(c.name)),
          makeEl("span", "container-role-tag", tagParts.join(" · ")),
        );
        list.append(pill);
      }
      row.append(list);
      groupsWrap.append(row);
    }
    wrap.append(groupsWrap);
  }

  function renderMissingContainerCard(name) {
    const card = makeEl("article", "container-card");
    const head = makeEl("div", "container-card-head");
    const top = makeEl("div", "container-card-top");
    top.append(makeEl("span", "container-name", String(name ?? "")), makeStatusBadge("not reported"));
    head.append(top);
    card.append(head);
    card.append(makeEl("div", "removed-banner", "Container details not reported."));
    return card;
  }

  function renderContainerCard(container, stepId, opts = {}) {
    const isFocused = Boolean(opts.isFocused);
    const showAllEntries = Boolean(opts.showAllEntries);
    const card = makeEl("article", "container-card" + (isFocused ? " is-focused" : ""));
    card.dataset.containerName = String(container.name ?? "");

    const head = makeEl("div", "container-card-head");
    const top = makeEl("div", "container-card-top");
    top.append(makeEl("span", "container-name", String(container.name ?? "")), makeStatusBadge(container.state ?? "unknown"));
    head.append(top);

    const meta = makeEl("div", "container-card-meta");
    if (container.role) meta.append(makeEl("span", "", String(container.role)));
    const routeText = formatRoute(container.route);
    if (routeText) meta.append(makeEl("span", "route-tag", routeText));
    else if (container.harness) meta.append(makeEl("span", "node-pill", String(container.harness)));
    if (container.image) meta.append(makeEl("span", "", String(container.image)));
    if (container.exitCode !== undefined) meta.append(makeEl("span", "num", "exit " + String(container.exitCode)));
    if (container.health) meta.append(makeEl("span", "", "health: " + String(container.health)));
    if (container.startedAt) {
      const st = makeEl("span");
      st.append(document.createTextNode("started "), makeTimeElement(container.startedAt));
      meta.append(st);
    }
    if (container.finishedAt) {
      const fn = makeEl("span");
      fn.append(document.createTextNode("finished "), makeTimeElement(container.finishedAt));
      meta.append(fn);
    }
    if (container.output && container.output.subagents) {
      const sa = container.output.subagents;
      const activeSub = Math.max(0, (Number(sa.started) || 0) - (Number(sa.finished) || 0));
      const label = "Subagents: " + String(sa.started ?? 0) + " started · " + String(sa.finished ?? 0) + " finished"
        + (activeSub > 0 ? " (" + activeSub + " active)" : "");
      meta.append(makeEl("span", "subagent-pill", label));
    }
    if (meta.children.length) head.append(meta);
    card.append(head);

    const allEntries = container.output && Array.isArray(container.output.entries) ? container.output.entries : [];
    const hasStepTags = allEntries.some((e) => Boolean(e.step));
    const filterStep = showAllEntries ? "" : (stepId || "");
    const entries = filterStep && hasStepTags
      ? allEntries.filter((e) => e.step === filterStep)
      : allEntries;

    if (container.state === "removed") {
      const msg = entries.length
        ? "Container removed — showing saved output tail."
        : allEntries.length && filterStep && hasStepTags
          ? "Container removed — no output for this step in the saved tail."
          : "Container removed.";
      card.append(makeEl("div", "removed-banner", msg));
    } else if (container.state === "unknown") {
      card.append(makeEl("div", "removed-banner", "Container state unknown (runtime did not answer)."));
    }

    if (entries.length) {
      const tr = makeEl("div", "transcript");
      tr.dataset.transcriptKey = String(container.name ?? "") + (filterStep ? ":" + String(filterStep) : "");
      for (const entry of entries) {
        const cls = "tr-entry"
          + (entry.subagent ? " is-subagent" : "")
          + (entry.error ? " is-error" : "");
        const row = makeEl("div", cls);
        row.dataset.kind = String(entry.kind ?? "text");

        const entryHead = makeEl("div", "tr-entry-head");
        entryHead.append(makeEl("span", "tr-kind", String(entry.kind ?? "text")));
        if (!filterStep && entry.step) entryHead.append(makeEl("span", "tr-step-tag", String(entry.step)));
        if (entry.subagent) entryHead.append(makeEl("span", "tr-sub-tag", "subagent"));
        if (entry.error) entryHead.append(makeEl("span", "tr-err-tag", "error"));

        let displayText = String(entry.text ?? "");
        let expandedLoaded = false;
        let expandError = "";

        if (entry.ref) {
          const eKey = entryKey(container.name, entry.ref);
          const isExpanded = expandedEntries.has(eKey);
          const cached = entryCache.get(eKey);
          const isLoading = isExpanded && cached && cached.status === "loading";
          if (isExpanded && cached && cached.status === "loaded") {
            displayText = cached.text;
            expandedLoaded = true;
          } else if (isExpanded && cached && cached.status === "error") {
            expandError = cached.error;
          }

          const expandBtn = makeEl("button", "tr-expand-btn", isLoading ? "Loading…" : isExpanded ? "Collapse" : "Expand");
          expandBtn.type = "button";
          expandBtn.disabled = Boolean(isLoading);
          expandBtn.dataset.focus = "entry:" + String(container.name ?? "") + ":" + String(entry.ref);
          expandBtn.dataset.expandRef = String(entry.ref);
          expandBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
          expandBtn.addEventListener("click", () => toggleEntryExpand(container.name, entry.ref));
          entryHead.append(expandBtn);
        }

        row.append(entryHead);

        const formatted = formatEntryText(displayText, entry.kind);
        const textCls = "tr-text"
          + (formatted.isJson ? " is-json" : "")
          + (expandedLoaded ? " is-expanded" : "");
        row.append(makeEl("div", textCls, formatted.text));

        if (expandError) {
          const errBar = makeEl("div", "tr-expand-err");
          errBar.append(
            makeEl("span", "", expandError),
            makeButton("Retry", "btn-sm", () => void fetchFullEntry(container.name, entry.ref)),
          );
          row.append(errBar);
        }
        tr.append(row);
      }
      card.append(tr);
    } else if (container.state !== "removed") {
      const emptyMsg = allEntries.length && filterStep && hasStepTags
        ? "No output for this step yet."
        : "No output captured yet.";
      card.append(makeEl("div", "removed-banner", emptyMsg));
    }

    return card;
  }

  /* ==================== Leveret-Native Structured Output Views ==================== */

  function makeStructuredTable(headers, rows) {
    const wrap = makeEl("div", "structured-table-wrap");
    const table = makeEl("table", "structured-table");
    const thead = makeEl("thead");
    const headRow = makeEl("tr");
    for (const h of headers) headRow.append(makeEl("th", "", h));
    thead.append(headRow);
    table.append(thead);
    const tbody = makeEl("tbody");
    for (const cells of rows) {
      const tr = tbody.insertRow();
      for (const cellVal of cells) {
        const td = tr.insertCell();
        if (typeof cellVal === "string") td.textContent = cellVal;
        else if (cellVal !== null && cellVal !== undefined) td.append(cellVal);
      }
    }
    table.append(tbody);
    wrap.append(table);
    return wrap;
  }

  function makeSummaryBar(chips) {
    const bar = makeEl("div", "summary-bar");
    for (const text of chips) {
      if (text) bar.append(makeEl("span", "summary-chip", text));
    }
    return bar;
  }

  function renderStructuredOutput(stepId, result, rawMode) {
    const id = String(stepId ?? "");
    const obj = result && typeof result === "object" && !Array.isArray(result) ? result : null;
    const rawPre = () => makeEl("pre", "code-block", formatJsonValue(result));

    if (!obj) return { hasNative: false, node: rawPre() };

    // 1. select: { lenses: [{ lens, decision: "run"|"skip", reason? }] }
    if (id === "select" && Array.isArray(obj.lenses)) {
      if (rawMode) return { hasNative: true, node: rawPre() };
      const wrap = makeEl("div", "attempt-block");
      let chosen = 0, skipped = 0;
      for (const item of obj.lenses) {
        if (item && item.decision === "run") chosen++;
        else if (item && item.decision === "skip") skipped++;
      }
      wrap.append(makeSummaryBar([chosen + " chosen", skipped + " skipped"]));
      const rows = obj.lenses.map((item) => {
        const rec = item && typeof item === "object" ? item : {};
        const dec = String(rec.decision ?? "");
        const badgeState = dec === "run" ? "chosen" : dec === "skip" ? "skipped" : dec;
        const badgeLabel = dec === "run" ? "chosen" : dec === "skip" ? "skipped" : dec || "—";
        return [
          makeEl("span", "cell-mono", String(rec.lens ?? "")),
          makeStatusBadge(badgeState, badgeLabel),
          rec.reason ? String(rec.reason) : "—",
        ];
      });
      wrap.append(makeStructuredTable(["Lens", "Decision", "Reason"], rows));
      return { hasNative: true, node: wrap };
    }

    // 2. prewalk-*: { list: markdown }, in reviews recorded while each lens had a scout
    if (id.startsWith("prewalk-") && typeof obj.list === "string") {
      if (rawMode) return { hasNative: true, node: rawPre() };
      return { hasNative: true, node: makeEl("pre", "code-block", obj.list) };
    }

    // 3. lens-*: { candidates, report, not_checked?, previous? }
    if (id.startsWith("lens-") && (Array.isArray(obj.candidates) || typeof obj.report === "string")) {
      if (rawMode) return { hasNative: true, node: rawPre() };
      const wrap = makeEl("div", "attempt-block");
      const candidates = Array.isArray(obj.candidates) ? obj.candidates : [];
      const notChecked = Array.isArray(obj.not_checked) ? obj.not_checked : [];
      const previous = Array.isArray(obj.previous) ? obj.previous : [];
      const chips = [candidates.length + (candidates.length === 1 ? " candidate" : " candidates")];
      if (previous.length) chips.push(previous.length + " previous");
      if (notChecked.length) chips.push(notChecked.length + " not checked");
      wrap.append(makeSummaryBar(chips));

      if (candidates.length) {
        const list = makeEl("div", "cand-list");
        for (const cand of candidates) {
          const rec = cand && typeof cand === "object" ? cand : {};
          const card = makeEl("div", "cand-card");
          const head = makeEl("div", "cand-head");
          const idRow = makeEl("div", "cand-id-row");
          if (rec.id !== undefined) idRow.append(makeEl("span", "cand-id", String(rec.id)));
          const loc = rec.file ? String(rec.file) + (rec.line !== undefined ? ":" + String(rec.line) : "") : "";
          if (loc) idRow.append(makeEl("span", "cand-loc", loc));
          head.append(idRow);

          const pills = makeEl("div", "cand-pills");
          if (rec.confidence) pills.append(makeStatusBadge(String(rec.confidence)));
          if (rec.reach) pills.append(makeStatusBadge(String(rec.reach)));
          if (pills.children.length) head.append(pills);
          card.append(head);

          for (const [label, val] of [
            ["Scenario", rec.scenario],
            ["Consequence", rec.consequence],
            ["Reasoning", rec.reasoning],
            ["To settle", rec.settle],
          ]) {
            if (!val) continue;
            const field = makeEl("div", "cand-field");
            field.append(makeEl("span", "cand-field-label", label), document.createTextNode(String(val)));
            card.append(field);
          }
          list.append(card);
        }
        wrap.append(list);
      } else {
        wrap.append(makeEl("div", "quiet", "No candidates reported."));
      }

      if (previous.length) {
        wrap.append(makeEl("div", "sub-section-label", "Previous findings"));
        const prevRows = previous.map((p) => {
          const rec = p && typeof p === "object" ? p : {};
          return [
            makeEl("span", "cell-mono", String(rec.id ?? "")),
            makeStatusBadge(String(rec.verdict ?? "unknown")),
            String(rec.evidence ?? ""),
          ];
        });
        wrap.append(makeStructuredTable(["ID", "Verdict", "Evidence"], prevRows));
      }

      if (notChecked.length) {
        wrap.append(makeEl("div", "sub-section-label", "Not checked"));
        const pills = makeEl("div", "finding-pills");
        for (const item of notChecked) pills.append(makeEl("span", "finding-pill", String(item)));
        wrap.append(pills);
      }

      if (typeof obj.report === "string" && obj.report) {
        wrap.append(makeEl("div", "sub-section-label", "Report"));
        wrap.append(makeEl("pre", "code-block", obj.report));
      }
      return { hasNative: true, node: wrap };
    }

    // 4. merge*: { groups: [{ group?: "G1", findings: [1, 2] }] }
    if (id.startsWith("merge") && Array.isArray(obj.groups)) {
      if (rawMode) return { hasNative: true, node: rawPre() };
      const wrap = makeEl("div", "attempt-block");
      const totalFindings = obj.groups.reduce((sum, g) => sum + (g && Array.isArray(g.findings) ? g.findings.length : 0), 0);
      wrap.append(makeSummaryBar([
        obj.groups.length + (obj.groups.length === 1 ? " group" : " groups"),
        totalFindings + (totalFindings === 1 ? " finding" : " findings"),
      ]));
      const list = makeEl("div", "group-list");
      obj.groups.forEach((g, idx) => {
        const rec = g && typeof g === "object" ? g : {};
        const row = makeEl("div", "group-row");
        row.append(makeEl("span", "group-name", rec.group ? String(rec.group) : "Group " + String(idx + 1)));
        const pills = makeEl("div", "finding-pills");
        for (const f of Array.isArray(rec.findings) ? rec.findings : []) {
          pills.append(makeEl("span", "finding-pill", "#" + String(f)));
        }
        row.append(pills);
        list.append(row);
      });
      wrap.append(list);
      return { hasNative: true, node: wrap };
    }

    // 5. probe-*: { rows: [{ id, verdict, evidence, file?, line?, title?, same_as?, reopened? }] }
    if (id.startsWith("probe-") && Array.isArray(obj.rows)) {
      if (rawMode) return { hasNative: true, node: rawPre() };
      const wrap = makeEl("div", "attempt-block");
      const tally = new Map();
      for (const r of obj.rows) {
        const v = r && r.verdict ? String(r.verdict) : "unknown";
        tally.set(v, (tally.get(v) || 0) + 1);
      }
      wrap.append(makeSummaryBar([...tally.entries()].map(([v, count]) => count + " " + v)));
      const rows = obj.rows.map((r) => {
        const rec = r && typeof r === "object" ? r : {};
        const idCell = makeEl("div");
        idCell.append(makeEl("span", "cell-mono", String(rec.id ?? "")));
        if (rec.file) {
          idCell.append(makeEl("span", "cell-sub cell-mono", String(rec.file) + (rec.line !== undefined ? ":" + String(rec.line) : "")));
        }
        if (rec.same_as) idCell.append(makeEl("span", "cell-sub", "same as " + String(rec.same_as)));
        if (rec.reopened) idCell.append(makeEl("span", "cell-sub", "reopened"));

        const evCell = makeEl("div");
        if (rec.title) evCell.append(makeEl("span", "cell-title", String(rec.title)));
        evCell.append(document.createTextNode(String(rec.evidence ?? "")));
        return [idCell, makeStatusBadge(String(rec.verdict ?? "unknown")), evCell];
      });
      wrap.append(makeStructuredTable(["ID", "Verdict", "Evidence"], rows));
      return { hasNative: true, node: wrap };
    }

    // 6. gate-*: { rows: [{ group, verdict, impact?, evidence, introduced?, kind?, origin? }] }
    if (id.startsWith("gate-") && Array.isArray(obj.rows)) {
      if (rawMode) return { hasNative: true, node: rawPre() };
      const wrap = makeEl("div", "attempt-block");
      const tally = new Map();
      for (const r of obj.rows) {
        const v = r && r.verdict ? String(r.verdict) : "unknown";
        tally.set(v, (tally.get(v) || 0) + 1);
      }
      wrap.append(makeSummaryBar([...tally.entries()].map(([v, count]) => count + " " + v)));
      const rows = obj.rows.map((r) => {
        const rec = r && typeof r === "object" ? r : {};
        const grpCell = makeEl("div");
        grpCell.append(makeEl("span", "cell-mono", String(rec.group ?? "")));
        const tags = [];
        if (rec.kind) tags.push(String(rec.kind));
        if (rec.introduced) tags.push(String(rec.introduced));
        if (tags.length) grpCell.append(makeEl("span", "cell-sub", tags.join(" · ")));

        const verdCell = makeEl("div", "cand-pills");
        verdCell.append(makeStatusBadge(String(rec.verdict ?? "unknown")));
        if (rec.impact) verdCell.append(makeStatusBadge(String(rec.impact).toLowerCase(), String(rec.impact)));

        const detCell = makeEl("div");
        detCell.append(document.createTextNode(String(rec.evidence ?? "")));
        if (rec.origin) detCell.append(makeEl("span", "cell-origin", String(rec.origin)));
        return [grpCell, verdCell, detCell];
      });
      wrap.append(makeStructuredTable(["Group", "Verdict", "Details"], rows));
      return { hasNative: true, node: wrap };
    }

    // 7. suggest-*: { rows: [{ id, start_line, end_line, replacement } | { id, none: reason }] }
    if (id.startsWith("suggest-") && Array.isArray(obj.rows)) {
      if (rawMode) return { hasNative: true, node: rawPre() };
      const wrap = makeEl("div", "attempt-block");
      let fixes = 0, declined = 0;
      for (const r of obj.rows) {
        if (r && r.none) declined++;
        else fixes++;
      }
      wrap.append(makeSummaryBar([fixes + (fixes === 1 ? " fix" : " fixes"), declined + " declined"]));
      const list = makeEl("div", "fix-list");
      for (const r of obj.rows) {
        const rec = r && typeof r === "object" ? r : {};
        const card = makeEl("div", "fix-card");
        const head = makeEl("div", "fix-card-head");
        const left = makeEl("div", "cand-id-row");
        left.append(makeEl("span", "cand-id", String(rec.id ?? "")));
        if (rec.none) {
          left.append(makeStatusBadge("declined"));
          head.append(left);
          card.append(head);
          card.append(makeEl("div", "fix-card-body", String(rec.none)));
        } else {
          left.append(makeStatusBadge("fix"));
          head.append(left);
          if (rec.start_line !== undefined) {
            const range = rec.end_line !== undefined && rec.end_line !== rec.start_line
              ? "L" + String(rec.start_line) + "–L" + String(rec.end_line)
              : "L" + String(rec.start_line);
            head.append(makeEl("span", "node-pill num", range));
          }
          card.append(head);
          card.append(makeEl("pre", "code-block", String(rec.replacement ?? "")));
        }
        list.append(card);
      }
      wrap.append(list);
      return { hasNative: true, node: wrap };
    }

    return { hasNative: false, node: rawPre() };
  }

  function renderStepSessions(step) {
    const count = Number(step.sessions) || 0;
    if (count <= 0) return [];
    const stepId = String(step.id);
    const inputsOpen = openInputsSteps.has(stepId);
    const outputOpen = openOutputSteps.has(stepId);
    const cached = sessionCache.get(stepId);

    // If either section is open and the step advanced (or the review finished), refresh session data in the background.
    if ((inputsOpen || outputOpen) && (!cached || (cached.status === "loaded"
      && (cached.fetchedState !== step.state || cached.fetchedCount !== count)))) {
      void ensureStepSessions(step, true);
    }

    const attemptsLabel = count > 1 ? count + " attempts" : "1 attempt";
    const blocks = [];

    // 1. Session Inputs collapsible box
    const inputsBox = makeEl("section", "session-box");
    inputsBox.dataset.sessionSection = "inputs";
    const inputsBtn = makeEl("button", "session-toggle");
    inputsBtn.type = "button";
    inputsBtn.dataset.focus = "inputs:" + stepId;
    inputsBtn.dataset.sectionToggle = "inputs:" + stepId;
    inputsBtn.setAttribute("aria-expanded", inputsOpen ? "true" : "false");
    inputsBtn.addEventListener("click", () => toggleStepInputs(step));
    const inputsLeft = makeEl("span", "session-toggle-left");
    inputsLeft.append(makeEl("span", "session-caret", inputsOpen ? "▾" : "▸"), document.createTextNode("Inputs"));
    inputsBtn.append(inputsLeft, makeEl("span", "session-toggle-meta", "Prompt, files, schema · " + attemptsLabel));
    inputsBox.append(inputsBtn);

    if (inputsOpen) {
      const body = makeEl("div", "session-body");
      if (!cached || cached.status === "loading") {
        body.append(makeEl("div", "quiet", "Loading session inputs…"));
      } else if (cached.status === "error") {
        const errWrap = makeEl("div", "tr-expand-err");
        errWrap.append(
          makeEl("span", "", cached.error),
          makeButton("Retry", "btn-sm", () => void ensureStepSessions(step, false)),
        );
        body.append(errWrap);
      } else if (cached.notKept || !cached.sessions || !cached.sessions.length) {
        body.append(makeEl("div", "quiet", "No session inputs were kept for this step."));
      } else {
        for (const sess of cached.sessions) {
          const att = makeEl("div", "attempt-block");
          const attHead = makeEl("div", "attempt-head");
          const attTitle = cached.sessions.length > 1 ? "Attempt " + String(sess.attempt ?? "") : "Session";
          attHead.append(makeEl("span", "attempt-title", attTitle));
          const attMetaParts = [];
          const rText = formatRoute(sess.route);
          if (rText) attMetaParts.push(rText);
          if (sess.container) attMetaParts.push(String(sess.container));
          if (attMetaParts.length) attHead.append(makeEl("span", "cell-mono", attMetaParts.join(" · ")));
          if (sess.startedAt) attHead.append(makeTimeElement(sess.startedAt));
          att.append(attHead);

          // Prompt
          const promptHead = makeEl("div", "sub-section-head");
          promptHead.append(makeEl("span", "sub-section-label", "Prompt"));
          att.append(promptHead, makeEl("pre", "code-block", String(sess.prompt ?? "")));

          // Placed files
          const files = Array.isArray(sess.files) ? sess.files : [];
          const filesHead = makeEl("div", "sub-section-head");
          filesHead.append(
            makeEl("span", "sub-section-label", "Placed files"),
            makeEl("span", "count-pill", String(files.length)),
          );
          att.append(filesHead);
          if (files.length) {
            const fileList = makeEl("div", "file-list");
            for (const f of files) {
              const card = makeEl("div", "file-card");
              const fPath = String(f.path ?? "");
              const fText = String(f.text ?? "");
              const isDir = fPath.endsWith("/");
              const isEmpty = !isDir && fText === "";
              const fHead = makeEl("div", "file-card-head");
              fHead.append(makeEl("span", "", fPath));
              if (isDir) fHead.append(makeEl("span", "file-empty-tag", "empty directory"));
              else if (isEmpty) fHead.append(makeEl("span", "file-empty-tag", "empty"));
              card.append(fHead);
              if (!isDir && !isEmpty) {
                card.append(makeEl("pre", "code-block", fText));
              }
              fileList.append(card);
            }
            att.append(fileList);
          } else {
            att.append(makeEl("div", "quiet", "No files placed."));
          }

          // Output schema
          if (sess.schema !== undefined) {
            const schemaHead = makeEl("div", "sub-section-head");
            schemaHead.append(makeEl("span", "sub-section-label", "Output schema"));
            att.append(schemaHead, makeEl("pre", "code-block", formatJsonValue(sess.schema)));
          }

          body.append(att);
        }
      }
      inputsBox.append(body);
    }
    blocks.push(inputsBox);

    // 2. Session Output collapsible box
    const outputBox = makeEl("section", "session-box");
    outputBox.dataset.sessionSection = "output";
    const outputBtn = makeEl("button", "session-toggle");
    outputBtn.type = "button";
    outputBtn.dataset.focus = "output:" + stepId;
    outputBtn.dataset.sectionToggle = "output:" + stepId;
    outputBtn.setAttribute("aria-expanded", outputOpen ? "true" : "false");
    outputBtn.addEventListener("click", () => toggleStepOutput(step));
    const outputLeft = makeEl("span", "session-toggle-left");
    outputLeft.append(makeEl("span", "session-caret", outputOpen ? "▾" : "▸"), document.createTextNode("Output"));
    outputBtn.append(outputLeft, makeEl("span", "session-toggle-meta", "Submitted result · " + attemptsLabel));
    outputBox.append(outputBtn);

    if (outputOpen) {
      const body = makeEl("div", "session-body");
      if (!cached || cached.status === "loading") {
        body.append(makeEl("div", "quiet", "Loading submitted output…"));
      } else if (cached.status === "error") {
        const errWrap = makeEl("div", "tr-expand-err");
        errWrap.append(
          makeEl("span", "", cached.error),
          makeButton("Retry", "btn-sm", () => void ensureStepSessions(step, false)),
        );
        body.append(errWrap);
      } else if (cached.notKept || !cached.sessions || !cached.sessions.length) {
        body.append(makeEl("div", "quiet", "No session output was kept for this step."));
      } else {
        for (const sess of cached.sessions) {
          const att = makeEl("div", "attempt-block");
          const rawKey = stepId + ":" + String(sess.attempt ?? 1);
          const isRaw = rawOutputKeys.has(rawKey);
          const rendered = sess.result === undefined ? null : renderStructuredOutput(stepId, sess.result, isRaw);

          const attHead = makeEl("div", "attempt-head");
          const titleText = cached.sessions.length > 1 ? "Attempt " + String(sess.attempt ?? "") : "Submitted result";
          attHead.append(makeEl("span", "attempt-title", titleText));
          if (rendered && rendered.hasNative) {
            const rawBtn = makeEl("button", "view-toggle-btn", isRaw ? "Formatted" : "Raw JSON");
            rawBtn.type = "button";
            rawBtn.dataset.focus = "raw:" + rawKey;
            rawBtn.dataset.rawToggle = rawKey;
            rawBtn.setAttribute("aria-pressed", isRaw ? "true" : "false");
            rawBtn.addEventListener("click", () => {
              if (rawOutputKeys.has(rawKey)) rawOutputKeys.delete(rawKey);
              else rawOutputKeys.add(rawKey);
              if (currentDetails) renderDetails(currentDetails);
            });
            attHead.append(rawBtn);
          }
          att.append(attHead);

          if (!rendered) {
            // a running step's last attempt can still submit
            const pending = step.state === "running" && sess === cached.sessions.at(-1);
            att.append(makeEl("div", "quiet", pending ? "No result submitted yet." : "No result submitted for this attempt."));
          } else {
            att.append(rendered.node);
          }
          body.append(att);
        }
      }
      outputBox.append(body);
    }
    blocks.push(outputBox);

    return blocks;
  }

  /* ==================== Host Details & Stage Summaries ==================== */

  function renderDetailsBlocks(detailsList) {
    if (!Array.isArray(detailsList) || !detailsList.length) return [];
    const blocks = [];
    for (const detail of detailsList) {
      const items = Array.isArray(detail.items) ? detail.items : [];
      const sec = makeEl("section", "detail-block");
      const head = makeEl("div", "detail-head");
      head.append(
        makeEl("span", "detail-title", String(detail.title ?? "Details")),
        makeEl("span", "count-pill", String(items.length)),
      );
      sec.append(head);

      if (!items.length) {
        sec.append(makeEl("div", "quiet", "None."));
        blocks.push(sec);
        continue;
      }

      const hasState = items.some((it) => Boolean(it.state));
      const hasCounts = items.some((it) => Boolean(formatCounts(it.counts)));
      const hasDur = items.some((it) => it.durationMs !== undefined);
      const hasNote = items.some((it) => Boolean(it.note));

      const headers = ["Item"];
      if (hasState) headers.push("State");
      if (hasCounts) headers.push("Counts");
      if (hasDur) headers.push("Duration");
      if (hasNote) headers.push("Note");

      const rows = items.map((it) => {
        const row = [makeEl("span", "cell-mono", String(it.name ?? ""))];
        if (hasState) row.push(it.state ? makeStatusBadge(String(it.state)) : "—");
        if (hasCounts) row.push(makeEl("span", "num", formatCounts(it.counts) || "—"));
        if (hasDur) row.push(makeEl("span", "num", it.durationMs !== undefined ? formatDetailDuration(it.durationMs) : "—"));
        if (hasNote) row.push(it.note ? String(it.note) : "—");
        return row;
      });
      sec.append(makeStructuredTable(headers, rows));
      blocks.push(sec);
    }
    return blocks;
  }

  function buildStageSummaryChips(stage) {
    const chips = [];
    const steps = Array.isArray(stage.steps) ? stage.steps : [];
    const details = Array.isArray(stage.details) ? stage.details : [];
    const cText = formatCounts(stage.counts);
    if (cText) chips.push("flow: " + cText);

    if (stage.id === "lenses" && steps.length) {
      const topLenses = steps.filter((s) => !s.parent);
      const chosen = topLenses.filter((s) => s.state !== "skipped");
      const skipped = topLenses.filter((s) => s.state === "skipped");
      const candidates = topLenses.reduce((sum, s) => sum + (s.counts && typeof s.counts.out === "number" ? s.counts.out : 0), 0);
      chips.push(chosen.length + " chosen", skipped.length + " skipped");
      if (candidates > 0 || stage.state === "done") chips.push(candidates + (candidates === 1 ? " candidate" : " candidates"));
      const running = chosen.filter((s) => s.state === "running").length;
      const failed = chosen.filter((s) => s.state === "failed").length;
      if (running) chips.push(running + " running");
      if (failed) chips.push(failed + " failed");
      return chips;
    }

    // Tally item states or numeric counts from the first structured detail section (e.g. select, analysis, truth, gate, publish)
    for (const detail of details) {
      const items = Array.isArray(detail.items) ? detail.items : [];
      const stateCounts = new Map();
      for (const it of items) {
        if (it.state) stateCounts.set(String(it.state), (stateCounts.get(String(it.state)) || 0) + 1);
      }
      if (stateCounts.size) {
        for (const [st, n] of stateCounts) chips.push(n + " " + st);
        break;
      }
      const namedCounts = items.filter((it) => it.counts && typeof it.counts.out === "number");
      if (namedCounts.length && namedCounts.length <= 6) {
        for (const it of namedCounts) chips.push(String(it.counts.out) + " " + String(it.name));
        break;
      }
    }

    if (!chips.length && steps.length) {
      const stepStates = new Map();
      for (const s of steps) {
        const st = String(s.state ?? "pending");
        stepStates.set(st, (stepStates.get(st) || 0) + 1);
      }
      for (const [st, n] of stepStates) chips.push(n + " " + st);
    }
    return chips;
  }

  function renderLensesSummary(stage) {
    const steps = Array.isArray(stage.steps) ? stage.steps : [];
    const scoutsByParent = new Map();
    const lenses = [];
    for (const s of steps) {
      if (s.parent) scoutsByParent.set(s.parent, s);
      else lenses.push(s);
    }
    if (!lenses.length) return null;

    const sec = makeEl("section", "detail-block");
    const head = makeEl("div", "detail-head");
    head.append(makeEl("span", "detail-title", "Lenses"), makeEl("span", "count-pill", String(lenses.length)));
    sec.append(head);

    const rows = lenses.map((lens) => {
      const nameCell = makeEl("div");
      const jump = makeButton(String(lens.label ?? lens.id), "link-btn cell-mono", () => selectNode("step:" + String(lens.id)), "stage-step:" + String(lens.id));
      nameCell.append(jump);
      const rText = formatRoute(lens.route);
      if (rText) nameCell.append(makeEl("span", "cell-sub cell-mono", rText));
      const tText = formatTotalsTokensCompact(lens.totals);
      const costText = formatTotalsCostCompact(lens.totals);
      const usageLine = [tText, costText].filter(Boolean).join(" · ");
      if (usageLine) nameCell.append(makeEl("span", "cell-sub num", usageLine));
      const scout = scoutsByParent.get(lens.id);
      if (scout) {
        const scoutMeta = ["scout: " + String(scout.state ?? "pending")];
        if (scout.durationMs !== undefined) scoutMeta.push(formatDuration(scout.durationMs));
        nameCell.append(makeEl("span", "cell-sub", scoutMeta.join(" · ")));
      }
      if (lens.note) nameCell.append(makeEl("span", "cell-sub", String(lens.note)));

      const stateCell = makeEl("div", "cand-pills");
      if (lens.state === "skipped") {
        stateCell.append(makeStatusBadge("skipped"));
      } else {
        stateCell.append(makeStatusBadge("chosen"), makeStatusBadge(String(lens.state ?? "pending")));
      }

      const candText = lens.counts && lens.counts.out !== undefined ? String(lens.counts.out) : "—";
      const durText = lens.durationMs !== undefined ? formatDuration(lens.durationMs) : "—";
      return [nameCell, stateCell, makeEl("span", "num", candText), makeEl("span", "num", durText)];
    });

    sec.append(makeStructuredTable(["Lens", "State", "Candidates", "Duration"], rows));
    return sec;
  }

  function renderStageStepsList(stage) {
    const steps = Array.isArray(stage.steps) ? stage.steps : [];
    if (!steps.length) return null;
    const sec = makeEl("section", "detail-block");
    const head = makeEl("div", "detail-head");
    head.append(makeEl("span", "detail-title", "Steps"), makeEl("span", "count-pill", String(steps.length)));
    sec.append(head);

    const list = makeEl("div", "stage-step-list");
    for (const step of steps) {
      const btn = makeEl("button", "stage-step-btn");
      btn.type = "button";
      btn.dataset.focus = "stage-step:" + String(step.id);
      btn.addEventListener("click", () => selectNode("step:" + String(step.id)));

      const top = makeEl("div", "stage-step-top");
      const left = makeEl("span", "graph-node-label");
      left.append(makeStateDot(step.state), document.createTextNode(String(step.label ?? step.id)));
      top.append(left, makeStatusBadge(step.state));
      btn.append(top);

      const meta = makeEl("div", "stage-step-meta");
      const rText = formatRoute(step.route);
      if (rText) meta.append(makeEl("span", "cell-mono", rText));
      if (step.durationMs !== undefined) meta.append(makeEl("span", "num", formatDuration(step.durationMs)));
      const cText = formatCounts(step.counts);
      if (cText) meta.append(makeEl("span", "node-pill", cText));
      const tText = formatTotalsTokensCompact(step.totals);
      if (tText) meta.append(makeEl("span", "node-pill", tText));
      const costText = formatTotalsCostCompact(step.totals);
      if (costText) meta.append(makeEl("span", "node-pill node-pill-cost", costText));
      if (meta.children.length) btn.append(meta);
      if (step.note) btn.append(makeEl("div", "graph-node-note", step.note));
      list.append(btn);
    }
    sec.append(list);
    return sec;
  }

  function renderTotalsCard(title, totals) {
    if (!totals) return null;
    const card = makeEl("div", "usage-card");
    const head = makeEl("div", "usage-card-head");
    head.append(makeEl("span", "usage-card-title", title));
    const pillText = formatTotalsCostCompact(totals);
    if (pillText) head.append(makeEl("span", "node-pill node-pill-cost", pillText));
    card.append(head);

    const table = makeEl("table", "facts");
    const tbody = makeEl("tbody");
    addFact(tbody, "Sessions", String(totals.sessions ?? 0));
    const reported = totalsReported(totals);
    addFact(tbody, "Uncached input", reported ? formatNumber(totals.input) : "not reported");
    addFact(tbody, "Cache read", reported ? formatNumber(totals.cacheRead) : "not reported");
    addFact(tbody, "Cache write", reported ? formatNumber(totals.cacheWrite) : "not reported");
    addFact(tbody, "Output", reported ? formatOutputTokens(totals.output, totals.reasoning) : "not reported");
    addFact(tbody, "Estimated cost", formatTotalsCost(totals));
    if (Array.isArray(totals.unpriced) && totals.unpriced.length) {
      addFact(tbody, "Unpriced", totals.unpriced.join(", "));
    }
    if (totals.unreported) addFact(tbody, "Usage not reported", formatSessions(totals.unreported));
    table.append(tbody);
    card.append(table);
    return card;
  }

  function renderStepUsage(step) {
    const usage = Array.isArray(step.usage) ? step.usage : [];
    const totals = step.totals || null;
    if (!totals && !usage.length) return null;

    const sec = makeEl("section", "detail-block usage-section");
    const head = makeEl("div", "detail-head");
    head.append(makeEl("span", "detail-title", "Usage"));
    if (usage.length) {
      head.append(makeEl("span", "count-pill", formatSessions(usage.length)));
    }
    sec.append(head);

    // one session on one model: its own table already shows the totals
    const single = usage.length === 1 && Array.isArray(usage[0].models) && usage[0].models.length === 1;
    if (totals && !single) {
      const totalsCard = renderTotalsCard("Step totals", totals);
      if (totalsCard) sec.append(totalsCard);
    }

    usage.forEach((sess, idx) => {
      const card = makeEl("div", "usage-card");
      const cardHead = makeEl("div", "usage-card-head");
      const title = usage.length > 1 ? "Session " + String(idx + 1) : "Session";
      cardHead.append(makeEl("span", "usage-card-title", title));
      const metaParts = [String(sess.harness ?? "")];
      if (sess.account) metaParts.push(String(sess.account));
      const metaText = metaParts.filter(Boolean).join(" · ");
      if (metaText) cardHead.append(makeEl("span", "cell-mono", metaText));
      card.append(cardHead);

      const sessTable = makeEl("table", "facts");
      const sessBody = makeEl("tbody");
      addFact(sessBody, "Compactions", formatCompactions(sess.compactions));
      if (sess.weeklyQuota) addFact(sessBody, "Weekly quota", formatWeeklyQuota(sess.weeklyQuota));
      sessTable.append(sessBody);
      card.append(sessTable);

      const models = Array.isArray(sess.models) ? sess.models : [];
      for (const m of models) {
        const modelBlock = makeEl("div", "usage-model");
        const modelHead = makeEl("div", "usage-model-head");
        modelHead.append(makeEl("span", "cell-mono usage-model-name", String(m.model ?? "")));
        const costText = sess.unreported ? "not reported" : m.cost ? formatCost(m.cost) : "unpriced";
        modelHead.append(makeEl("span", "node-pill node-pill-cost", costText));
        modelBlock.append(modelHead);

        const mTable = makeEl("table", "facts");
        const mBody = makeEl("tbody");
        const count = (n) => (sess.unreported ? "not reported" : formatNumber(n));
        addFact(mBody, "Uncached input", count(m.input));
        addFact(mBody, "Cache read", count(m.cacheRead));
        addFact(mBody, "Cache write", count(m.cacheWrite));
        addFact(mBody, "Output", sess.unreported ? "not reported" : formatOutputTokens(m.output, m.reasoning));
        addFact(mBody, "Context window", m.contextWindow !== undefined && m.contextWindow !== null ? formatNumber(m.contextWindow) : "not reported");
        addFact(mBody, "Peak context", m.peakContext !== undefined && m.peakContext !== null ? formatNumber(m.peakContext) : "not reported");
        addFact(mBody, "Context tier", sess.unreported ? "not reported" : m.tier ? String(m.tier) : "unpriced");
        addFact(mBody, "Estimated cost", costText);
        mTable.append(mBody);
        modelBlock.append(mTable);
        card.append(modelBlock);
      }

      sec.append(card);
    });

    return sec;
  }

  function renderStageUsage(stage) {
    if (!stage.totals) return null;
    const sec = makeEl("section", "detail-block usage-section");
    const head = makeEl("div", "detail-head");
    head.append(makeEl("span", "detail-title", "Usage"));
    sec.append(head);
    const card = renderTotalsCard("Stage totals", stage.totals);
    if (card) sec.append(card);
    return sec;
  }

  function findSelection(details, key) {
    if (!key) return null;
    const stages = Array.isArray(details.stages) ? details.stages : [];
    const containers = Array.isArray(details.containers) ? details.containers : [];
    if (key.startsWith("step:")) {
      const id = key.slice(5);
      for (const stage of stages) {
        const steps = Array.isArray(stage.steps) ? stage.steps : [];
        const step = steps.find((s) => s.id === id);
        if (step) return { type: "step", step, stage };
      }
    } else if (key.startsWith("stage:")) {
      const id = key.slice(6);
      const stage = stages.find((s) => s.id === id);
      if (stage) return { type: "stage", stage };
    } else if (key.startsWith("container:")) {
      const name = key.slice(10);
      const container = containers.find((c) => c.name === name);
      if (container) return { type: "container", container };
    }
    return null;
  }

  function renderInspector(details) {
    const workspace = byId("details-workspace");
    const panel = byId("node-panel");
    const selection = findSelection(details, selectedNodeKey);

    if (!selection) {
      panel.hidden = true;
      panel.replaceChildren();
      workspace.className = "details-workspace";
      return;
    }

    // Read transcript scroll numbers BEFORE replacing the DOM; keep only plain numbers, never DOM refs.
    const scrollState = new Map();
    if (typeof panel.querySelectorAll === "function") {
      for (const el of panel.querySelectorAll("[data-transcript-key]")) {
        const k = el.dataset.transcriptKey;
        if (!k) continue;
        const top = Number(el.scrollTop) || 0;
        const height = Number(el.scrollHeight) || 0;
        const client = Number(el.clientHeight) || 0;
        const atBottom = height > 0 && (height - top - client) <= 8;
        scrollState.set(k, { top, atBottom });
      }
    }

    workspace.className = "details-workspace has-panel";
    // a poll would wipe text the operator is selecting in this node's transcript: leave the panel until it is done
    const picked = typeof getSelection === "function" ? getSelection() : null;
    if (panel.dataset.node === selectedNodeKey && picked && !picked.isCollapsed && panel.contains(picked.anchorNode)) return;
    panel.dataset.node = selectedNodeKey;
    panel.hidden = false;
    panel.replaceChildren();

    const head = makeEl("div", "inspector-head");
    const titleWrap = makeEl("div", "inspector-title-wrap");
    const titleRow = makeEl("div", "inspector-title-row");

    const closeBtn = makeEl("button", "inspector-close", "×");
    closeBtn.type = "button";
    closeBtn.dataset.focus = "inspector:close";
    closeBtn.setAttribute("aria-label", "Close task details");
    closeBtn.addEventListener("click", () => {
      // focus goes back to the node or container pill that opened the panel
      const opener = inspectorOpenerKey || selectedNodeKey;
      selectNode("");
      [...byId("details").querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === opener)?.focus();
    });

    const body = makeEl("div", "inspector-body");

    if (selection.type === "step") {
      const { step, stage } = selection;
      titleRow.append(makeEl("h3", "", String(step.label ?? step.id)), makeStatusBadge(step.state));
      titleWrap.append(titleRow, makeEl("div", "inspector-subtitle", String(stage.label ?? stage.id) + " · " + String(step.id)));
      head.append(titleWrap, closeBtn);
      panel.append(head);

      const factsTable = makeEl("table", "facts");
      const tbody = makeEl("tbody");
      addFact(tbody, "State", makeStatusBadge(step.state));
      const routeText = formatRoute(step.route);
      if (routeText) addFact(tbody, "Route", makeEl("span", "route-tag", routeText));
      if (step.durationMs !== undefined) addFact(tbody, "Duration", formatDuration(step.durationMs));
      if (step.startedAt) addFact(tbody, "Started", makeTimeElement(step.startedAt));
      if (step.finishedAt) addFact(tbody, "Finished", makeTimeElement(step.finishedAt));
      const cText = formatCounts(step.counts);
      if (cText) addFact(tbody, "Counts", cText);
      if (step.sessions && Number(step.sessions) > 1) addFact(tbody, "Sessions", String(step.sessions) + " attempts");
      if (tbody.children.length) {
        factsTable.append(tbody);
        body.append(factsTable);
      }

      if (step.note) {
        body.append(makeEl("div", "inspector-note", step.note));
      }

      const stepUsageEl = renderStepUsage(step);
      if (stepUsageEl) body.append(stepUsageEl);

      for (const sessionEl of renderStepSessions(step)) {
        body.append(sessionEl);
      }

      const attached = containersForStep(details, step);
      if (attached.length) {
        // Put the container the operator clicked first so its own state and log are immediately visible.
        const ordered = focusedContainerName
          ? [...attached.filter((item) => item.name === focusedContainerName), ...attached.filter((item) => item.name !== focusedContainerName)]
          : attached;
        const sec = makeEl("div", "container-section");
        sec.append(makeEl("h3", "", "Containers"));
        for (const item of ordered) {
          if (!item.container) {
            sec.append(renderMissingContainerCard(item.name));
          } else {
            const focused = focusedContainerName === item.name;
            sec.append(renderContainerCard(item.container, step.id, { isFocused: focused, showAllEntries: focused }));
          }
        }
        body.append(sec);
      } else if (step.state !== "skipped" && step.state !== "pending") {
        body.append(makeEl("div", "quiet", "No containers attached to this step."));
      }
    } else if (selection.type === "stage") {
      const { stage } = selection;
      titleRow.append(makeEl("h3", "", String(stage.label ?? stage.id)), makeStatusBadge(stage.state));
      titleWrap.append(titleRow, makeEl("div", "inspector-subtitle", "Stage · " + String(stage.id)));
      head.append(titleWrap, closeBtn);
      panel.append(head);

      const factsTable = makeEl("table", "facts");
      const tbody = makeEl("tbody");
      addFact(tbody, "State", makeStatusBadge(stage.state));
      if (stage.durationMs !== undefined) addFact(tbody, "Duration", formatDuration(stage.durationMs));
      if (stage.startedAt) addFact(tbody, "Started", makeTimeElement(stage.startedAt));
      if (stage.finishedAt) addFact(tbody, "Finished", makeTimeElement(stage.finishedAt));
      const cText = formatCounts(stage.counts);
      if (cText) addFact(tbody, "Counts", cText);
      const steps = Array.isArray(stage.steps) ? stage.steps : [];
      if (steps.length) addFact(tbody, "Steps", String(steps.length));
      if (tbody.children.length) {
        factsTable.append(tbody);
        body.append(factsTable);
      }

      const stageUsageEl = renderStageUsage(stage);
      if (stageUsageEl) body.append(stageUsageEl);

      const summaryChips = buildStageSummaryChips(stage);
      if (summaryChips.length) {
        body.append(makeSummaryBar(summaryChips));
      }
      if (stage.note) {
        body.append(makeEl("div", "inspector-note", stage.note));
      }

      const detailBlocks = renderDetailsBlocks(stage.details);
      for (const detailEl of detailBlocks) body.append(detailEl);

      if (stage.id === "lenses" && steps.length) {
        const lensesTable = renderLensesSummary(stage);
        if (lensesTable) body.append(lensesTable);
      } else if (steps.length) {
        const stepsList = renderStageStepsList(stage);
        if (stepsList) body.append(stepsList);
      }

      const stageContainers = containersForStage(details, stage);
      if (stageContainers.length) {
        const stepIdSet = new Set(steps.map((s) => s.id));
        const ordered = focusedContainerName
          ? [...stageContainers.filter((item) => item.name === focusedContainerName), ...stageContainers.filter((item) => item.name !== focusedContainerName)]
          : stageContainers;
        const sec = makeEl("div", "container-section");
        sec.append(makeEl("h3", "", "Containers"));
        for (const item of ordered) {
          const c = item.container;
          if (!c) {
            sec.append(renderMissingContainerCard(item.name));
            continue;
          }
          const isFocused = focusedContainerName === item.name;
          const isStageOnly = !(Array.isArray(c.steps) && c.steps.some((sid) => stepIdSet.has(sid)))
            && !steps.some((s) => Array.isArray(s.containers) && s.containers.includes(item.name));
          const showFull = isFocused || isStageOnly || ordered.length <= 2 || openStageContainers.has(c.name);
          if (showFull) {
            sec.append(renderContainerCard(c, "", { isFocused, showAllEntries: true }));
          } else {
            const row = makeEl("div", "stage-container-row");
            const left = makeEl("div", "cand-id-row");
            const dotState = c.state === "running" ? "running"
              : c.state === "dead" || (c.state === "exited" && c.exitCode !== undefined && c.exitCode !== 0) ? "failed"
              : c.state === "exited" ? "done" : "pending";
            left.append(makeStateDot(dotState), makeEl("span", "container-name", String(c.name)));
            const rText = formatRoute(c.route) || String(c.role ?? "");
            if (rText) left.append(makeEl("span", "container-role-tag", rText));
            left.append(makeStatusBadge(c.state ?? "unknown"));
            row.append(left);
            row.append(makeButton("Show log", "btn-sm btn-ghost", () => {
              openStageContainers.add(c.name);
              if (currentDetails) renderDetails(currentDetails);
            }, "stage-container:" + String(c.name)));
            sec.append(row);
          }
        }
        body.append(sec);
      }

      if (!steps.length && !stage.note && !cText && !detailBlocks.length && !stageContainers.length && !stage.totals) {
        const emptyText = stage.state === "pending"
          ? "Not started yet."
          : stage.state === "skipped"
            ? "Skipped."
            : "No stage details recorded.";
        body.append(makeEl("div", "quiet", emptyText));
      }
    } else if (selection.type === "container") {
      const { container } = selection;
      titleRow.append(makeEl("h3", "", String(container.name ?? "")), makeStatusBadge(container.state ?? "unknown"));
      titleWrap.append(titleRow, makeEl("div", "inspector-subtitle", String(container.role ?? "container")));
      head.append(titleWrap, closeBtn);
      panel.append(head);
      body.append(renderContainerCard(container, "", { isFocused: true, showAllEntries: true }));
    }

    panel.append(body);

    // Restore transcript scroll positions from plain numbers read before DOM replacement.
    // A newly opened transcript starts at the newest line (bottom); subsequent polls follow only when already at the bottom.
    if (typeof panel.querySelectorAll === "function") {
      for (const el of panel.querySelectorAll("[data-transcript-key]")) {
        const saved = scrollState.get(el.dataset.transcriptKey);
        el.scrollTop = !saved || saved.atBottom ? el.scrollHeight : saved.top;
      }
    }
  }

  function renderDetails(details) {
    const root = byId("details");
    const activeEl = document.activeElement;
    const focus = root.contains(activeEl) ? activeEl.dataset.focus : "";

    const titleGroup = byId("details-title-group");
    titleGroup.replaceChildren();
    titleGroup.append(makeOutcomeElement(details.status, details.reason, details.restored));
    if (details.instance) titleGroup.append(makeInstanceBadge(details.instance));
    titleGroup.append(makePrElement(details), makeShaElement(details));

    const actions = byId("details-actions");
    actions.replaceChildren();
    if (details.canCancel) actions.append(makeButton("Cancel", "btn-sm btn-danger", () => control(details, "cancel"), details.id + ":details-cancel"));
    if (details.canRetry && !details.restored && details.status !== "skipped") actions.append(makeButton("Retry", "btn-sm", () => control(details, "retry"), details.id + ":details-retry"));
    actions.append(makeButton("Learnings", "btn-sm btn-ghost", () => openLearningsFor(details.repo), details.id + ":details-learnings"));

    const meta = byId("details-header-meta");
    meta.replaceChildren();
    const primaryMeta = makeEl("div", "details-meta-primary");
    const trig = makeEl("span");
    trig.append(document.createTextNode("Trigger: "), makeEl("strong", "", String(details.action ?? "—")));
    const elap = makeEl("span", "num");
    elap.append(document.createTextNode("Elapsed: "), makeEl("strong", "", formatDuration(details.elapsedMs)));
    const started = makeEl("span");
    started.append(document.createTextNode("Started "), makeTimeElement(details.startedAt));
    primaryMeta.append(trig, elap, started);
    meta.append(primaryMeta);

    const reviewTotals = details.totals || null;
    const reviewQuota = Array.isArray(details.quota) ? details.quota : [];
    if (reviewTotals || reviewQuota.length) {
      const usageStrip = makeEl("div", "details-usage-strip");
      if (reviewTotals) {
        const totalsRow = makeEl("div", "details-usage-row");
        const addMetric = (label, value) => {
          const item = makeEl("span", "num");
          item.append(document.createTextNode(label + ": "), makeEl("strong", "", value));
          totalsRow.append(item);
        };
        addMetric("Estimated cost", formatTotalsCost(reviewTotals));
        if (Array.isArray(reviewTotals.unpriced) && reviewTotals.unpriced.length) {
          addMetric("Unpriced", reviewTotals.unpriced.join(", "));
        }
        addMetric("Sessions", String(reviewTotals.sessions ?? 0));
        const reported = totalsReported(reviewTotals);
        addMetric("Uncached input", reported ? formatNumber(reviewTotals.input) : "not reported");
        addMetric("Cache read", reported ? formatNumber(reviewTotals.cacheRead) : "not reported");
        addMetric("Cache write", reported ? formatNumber(reviewTotals.cacheWrite) : "not reported");
        addMetric("Output", reported ? formatOutputTokens(reviewTotals.output, reviewTotals.reasoning) : "not reported");
        if (reviewTotals.unreported) addMetric("Usage not reported", formatSessions(reviewTotals.unreported));
        usageStrip.append(totalsRow);
      }
      if (reviewQuota.length) {
        const quotaRow = makeEl("div", "details-usage-row");
        for (const q of reviewQuota) {
          const item = makeEl("span", "num");
          item.append(
            document.createTextNode("Weekly quota (" + String(q.account ?? "") + "): "),
            makeEl("strong", "", formatWeeklyQuota(q)),
          );
          quotaRow.append(item);
        }
        usageStrip.append(quotaRow);
      }
      meta.append(usageStrip);
    }

    renderPipeline(details);
    renderContainersStrip(details);
    renderInspector(details);

    if (focus) [...root.querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === focus)?.focus({ preventScroll: true });
  }

  /* ==================== Learnings Editor ==================== */

  const mayDiscard = () => byId("learnings").disabled || byId("learnings").value === savedText || confirm("Discard unsaved learnings?");

  function resetEditor() {
    editorGeneration++;
    loadedRepo = "";
    etag = "";
    savedText = "";
    byId("learnings").disabled = byId("save").disabled = true;
    byId("learnings").value = "";
  }

  async function loadLearnings() {
    if (!mayDiscard()) return;
    resetEditor();
    const generation = editorGeneration;
    const repo = byId("repo").value.trim();
    try {
      const response = await api("/api/learnings/" + repoPath(repo));
      const view = await response.json();
      if (generation !== editorGeneration) return;
      loadedRepo = repo;
      etag = response.headers.get("etag");
      byId("learnings").value = savedText = view.text;
      byId("learnings").disabled = byId("save").disabled = false;
      byId("learning-source").textContent = view.location === "operator" ? "Operator learnings (JSONL)" : "Repository learnings (JSONL)";
      const status = byId("learning-status");
      status.textContent = "";
      status.className = "note";
    } catch (error) {
      if (generation === editorGeneration) {
        const status = byId("learning-status");
        status.textContent = error.message;
        status.className = "note error";
      }
    }
  }

  /* ==================== Event Wiring ==================== */

  byId("login").addEventListener("submit", async (event) => {
    event.preventDefault();
    // a sign-out still under way would clear the new session's cookie: wait for it
    if (signingOut) {
      setLoginStatus("Signing out… try again in a moment.", "notice");
      return;
    }
    const attempt = ++loginGeneration;
    const value = byId("token").value;
    const submitBtn = byId("login-submit");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in…";
    }
    setLoginStatus("");
    try {
      try {
        await api("/api/session", { method: "POST", headers: { authorization: "Bearer " + value } });
        if (attempt !== loginGeneration) return;
        byId("token").value = "";
        setLoginStatus("");
      } catch (error) {
        if (attempt === loginGeneration) {
          const msg = error.status === 401 && error.message === "operator credential required"
            ? "Invalid dashboard token."
            : error.message;
          setLoginStatus(msg);
          // the disabled button dropped focus: back to the field, ready to retype
          const tokenInput = byId("token");
          tokenInput.focus?.();
          tokenInput.select?.();
        }
        return;
      }
      try {
        if (await refresh() && attempt === loginGeneration) signedIn();
      } catch (error) {
        if (attempt !== loginGeneration) return;
        if (error.status === 401) {
          setLoginStatus("This browser did not keep the session cookie. Open the dashboard over HTTPS or at http://127.0.0.1.");
        } else {
          showUnavailable(error);
        }
      }
    } finally {
      if (attempt === loginGeneration && submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign in";
      }
    }
  });

  byId("sign-out").addEventListener("click", async () => {
    if (!mayDiscard()) return;
    signingOut = true;
    const btn = byId("sign-out");
    btn.disabled = true;
    try {
      const sig = timeoutSignal(15000);
      await api("/api/session", sig ? { method: "DELETE", signal: sig } : { method: "DELETE" });
    } catch (error) {
      signingOut = false;
      btn.disabled = false;
      if (!isSignedIn) {
        resetEditor();
        return;
      }
      const msg = "Sign-out failed: " + error.message;
      byId("activity-status").textContent = msg;
      if (openReviewId) byId("details-error").textContent = msg;
      return;
    }
    resetEditor();
    signedOut();
    btn.disabled = false;
    signingOut = false;
  });

  // A session from an earlier visit signs in at once; without one (401), api() has shown the sign-in form.
  refresh().then(
    (rendered) => { if (rendered) signedIn(); },
    (error) => { if (error.status !== 401) showUnavailable(error); },
  );

  byId("back-to-list").addEventListener("click", () => {
    const id = openReviewId;
    closeDetails();
    [...byId("dashboard").querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === id + ":details")?.focus();
  });
  byId("pipeline-scroll")?.addEventListener("scroll", updatePipelineScrollCues);
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", updatePipelineScrollCues);
    // a pasted #review/<id> opens that review; a cleared hash goes back to the list
    window.addEventListener("hashchange", () => {
      if (!isSignedIn) return;
      const id = readHashReviewId();
      if (id && id !== openReviewId) void openDetails(id);
      else if (!id && openReviewId) closeDetails();
    });
  }

  byId("theme-toggle").addEventListener("click", () => {
    themeMode = themeMode === "auto" ? "dark" : themeMode === "dark" ? "light" : "auto";
    if (themeMode === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = themeMode;
    byId("theme-toggle").textContent = themeMode === "auto" ? "Theme: Auto" : themeMode === "dark" ? "Theme: Dark" : "Theme: Light";
  });

  byId("load").addEventListener("submit", (event) => { event.preventDefault(); void loadLearnings(); });
  byId("repo").addEventListener("input", () => {
    if (mayDiscard()) resetEditor();
    else byId("repo").value = loadedRepo;
  });

  byId("save").addEventListener("click", async () => {
    const generation = editorGeneration;
    const text = byId("learnings").value;
    byId("save").disabled = true;
    try {
      const response = await api("/api/learnings/" + repoPath(loadedRepo), {
        method: "PUT",
        headers: { "if-match": etag },
        body: text,
      });
      if (generation !== editorGeneration) return;
      etag = response.headers.get("etag");
      savedText = text;
      byId("learning-source").textContent = "Operator learnings (JSONL)";
      const status = byId("learning-status");
      status.textContent = byId("learnings").value === text ? "Saved for future reviews." : "Saved. Newer edits are still unsaved.";
      status.className = "note ok";
    } catch (error) {
      if (generation === editorGeneration) {
        const status = byId("learning-status");
        status.textContent = error.message;
        status.className = "note error";
      }
    } finally {
      if (generation === editorGeneration) byId("save").disabled = false;
    }
  });
`;
}
