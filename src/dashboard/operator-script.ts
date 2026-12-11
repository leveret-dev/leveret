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
  let detailsAutoScrolled = false;
  let themeMode = "auto";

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
    detailsAutoScrolled = false;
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

  function formatTokensCompact(tokens) {
    if (!tokens) return "";
    const total = (Number(tokens.input) || 0) + (Number(tokens.cachedInput) || 0) + (Number(tokens.output) || 0);
    if (!total) return "";
    return formatCompactNumber(total) + " tok";
  }

  function formatTokensFull(tokens) {
    if (!tokens) return "";
    const parts = [];
    if (tokens.input !== undefined) parts.push(formatNumber(tokens.input) + " in");
    if (tokens.cachedInput) parts.push(formatNumber(tokens.cachedInput) + " cached");
    if (tokens.output !== undefined) parts.push(formatNumber(tokens.output) + " out");
    return parts.join(" · ");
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

  function makeStatusBadge(status) {
    const badge = makeEl("span", "badge state");
    badge.dataset.status = String(status ?? "");
    if (status === "running") badge.append(makeEl("span", "pulse"));
    badge.append(document.createTextNode(String(status ?? "unknown")));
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

  function selectNode(key) {
    selectedNodeKey = key;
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

    const countsText = formatCounts(step.counts);
    const tokensText = formatTokensCompact(step.tokens);
    if (countsText || tokensText) {
      const meta = makeEl("div", "graph-node-meta");
      if (countsText) meta.append(makeEl("span", "node-pill", countsText));
      if (tokensText) meta.append(makeEl("span", "node-pill", tokensText));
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
      const left = makeEl("span", "graph-subnode-left");
      left.append(makeStateDot(child.state), document.createTextNode(String(child.label ?? child.id)));
      sub.append(left);
      if (child.durationMs !== undefined) {
        sub.append(makeEl("span", "num", formatDuration(child.durationMs)));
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
        const tokensText = formatTokensCompact(stage.tokens);
        const meta = makeEl("div", "graph-node-meta");
        if (countsText) meta.append(makeEl("span", "node-pill", countsText));
        if (tokensText) meta.append(makeEl("span", "node-pill", tokensText));
        if (!countsText && !tokensText) meta.append(makeEl("span", "", String(stage.state ?? "pending")));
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
        const tText = formatTokensCompact(stage.tokens);
        if (tText) stats.append(makeEl("span", "", tText));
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

    if (!detailsAutoScrolled) {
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

    const list = makeEl("div", "container-pill-list");
    for (const c of containers) {
      const key = "container:" + String(c.name);
      const pill = makeEl("button", "container-pill" + (selectedNodeKey === key ? " is-selected" : ""));
      pill.type = "button";
      pill.dataset.nodeId = key;
      pill.dataset.focus = key;
      pill.setAttribute("aria-pressed", selectedNodeKey === key ? "true" : "false");
      pill.addEventListener("click", () => selectNode(key));
      const dotState = c.state === "running" ? "running"
        : c.state === "dead" || (c.state === "exited" && c.exitCode !== undefined && c.exitCode !== 0) ? "failed"
        : c.state === "exited" ? "done" : "pending";
      pill.append(
        makeStateDot(dotState),
        document.createTextNode(String(c.name)),
        makeEl("span", "container-role-tag", String(c.role ?? "") + (c.harness ? " · " + c.harness : "") + " · " + String(c.state ?? "unknown")),
      );
      list.append(pill);
    }
    wrap.append(list);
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

  function renderContainerCard(container, stepId) {
    const card = makeEl("article", "container-card");

    const head = makeEl("div", "container-card-head");
    const top = makeEl("div", "container-card-top");
    top.append(makeEl("span", "container-name", String(container.name ?? "")), makeStatusBadge(container.state ?? "unknown"));
    head.append(top);

    const meta = makeEl("div", "container-card-meta");
    if (container.role) meta.append(makeEl("span", "", String(container.role)));
    if (container.harness) meta.append(makeEl("span", "node-pill", String(container.harness)));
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
    const entries = stepId && hasStepTags
      ? allEntries.filter((e) => e.step === stepId)
      : allEntries;

    if (container.state === "removed") {
      const msg = entries.length
        ? "Container removed — showing saved output tail."
        : allEntries.length && stepId && hasStepTags
          ? "Container removed — no output for this step in the saved tail."
          : "Container removed.";
      card.append(makeEl("div", "removed-banner", msg));
    } else if (container.state === "unknown") {
      card.append(makeEl("div", "removed-banner", "Container state unknown (runtime did not answer)."));
    }

    if (entries.length) {
      const tr = makeEl("div", "transcript");
      tr.dataset.transcriptKey = String(container.name ?? "") + (stepId ? ":" + String(stepId) : "");
      for (const entry of entries) {
        const cls = "tr-entry"
          + (entry.subagent ? " is-subagent" : "")
          + (entry.error ? " is-error" : "");
        const row = makeEl("div", cls);
        row.dataset.kind = String(entry.kind ?? "text");

        const entryHead = makeEl("div", "tr-entry-head");
        entryHead.append(makeEl("span", "tr-kind", String(entry.kind ?? "text")));
        if (!stepId && entry.step) entryHead.append(makeEl("span", "tr-step-tag", String(entry.step)));
        if (entry.subagent) entryHead.append(makeEl("span", "tr-sub-tag", "subagent"));
        if (entry.error) entryHead.append(makeEl("span", "tr-err-tag", "error"));
        row.append(entryHead);

        row.append(makeEl("div", "tr-text", String(entry.text ?? "")));
        tr.append(row);
      }
      card.append(tr);
    } else if (container.state !== "removed") {
      const emptyMsg = allEntries.length && stepId && hasStepTags
        ? "No output for this step yet."
        : "No output captured yet.";
      card.append(makeEl("div", "removed-banner", emptyMsg));
    }

    return card;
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
      // focus goes back to the node that opened the panel
      const opener = selectedNodeKey;
      selectNode("");
      [...byId("details").querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === opener)?.focus();
    });

    const body = makeEl("div", "inspector-body");
    const containersByName = new Map((Array.isArray(details.containers) ? details.containers : []).map((c) => [c.name, c]));

    if (selection.type === "step") {
      const { step, stage } = selection;
      titleRow.append(makeEl("h3", "", String(step.label ?? step.id)), makeStatusBadge(step.state));
      titleWrap.append(titleRow, makeEl("div", "inspector-subtitle", String(stage.label ?? stage.id) + " · " + String(step.id)));
      head.append(titleWrap, closeBtn);
      panel.append(head);

      const factsTable = makeEl("table", "facts");
      const tbody = makeEl("tbody");
      addFact(tbody, "State", makeStatusBadge(step.state));
      if (step.durationMs !== undefined) addFact(tbody, "Duration", formatDuration(step.durationMs));
      if (step.startedAt) addFact(tbody, "Started", makeTimeElement(step.startedAt));
      if (step.finishedAt) addFact(tbody, "Finished", makeTimeElement(step.finishedAt));
      const cText = formatCounts(step.counts);
      if (cText) addFact(tbody, "Counts", cText);
      const tText = formatTokensFull(step.tokens);
      if (tText) addFact(tbody, "Tokens", tText);
      if (tbody.children.length) {
        factsTable.append(tbody);
        body.append(factsTable);
      }

      if (step.note) {
        body.append(makeEl("div", "inspector-note", step.note));
      }

      const names = Array.isArray(step.containers) ? step.containers : [];
      if (names.length) {
        const sec = makeEl("div", "container-section");
        sec.append(makeEl("h3", "", "Containers"));
        for (const name of names) {
          const matched = containersByName.get(name);
          sec.append(matched ? renderContainerCard(matched, step.id) : renderMissingContainerCard(name));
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
      const tText = formatTokensFull(stage.tokens);
      if (tText) addFact(tbody, "Tokens", tText);
      const steps = Array.isArray(stage.steps) ? stage.steps : [];
      if (steps.length) addFact(tbody, "Tasks", String(steps.length));
      if (tbody.children.length) {
        factsTable.append(tbody);
        body.append(factsTable);
      }
      if (stage.note) {
        body.append(makeEl("div", "inspector-note", stage.note));
      }
      if (!steps.length && !stage.note && !cText) {
        body.append(makeEl("div", "quiet", "Host stage with no individual task sessions."));
      }
    } else if (selection.type === "container") {
      const { container } = selection;
      titleRow.append(makeEl("h3", "", String(container.name ?? "")), makeStatusBadge(container.state ?? "unknown"));
      titleWrap.append(titleRow, makeEl("div", "inspector-subtitle", String(container.role ?? "container")));
      head.append(titleWrap, closeBtn);
      panel.append(head);
      body.append(renderContainerCard(container));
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
    const trig = makeEl("span");
    trig.append(document.createTextNode("Trigger: "), makeEl("strong", "", String(details.action ?? "—")));
    const elap = makeEl("span", "num");
    elap.append(document.createTextNode("Elapsed: "), makeEl("strong", "", formatDuration(details.elapsedMs)));
    const started = makeEl("span");
    started.append(document.createTextNode("Started "), makeTimeElement(details.startedAt));
    meta.append(trig, elap, started);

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
