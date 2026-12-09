export function operatorPage(nonce: string): string {
  return String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Leveret operator dashboard</title>
<style nonce="${nonce}">
  :root { color-scheme: dark; font: 15px/1.5 system-ui, sans-serif; background: #101718; color: #e2ece9; }
  * { box-sizing: border-box; }
  body { margin: 0; }
  main { max-width: 1280px; margin: auto; padding: 2rem clamp(1rem, 3vw, 3rem); }
  h1, h2 { font-weight: 650; letter-spacing: -.025em; margin: 0; }
  h1 { font-size: clamp(2rem, 5vw, 3.2rem); }
  h2 { font-size: 1.3rem; }
  header, form, .section-head, .actions { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; }
  header, .section-head { justify-content: space-between; }
  header { margin-bottom: 1.5rem; border-bottom: 1px solid #354442; padding-bottom: 1rem; }
  section { background: #182121; border: 1px solid #354442; border-radius: .8rem; padding: 1.3rem; margin-bottom: 1.2rem; }
  label { color: #b7c8c3; }
  input, textarea, button { font: inherit; border: 1px solid #596967; border-radius: .4rem; padding: .48rem .7rem; }
  input, textarea { background: #101718; color: inherit; }
  button { background: #263634; color: inherit; cursor: pointer; }
  button:disabled { opacity: .46; cursor: default; }
  button:hover:not(:disabled) { background: #324846; }
  button[type=submit], #save { background: #c1eaa6; color: #142012; border-color: #c1eaa6; font-weight: 650; }
  button[type=submit]:hover, #save:hover:not(:disabled) { background: #d3f0c1; }
  a { color: #c1eaa6; }
  :focus-visible { outline: 2px solid #c1eaa6; outline-offset: 3px; }
  .scroll { overflow-x: auto; margin: .75rem -1.3rem 0; }
  table { width: 100%; border-collapse: collapse; min-width: 850px; }
  th, td { padding: .7rem .75rem; border-top: 1px solid #354442; text-align: left; vertical-align: top; }
  th:first-child, td:first-child { padding-left: 1.3rem; }
  th { color: #b7c8c3; font-weight: 500; }
  .quiet { color: #b7c8c3; }
  .phase, code, textarea { font-family: ui-monospace, monospace; }
  .state { color: #c1eaa6; }
  .state[data-status=failed] { color: #ffb6ac; }
  .state[data-status=cancelling] { color: #ffda92; }
  textarea { display: block; width: 100%; min-height: 11rem; margin: .9rem 0; resize: vertical; font-size: .9rem; }
  .note { min-height: 1.5em; margin: .55rem 0 0; }
  pre { margin: 0 0 1.2rem; padding: 1rem; background: #182121; border-radius: .6rem; overflow-x: auto; }
  [hidden] { display: none !important; }
</style>
</head>
<body><main>
<header><h1>Leveret</h1><button id="metrics" aria-expanded="false" aria-controls="metric-output" hidden>Metrics</button></header>
<pre id="metric-output" hidden></pre>
<section id="sign-in">
  <h2>Operator access</h2>
  <form id="login"><label for="token">Access token</label><input id="token" type="password" required autocomplete="current-password"><button type="submit">Connect</button></form>
  <p id="login-status" class="note" role="status"></p>
</section>
<div id="dashboard" hidden>
  <section>
    <div class="section-head"><h2>Review activity</h2><span id="active" class="quiet"></span></div>
    <div class="scroll"><table><thead><tr><th>Pull request</th><th>Status</th><th>Trigger</th><th>Elapsed</th><th>Running lenses and containers</th><th>Actions</th></tr></thead><tbody id="runs"></tbody></table></div>
    <p id="activity-status" class="note" role="status"></p>
  </section>
  <section>
    <h2>Repository learnings</h2>
    <form id="load"><label for="repo">Repository</label><input id="repo" placeholder="owner/repo" required><button>Load</button></form>
    <label for="learnings" id="learning-source">Learnings (JSONL)</label>
    <textarea id="learnings" spellcheck="false" disabled></textarea>
    <button id="save" disabled>Save learnings</button><p id="learning-status" class="note" role="status"></p>
  </section>
</div>
</main>
<script nonce="${nonce}">
  const byId = (id) => document.getElementById(id);
  let token = "", loadedRepo = "", etag = "", activityError = "";
  let editorGeneration = 0;
  let refreshTimer;
  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { ...options.headers, authorization: "Bearer " + token } });
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({}));
      throw new Error(error || "Request failed");
    }
    return response;
  }
  const repoPath = (repo) => repo.split("/").map(encodeURIComponent).join("/");
  const duration = (ms) => {
    const seconds = Math.floor(ms / 1000);
    return seconds >= 60 ? Math.floor(seconds / 60) + "m " + seconds % 60 + "s" : seconds + "s";
  };
  const cell = (row, value) => { const td = row.insertCell(); if (value) td.textContent = value; return td; };
  function button(text, fn) { const el = document.createElement("button"); el.textContent = text; el.addEventListener("click", fn); return el; }
  async function control(run, action) {
    activityError = "";
    try { await api("/api/reviews/" + run.id + "/" + action, { method: "POST" }); }
    catch (error) { activityError = error.message; }
    await refresh();
  }
  async function refresh() {
    const rows = await (await api("/api/activity")).json();
    const body = byId("runs");
    const focus = body.contains(document.activeElement) ? document.activeElement.dataset.focus : "";
    body.replaceChildren();
    if (!rows.length) { const empty = cell(body.insertRow(), "No reviews on this server yet."); empty.colSpan = 6; }
    for (const run of rows) {
      const row = body.insertRow(), link = document.createElement("a");
      link.href = "https://github.com/" + repoPath(run.repo) + "/pull/" + String(run.pr);
      link.textContent = run.repo + " #" + run.pr;
      cell(row).append(link);
      const state = cell(row, run.status);
      state.className = "state";
      state.dataset.status = run.status;
      cell(row, run.action);
      cell(row, duration(run.elapsedMs));
      const phases = cell(row, [...run.phases, ...run.containers].join(", ") || "—");
      phases.className = "phase quiet";
      const actions = cell(row), group = document.createElement("div");
      group.className = "actions";
      if (run.canCancel) group.append(button("Cancel", () => control(run, "cancel")));
      if (run.canRetry) group.append(button("Retry", () => control(run, "retry")));
      group.append(button("Learnings", () => { byId("repo").value = run.repo; byId("repo").focus(); loadLearnings(); }));
      group.querySelectorAll("button").forEach((el) => { el.dataset.focus = run.id + el.textContent; });
      actions.append(group);
    }
    if (focus) [...body.querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === focus)?.focus();
    byId("active").textContent = rows.filter((run) => run.status === "running" || run.status === "cancelling").length + " active";
    byId("activity-status").textContent = activityError;
  }
  async function follow() {
    try { await refresh(); }
    catch (error) { byId("activity-status").textContent = error.message; }
    refreshTimer = setTimeout(follow, 3000);
  }
  function resetEditor() {
    editorGeneration++;
    loadedRepo = "";
    etag = "";
    byId("learnings").disabled = byId("save").disabled = true;
    byId("learnings").value = "";
  }
  async function loadLearnings() {
    resetEditor();
    const generation = editorGeneration;
    const repo = byId("repo").value.trim();
    try {
      const response = await api("/api/learnings/" + repoPath(repo));
      const view = await response.json();
      if (generation !== editorGeneration) return;
      loadedRepo = repo;
      etag = response.headers.get("etag");
      byId("learnings").value = view.text;
      byId("learnings").disabled = byId("save").disabled = false;
      byId("learning-source").textContent = view.location === "operator" ? "Operator learnings (JSONL)" : "Repository learnings (JSONL)";
      byId("learning-status").textContent = "";
    } catch (error) { if (generation === editorGeneration) byId("learning-status").textContent = error.message; }
  }
  byId("login").addEventListener("submit", async (event) => {
    event.preventDefault();
    token = byId("token").value;
    try {
      await refresh();
      byId("token").value = "";
      byId("sign-in").hidden = true;
      byId("dashboard").hidden = byId("metrics").hidden = false;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(follow, 3000);
    } catch (error) { byId("login-status").textContent = error.message; }
  });
  byId("load").addEventListener("submit", (event) => { event.preventDefault(); loadLearnings(); });
  byId("repo").addEventListener("input", resetEditor);
  byId("save").addEventListener("click", async () => {
    const generation = editorGeneration;
    const text = byId("learnings").value;
    byId("save").disabled = true;
    try {
      const response = await api("/api/learnings/" + repoPath(loadedRepo), { method: "PUT", headers: { "if-match": etag }, body: text });
      if (generation !== editorGeneration) return;
      etag = response.headers.get("etag");
      byId("learning-source").textContent = "Operator learnings (JSONL)";
      byId("learning-status").textContent = byId("learnings").value === text ? "Saved for future reviews." : "Saved. Newer edits are still unsaved.";
    } catch (error) {
      if (generation === editorGeneration) byId("learning-status").textContent = error.message;
    } finally {
      if (generation === editorGeneration) byId("save").disabled = false;
    }
  });
  byId("metrics").addEventListener("click", async () => {
    const output = byId("metric-output");
    if (!output.hidden) { output.hidden = true; byId("metrics").setAttribute("aria-expanded", "false"); return; }
    try {
      output.textContent = await (await api("/metrics")).text();
      output.hidden = false;
      byId("metrics").setAttribute("aria-expanded", "true");
    } catch (error) { byId("activity-status").textContent = error.message; }
  });
</script>
</body></html>`;
}
