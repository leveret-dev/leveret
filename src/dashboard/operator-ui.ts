export function operatorPage(nonce: string): string {
  return String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Leveret — Operator Dashboard</title>
<style nonce="${nonce}">
  :root {
    color-scheme: light dark;
    --bg: #f4f6f8;
    --surface: #ffffff;
    --surface-2: #f8fafc;
    --surface-hover: #f1f5f9;
    --border: #dde3ea;
    --border-strong: #c5ced9;
    --text: #0f172a;
    --text-muted: #526071;
    --text-subtle: #64748b;
    --accent-bg: #16a34a;
    --accent-hover: #15803d;
    --accent-fg: #ffffff;
    --link: #0f62fe;
    --link-hover: #0043ce;
    --focus: #2563eb;
    --shadow: 0 1px 2px rgba(15, 23, 42, .05), 0 1px 3px rgba(15, 23, 42, .04);

    --st-running-bg: #eff6ff;
    --st-running-bd: #bfdbfe;
    --st-running-fg: #1d4ed8;
    --st-cancelling-bg: #fffbeb;
    --st-cancelling-bd: #fde68a;
    --st-cancelling-fg: #b45309;
    --st-succeeded-bg: #f0fdf4;
    --st-succeeded-bd: #bbf7d0;
    --st-succeeded-fg: #15803d;
    --st-failed-bg: #fef2f2;
    --st-failed-bd: #fecaca;
    --st-failed-fg: #b91c1c;
    --st-cancelled-bg: #f1f5f9;
    --st-cancelled-bd: #cbd5e1;
    --st-cancelled-fg: #475569;
    --st-skipped-bg: #f5f3ff;
    --st-skipped-bd: #ddd6fe;
    --st-skipped-fg: #6d28d9;

    --inst-blue-bg: #eff6ff;
    --inst-blue-bd: #93c5fd;
    --inst-blue-fg: #1e40af;
    --inst-green-bg: #ecfdf5;
    --inst-green-bd: #6ee7b7;
    --inst-green-fg: #065f46;
    --inst-other-bg: #f1f5f9;
    --inst-other-bd: #cbd5e1;
    --inst-other-fg: #334155;

    --danger-bg: #fef2f2;
    --danger-bd: #fca5a5;
    --danger-fg: #b91c1c;
    --danger-hover: #fee2e2;

    --chip-phase-bg: #f0f9ff;
    --chip-phase-bd: #bae6fd;
    --chip-phase-fg: #0369a1;
    --chip-container-bg: #f1f5f9;
    --chip-container-bd: #cbd5e1;
    --chip-container-fg: #334155;

    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font: 14px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
  }

  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0c1116;
      --surface: #131a21;
      --surface-2: #18212b;
      --surface-hover: #1c2733;
      --border: #263240;
      --border-strong: #374759;
      --text: #e6edf3;
      --text-muted: #9fb0c2;
      --text-subtle: #7d8f9f;
      --accent-bg: #22c55e;
      --accent-hover: #4ade80;
      --accent-fg: #052e16;
      --link: #7cc4fa;
      --link-hover: #a5d8ff;
      --focus: #60a5fa;
      --shadow: 0 1px 2px rgba(0, 0, 0, .3);

      --st-running-bg: rgba(59, 130, 246, .16);
      --st-running-bd: rgba(96, 165, 250, .4);
      --st-running-fg: #7cc4fa;
      --st-cancelling-bg: rgba(245, 158, 11, .16);
      --st-cancelling-bd: rgba(251, 191, 36, .4);
      --st-cancelling-fg: #fcd34d;
      --st-succeeded-bg: rgba(34, 197, 94, .15);
      --st-succeeded-bd: rgba(74, 222, 128, .38);
      --st-succeeded-fg: #4ade80;
      --st-failed-bg: rgba(239, 68, 68, .16);
      --st-failed-bd: rgba(248, 113, 113, .42);
      --st-failed-fg: #fca5a5;
      --st-cancelled-bg: rgba(148, 163, 184, .14);
      --st-cancelled-bd: rgba(148, 163, 184, .32);
      --st-cancelled-fg: #cbd5e1;
      --st-skipped-bg: rgba(167, 139, 250, .15);
      --st-skipped-bd: rgba(167, 139, 250, .36);
      --st-skipped-fg: #c4b5fd;

      --inst-blue-bg: rgba(59, 130, 246, .16);
      --inst-blue-bd: rgba(96, 165, 250, .4);
      --inst-blue-fg: #93c5fd;
      --inst-green-bg: rgba(16, 185, 129, .16);
      --inst-green-bd: rgba(52, 211, 153, .4);
      --inst-green-fg: #6ee7b7;
      --inst-other-bg: rgba(148, 163, 184, .14);
      --inst-other-bd: rgba(148, 163, 184, .32);
      --inst-other-fg: #cbd5e1;

      --danger-bg: rgba(239, 68, 68, .14);
      --danger-bd: rgba(248, 113, 113, .45);
      --danger-fg: #fca5a5;
      --danger-hover: rgba(239, 68, 68, .24);

      --chip-phase-bg: rgba(56, 189, 248, .12);
      --chip-phase-bd: rgba(56, 189, 248, .32);
      --chip-phase-fg: #7dd3fc;
      --chip-container-bg: rgba(148, 163, 184, .12);
      --chip-container-bd: rgba(148, 163, 184, .28);
      --chip-container-fg: #cbd5e1;
    }
  }

  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); }
  main { max-width: 1360px; margin: 0 auto; padding: 1.25rem clamp(.85rem, 2.5vw, 2rem) 3rem; }

  h1, h2 { margin: 0; font-weight: 650; letter-spacing: -.02em; }
  h1 { font-size: 1.35rem; line-height: 1.2; }
  h2 { font-size: 1.05rem; line-height: 1.3; }
  p { margin: 0; }
  a { color: var(--link); text-decoration: none; }
  a:hover { color: var(--link-hover); text-decoration: underline; }
  :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  [hidden] { display: none !important; }

  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .75rem;
    flex-wrap: wrap;
    padding-bottom: 1rem;
    margin-bottom: 1.25rem;
    border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: baseline; gap: .6rem; flex-wrap: wrap; }
  .brand-sub { color: var(--text-muted); font-size: .88rem; font-weight: 450; }
  .topbar-controls { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .sync-meta {
    display: inline-flex;
    align-items: center;
    gap: .4rem;
    font-size: .82rem;
    color: var(--text-muted);
    padding: .25rem .55rem;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
  }
  .live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--st-succeeded-fg); display: inline-block; flex-shrink: 0; }
  .live-dot.error { background: var(--st-failed-fg); }

  input, textarea, button {
    font: inherit;
    color: inherit;
    border: 1px solid var(--border-strong);
    border-radius: .45rem;
    padding: .42rem .72rem;
    line-height: 1.35;
  }
  input, textarea { background: var(--surface); }
  input::placeholder, textarea::placeholder { color: var(--text-subtle); }
  button {
    background: var(--surface);
    cursor: pointer;
    font-weight: 500;
    transition: background .12s ease, border-color .12s ease;
  }
  button:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--text-subtle); }
  button:disabled { opacity: .45; cursor: not-allowed; }
  #login button[type="submit"], #save {
    background: var(--accent-bg);
    color: var(--accent-fg);
    border-color: transparent;
    font-weight: 600;
  }
  #login button[type="submit"]:hover:not(:disabled), #save:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: transparent;
  }
  .btn-sm { padding: .28rem .58rem; font-size: .82rem; border-radius: .38rem; }
  .btn-danger { background: var(--danger-bg); border-color: var(--danger-bd); color: var(--danger-fg); }
  .btn-danger:hover:not(:disabled) { background: var(--danger-hover); border-color: var(--danger-fg); }
  .btn-ghost { background: transparent; border-color: var(--border); }

  #sign-in {
    max-width: 440px;
    margin: 4rem auto 0;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: .85rem;
    padding: 1.6rem;
    box-shadow: var(--shadow);
  }
  #sign-in h2 { font-size: 1.2rem; margin-bottom: .35rem; }
  .sign-in-copy { color: var(--text-muted); font-size: .9rem; margin-bottom: 1.15rem; }
  #login { display: flex; flex-direction: column; gap: .65rem; }
  #login label { font-size: .85rem; font-weight: 550; color: var(--text-muted); }
  #login input { width: 100%; padding: .55rem .75rem; }
  #login button { width: 100%; padding: .58rem .85rem; margin-top: .25rem; }

  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: .75rem;
    padding: 1.1rem 1.25rem;
    margin-bottom: 1.15rem;
    box-shadow: var(--shadow);
  }
  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .75rem;
    flex-wrap: wrap;
    margin-bottom: .9rem;
  }
  .panel-title { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; }
  .count-pill {
    font-size: .78rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: .12rem .5rem;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
  }
  .outcomes-summary { font-size: .84rem; color: var(--text-muted); font-variant-numeric: tabular-nums; }

  .badge {
    display: inline-flex;
    align-items: center;
    gap: .35rem;
    font-size: .78rem;
    font-weight: 600;
    padding: .16rem .52rem;
    border-radius: 999px;
    border: 1px solid transparent;
    white-space: nowrap;
    line-height: 1.3;
  }
  .state[data-status="running"] { background: var(--st-running-bg); border-color: var(--st-running-bd); color: var(--st-running-fg); }
  .state[data-status="cancelling"] { background: var(--st-cancelling-bg); border-color: var(--st-cancelling-bd); color: var(--st-cancelling-fg); }
  .state[data-status="succeeded"] { background: var(--st-succeeded-bg); border-color: var(--st-succeeded-bd); color: var(--st-succeeded-fg); }
  .state[data-status="failed"] { background: var(--st-failed-bg); border-color: var(--st-failed-bd); color: var(--st-failed-fg); }
  .state[data-status="cancelled"] { background: var(--st-cancelled-bg); border-color: var(--st-cancelled-bd); color: var(--st-cancelled-fg); }
  .state[data-status="skipped"] { background: var(--st-skipped-bg); border-color: var(--st-skipped-bd); color: var(--st-skipped-fg); }

  .pulse { width: 7px; height: 7px; border-radius: 50%; background: currentColor; animation: leveret-pulse 1.6s ease-in-out infinite; }
  @keyframes leveret-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: .35; transform: scale(.8); }
  }
  @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }

  .inst-badge {
    font-family: var(--mono);
    font-size: .76rem;
    font-weight: 600;
    padding: .14rem .46rem;
    border-radius: .35rem;
    border: 1px solid var(--inst-other-bd);
    background: var(--inst-other-bg);
    color: var(--inst-other-fg);
    white-space: nowrap;
  }
  .inst-badge[data-instance="8090"] { background: var(--inst-blue-bg); border-color: var(--inst-blue-bd); color: var(--inst-blue-fg); }
  .inst-badge[data-instance="8091"] { background: var(--inst-green-bg); border-color: var(--inst-green-bd); color: var(--inst-green-fg); }

  .sha {
    font-family: var(--mono);
    font-size: .8rem;
    padding: .1rem .38rem;
    border-radius: .3rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
    white-space: nowrap;
  }
  a.sha:hover { color: var(--link); border-color: var(--link); text-decoration: none; }

  .trigger-tag { font-size: .8rem; color: var(--text-muted); white-space: nowrap; }
  textarea, pre { font-family: var(--mono); }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .quiet { color: var(--text-muted); }

  .active-list { display: flex; flex-direction: column; gap: .75rem; }
  .run-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-left: 3px solid var(--st-running-fg);
    border-radius: .6rem;
    padding: .9rem 1rem;
    display: flex;
    flex-direction: column;
    gap: .65rem;
  }
  .run-card[data-status="cancelling"] { border-left-color: var(--st-cancelling-fg); }
  .run-card-top { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
  .run-card-id { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; min-width: 0; }
  .pr-link { font-weight: 600; word-break: break-word; }
  .run-card-meta { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; font-size: .83rem; color: var(--text-muted); }
  .run-card-meta strong { color: var(--text); font-weight: 600; }
  .chip-groups { display: flex; flex-direction: column; gap: .4rem; }
  .chip-row { display: flex; align-items: center; gap: .38rem; flex-wrap: wrap; }
  .chip-label { font-size: .74rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--text-subtle); min-width: 4.9rem; }
  .chip { font-family: var(--mono); font-size: .76rem; padding: .12rem .48rem; border-radius: .35rem; border: 1px solid transparent; word-break: break-all; }
  .chip-phase { background: var(--chip-phase-bg); border-color: var(--chip-phase-bd); color: var(--chip-phase-fg); }
  .chip-container { background: var(--chip-container-bg); border-color: var(--chip-container-bd); color: var(--chip-container-fg); }

  .table-wrap { margin: 0 -1.25rem; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: .62rem .75rem; border-top: 1px solid var(--border); text-align: left; vertical-align: middle; }
  th:first-child, td:first-child { padding-left: 1.25rem; }
  th:last-child, td:last-child { padding-right: 1.25rem; }
  th {
    font-size: .76rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-muted);
    background: var(--surface-2);
    white-space: nowrap;
  }
  tbody tr:hover { background: var(--surface-hover); }
  .actions { display: flex; align-items: center; gap: .4rem; flex-wrap: nowrap; }
  .actions-col { text-align: right; }
  .actions-col .actions { justify-content: flex-end; }
  time { cursor: help; border-bottom: 1px dotted var(--border-strong); white-space: nowrap; }

  .empty-state {
    padding: 1.35rem 1rem;
    text-align: center;
    color: var(--text-muted);
    background: var(--surface-2);
    border: 1px dashed var(--border-strong);
    border-radius: .6rem;
    font-size: .9rem;
  }

  #metric-output {
    margin: 0 0 1.15rem;
    padding: .95rem 1.1rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: .7rem;
    overflow-x: auto;
    font-size: .8rem;
    line-height: 1.45;
    max-height: 360px;
    box-shadow: var(--shadow);
  }

  .learnings-form { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; margin-bottom: .8rem; }
  .learnings-form label, #learning-source { font-size: .85rem; color: var(--text-muted); font-weight: 550; }
  .learnings-form input { flex: 1 1 240px; max-width: 380px; }
  #learning-source { display: block; margin-bottom: .4rem; }
  textarea { display: block; width: 100%; min-height: 10rem; resize: vertical; font-size: .84rem; line-height: 1.45; padding: .75rem; }
  .editor-foot { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; margin-top: .7rem; }
  .note { min-height: 1.35em; font-size: .85rem; color: var(--text-muted); }
  .note.error { color: var(--st-failed-fg); }
  .note.ok { color: var(--st-succeeded-fg); }

  #details { border-color: var(--border-strong); }
  .details-meta { display: flex; align-items: center; gap: .55rem 1rem; flex-wrap: wrap; font-size: .83rem; color: var(--text-muted); margin-bottom: .9rem; }
  .details-meta strong { color: var(--text); font-weight: 600; }
  .ctr-list { display: flex; flex-direction: column; gap: .85rem; }
  .ctr { background: var(--surface-2); border: 1px solid var(--border); border-radius: .6rem; padding: .8rem .95rem; display: flex; flex-direction: column; gap: .55rem; min-width: 0; }
  .ctr-top { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .ctr-name { font-family: var(--mono); font-size: .84rem; font-weight: 600; word-break: break-all; }
  .ctr-role { font-size: .78rem; color: var(--text-muted); }
  .ctr-state { font-size: .76rem; font-weight: 600; padding: .1rem .45rem; border-radius: 999px; border: 1px solid var(--chip-container-bd); background: var(--chip-container-bg); color: var(--chip-container-fg); }
  .ctr-state[data-state="running"] { background: var(--st-running-bg); border-color: var(--st-running-bd); color: var(--st-running-fg); }
  .ctr-state[data-state="exited"] { background: var(--st-cancelled-bg); border-color: var(--st-cancelled-bd); color: var(--st-cancelled-fg); }
  .ctr > p { font-size: .82rem; }
  .ctr-facts { display: flex; gap: .3rem 1rem; flex-wrap: wrap; font-size: .8rem; color: var(--text-muted); }
  .ctr-facts strong { color: var(--text); font-weight: 600; font-family: var(--mono); font-size: .78rem; }
  .transcript { max-height: 28rem; overflow: auto; background: var(--surface); border: 1px solid var(--border); border-radius: .45rem; padding: .45rem .6rem; font-size: .8rem; line-height: 1.45; }
  .entry { display: flex; gap: .55rem; padding: .16rem 0; border-top: 1px solid var(--border); min-width: 0; }
  .entry:first-child { border-top: 0; }
  .entry.sub { padding-left: 1.4rem; }
  .entry-kind { flex: 0 0 4.6rem; font-size: .7rem; font-weight: 650; text-transform: uppercase; letter-spacing: .04em; color: var(--text-subtle); padding-top: .1rem; }
  .entry-text { white-space: pre-wrap; word-break: break-word; min-width: 0; }
  .entry.k-tool .entry-text, .entry.k-result .entry-text, .entry.k-text .entry-text { font-family: var(--mono); font-size: .76rem; }
  .entry.k-tool .entry-kind { color: var(--chip-phase-fg); }
  .entry.k-subagent .entry-kind, .entry.k-subagent .entry-text { color: var(--st-skipped-fg); font-weight: 600; }
  .entry.k-thinking .entry-text { color: var(--text-muted); font-style: italic; }
  .entry.k-status .entry-text { color: var(--text-muted); }
  .entry.err .entry-kind, .entry.err .entry-text { color: var(--st-failed-fg); }
  @media (max-width: 760px) {
    main { padding: .9rem .75rem 2.25rem; }
    .panel { padding: .95rem .9rem; }
    .table-wrap { margin: 0; overflow-x: visible; }
    table, tbody, tr, td { display: block; width: 100%; }
    thead { display: none; }
    tbody tr {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: .6rem;
      padding: .7rem .8rem;
      margin-bottom: .65rem;
    }
    tbody tr:hover { background: var(--surface-2); }
    td, td:first-child, td:last-child {
      padding: .24rem 0;
      border-top: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .6rem;
    }
    td[data-label]::before {
      content: attr(data-label);
      font-size: .75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: .03em;
      color: var(--text-subtle);
      flex-shrink: 0;
    }
    td.cell-pr { display: block; padding-bottom: .4rem; margin-bottom: .25rem; border-bottom: 1px solid var(--border); }
    td.cell-pr::before, td.actions-col::before { display: none; }
    td.actions-col { padding-top: .5rem; margin-top: .3rem; border-top: 1px solid var(--border); justify-content: flex-start; }
    .actions-col .actions { justify-content: flex-start; }
    .learnings-form input { max-width: none; width: 100%; }
    .learnings-form button { width: 100%; }
  }
</style>
</head>
<body>
<main>
  <header class="topbar">
    <div class="brand">
      <h1>Leveret</h1>
      <span class="brand-sub">Operator dashboard</span>
    </div>
    <div class="topbar-controls">
      <span id="sync-meta" class="sync-meta" hidden><span id="live-dot" class="live-dot" aria-hidden="true"></span><span id="sync-text">Live</span></span>
      <button id="metrics" class="btn-sm btn-ghost" type="button" aria-expanded="false" aria-controls="metric-output" hidden>Metrics</button>
    </div>
  </header>

  <section id="sign-in">
    <h2>Operator access</h2>
    <p class="sign-in-copy">Enter the dashboard token to view live reviews, control runs, and edit repository learnings.</p>
    <form id="login">
      <label for="token">Access token</label>
      <input id="token" type="password" required autocomplete="current-password" placeholder="LEVERET_DASHBOARD_TOKEN">
      <button type="submit">Connect</button>
    </form>
    <p id="login-status" class="note error" role="status"></p>
  </section>

  <div id="dashboard" hidden>
    <pre id="metric-output" hidden></pre>

    <section id="details" class="panel" aria-labelledby="details-heading" hidden>
      <div class="panel-head">
        <div class="panel-title"><h2 id="details-heading">Review details</h2></div>
        <button id="details-close" class="btn-sm btn-ghost" type="button">Close</button>
      </div>
      <div id="details-body"></div>
      <p id="details-status" class="note error" role="status"></p>
    </section>
    <section class="panel" aria-labelledby="active-heading">
      <div class="panel-head">
        <div class="panel-title">
          <h2 id="active-heading">Running now</h2>
          <span id="active" class="count-pill">0 active</span>
        </div>
      </div>
      <div id="active-runs" class="active-list"></div>
      <p id="activity-status" class="note error" role="status"></p>
    </section>

    <section class="panel" aria-labelledby="recent-heading">
      <div class="panel-head">
        <div class="panel-title">
          <h2 id="recent-heading">Recent reviews</h2>
          <span id="recent-count" class="count-pill">0</span>
        </div>
        <span id="recent-outcomes" class="outcomes-summary"></span>
      </div>
      <div id="recent-empty" class="empty-state" hidden>No completed reviews on this server yet.</div>
      <div id="recent-table-wrap" class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Pull request</th>
              <th>Commit</th>
              <th>Instance</th>
              <th>Outcome</th>
              <th>Trigger</th>
              <th>Duration</th>
              <th>Started</th>
              <th class="actions-col">Actions</th>
            </tr>
          </thead>
          <tbody id="runs"></tbody>
        </table>
      </div>
    </section>

    <section id="learnings-section" class="panel" aria-labelledby="learnings-heading">
      <div class="panel-head">
        <div class="panel-title"><h2 id="learnings-heading">Repository learnings</h2></div>
      </div>
      <form id="load" class="learnings-form">
        <label for="repo">Repository</label>
        <input id="repo" placeholder="owner/repo" required>
        <button type="submit">Load</button>
      </form>
      <label for="learnings" id="learning-source">Learnings (JSONL)</label>
      <textarea id="learnings" spellcheck="false" disabled placeholder="Load a repository to view or override its .leveret/memory.jsonl"></textarea>
      <div class="editor-foot">
        <button id="save" type="button" disabled>Save learnings</button>
        <p id="learning-status" class="note" role="status"></p>
      </div>
    </section>
  </div>
</main>
<script nonce="${nonce}">
  const byId = (id) => document.getElementById(id);

  let token = "", loadedRepo = "", etag = "", activityError = "", savedText = "";
  let editorGeneration = 0;
  let refreshGeneration = 0;
  let refreshTimer;
  let detailsId = "", detailsTimer, detailsGeneration = 0;

  const isActive = (run) => run.status === "running" || run.status === "cancelling";
  const repoPath = (repo) => String(repo ?? "").split("/").map(encodeURIComponent).join("/");

  async function api(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { ...options.headers, authorization: "Bearer " + token } });
    if (!response.ok) {
      const { error } = await response.json().catch(() => ({}));
      throw new Error(error || "Request failed");
    }
    return response;
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    if (total < 60) return total + "s";
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return hours > 0 ? hours + "h " + minutes + "m" : minutes + "m " + (total % 60) + "s";
  }

  function formatRelative(iso) {
    const ts = Date.parse(String(iso ?? ""));
    if (!Number.isFinite(ts)) return "—";
    const diffSec = Math.round((Date.now() - ts) / 1000);
    if (diffSec < 5) return "just now";
    if (diffSec < 60) return diffSec + "s ago";
    const min = Math.floor(diffSec / 60);
    if (min < 60) return min + "m ago";
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + "h ago";
    return Math.floor(hr / 24) + "d ago";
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

  function makeInstanceBadge(instance) {
    if (!instance) return makeEl("span", "quiet", "—");
    const label = instance === "8090" ? "blue :8090" : instance === "8091" ? "green :8091" : ":" + instance;
    const badge = makeEl("span", "inst-badge", label);
    badge.dataset.instance = String(instance);
    return badge;
  }

  function makeExternalLink(href, className, text, title) {
    const link = makeEl("a", className, text);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    // keeps keyboard focus on the link across a refresh
    link.dataset.focus = href;
    if (title) link.title = title;
    return link;
  }

  function makePrElement(run) {
    const href = "https://github.com/" + repoPath(run.repo) + "/pull/" + encodeURIComponent(String(run.pr));
    return makeExternalLink(href, "pr-link", String(run.repo ?? "") + " #" + String(run.pr ?? ""));
  }

  function makeShaElement(run) {
    const raw = String(run.headSha ?? "");
    if (!raw) return makeEl("span", "quiet", "—");
    const href = "https://github.com/" + repoPath(run.repo) + "/commit/" + encodeURIComponent(raw);
    return makeExternalLink(href, "sha", raw.slice(0, 7), raw);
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
    el.dataset.focus = focusKey;
    el.addEventListener("click", fn);
    return el;
  }

  function openLearningsFor(repo) {
    if (!mayDiscard()) return;
    resetEditor();
    const input = byId("repo");
    input.value = String(repo ?? "");
    input.focus();
    byId("learnings-section").scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    void loadLearnings();
  }

  function updateSyncMeta(ok, errorText) {
    byId("live-dot").className = ok ? "live-dot" : "live-dot error";
    byId("sync-text").textContent = ok
      ? "Live · " + new Date().toLocaleTimeString()
      : "Sync error" + (errorText ? ": " + errorText : "");
  }

  async function control(run, action) {
    activityError = "";
    try { await api("/api/reviews/" + encodeURIComponent(String(run.id)) + "/" + action, { method: "POST" }); }
    catch (error) { activityError = error.message; }
    try { await refresh(); }
    catch (error) {
      byId("activity-status").textContent = error.message;
      updateSyncMeta(false, error.message);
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
      actions.append(makeButton("Details", "btn-sm", () => openDetails(run), run.id + ":details"));
      if (run.canCancel) actions.append(makeButton("Cancel", "btn-sm btn-danger", () => control(run, "cancel"), run.id + ":cancel"));
      actions.append(makeButton("Learnings", "btn-sm", () => openLearningsFor(run.repo), run.id + ":learnings"));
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
        ["Phases", run.phases, "chip-phase"],
        ["Containers", run.containers, "chip-container"],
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
      cell(row, "Outcome", makeStatusBadge(run.status));
      cell(row, "Trigger", makeEl("span", "trigger-tag", String(run.action ?? "—")));
      cell(row, "Duration", formatDuration(run.elapsedMs), "num");
      cell(row, "Started", makeTimeElement(run.startedAt));
      const group = makeEl("div", "actions");
      group.append(makeButton("Details", "btn-sm btn-ghost", () => openDetails(run), run.id + ":details"));
      if (run.canRetry) group.append(makeButton("Retry", "btn-sm", () => control(run, "retry"), run.id + ":retry"));
      group.append(makeButton("Learnings", "btn-sm btn-ghost", () => openLearningsFor(run.repo), run.id + ":learnings"));
      cell(row, "", group, "actions-col");
    }
  }

  // true once this refresh rendered; false when a newer one superseded it
  async function refresh() {
    const generation = ++refreshGeneration;
    let rows;
    // a request that never settles would stop the polling loop without an error; longer than an instance's own 10 s
    // timeout, so one silent instance cannot hide the others' rows
    try { rows = await (await api("/api/activity", { signal: AbortSignal.timeout(20000) })).json(); }
    catch (error) {
      if (generation !== refreshGeneration) return false;
      throw error;
    }
    if (generation !== refreshGeneration) return false;
    const root = byId("dashboard");
    const activeEl = document.activeElement;
    const focus = root.contains(activeEl) ? activeEl.dataset.focus : "";
    renderActive(rows);
    renderRecent(rows);
    if (focus) [...root.querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === focus)?.focus();
    byId("activity-status").textContent = activityError;
    updateSyncMeta(true);
    return true;
  }

  async function follow() {
    try { await refresh(); }
    catch (error) {
      byId("activity-status").textContent = error.message;
      updateSyncMeta(false, error.message);
    }
    refreshTimer = setTimeout(follow, 3000);
  }

  function openDetails(run) {
    detailsId = String(run.id ?? "");
    byId("details").hidden = false;
    byId("details-body").replaceChildren(makeEl("p", "quiet", "Loading…"));
    byId("details-status").textContent = "";
    byId("details").scrollIntoView?.({ behavior: "smooth", block: "start" });
    clearTimeout(detailsTimer);
    void followDetails();
  }

  function closeDetails() {
    detailsId = "";
    detailsGeneration++;
    clearTimeout(detailsTimer);
    byId("details").hidden = true;
    byId("details-body").replaceChildren();
  }

  // polls while the review runs; a finished one is shown once, as it ended
  async function followDetails() {
    const generation = ++detailsGeneration;
    let review;
    try {
      review = await (await api("/api/reviews/" + encodeURIComponent(detailsId), { signal: AbortSignal.timeout(20000) })).json();
    } catch (error) {
      if (generation !== detailsGeneration) return;
      byId("details-status").textContent = error.message;
      if (error.message !== "review not found") detailsTimer = setTimeout(followDetails, 5000);
      return;
    }
    if (generation !== detailsGeneration) return;
    byId("details-status").textContent = "";
    renderDetails(review);
    if (isActive(review)) detailsTimer = setTimeout(followDetails, 2500);
  }

  function fact(parent, label, value) {
    if (value === undefined || value === null || value === "") return;
    const item = makeEl("span");
    item.append(document.createTextNode(label + " "), value instanceof Object ? value : makeEl("strong", "", value));
    parent.append(item);
  }

  function renderTranscript(output, previous) {
    const box = makeEl("div", "transcript");
    for (const entry of output.entries ?? []) {
      const row = makeEl("div", "entry k-" + String(entry.kind ?? "text").replace(/[^a-z]/g, "") + (entry.subagent ? " sub" : "") + (entry.error ? " err" : ""));
      row.append(makeEl("span", "entry-kind", entry.kind === "text" ? "output" : entry.kind), makeEl("span", "entry-text", entry.text));
      box.append(row);
    }
    // follows the newest output unless the operator scrolled up to read; applied once the box is on the page
    const follow = !previous || previous.scrollTop + previous.clientHeight >= previous.scrollHeight - 8;
    box.restoreScroll = () => { box.scrollTop = follow ? box.scrollHeight : previous.scrollTop; };
    return box;
  }

  function renderDetails(review) {
    const body = byId("details-body");
    const previous = new Map([...body.querySelectorAll(".transcript")].map((box) => [box.dataset.name, box]));
    const meta = makeEl("div", "details-meta");
    meta.append(makeStatusBadge(review.status));
    if (review.instance) meta.append(makeInstanceBadge(review.instance));
    meta.append(makePrElement(review), makeShaElement(review));
    fact(meta, "Elapsed", formatDuration(review.elapsedMs));
    fact(meta, "Started", makeTimeElement(review.startedAt));
    if (review.phases?.length) fact(meta, "Phases", review.phases.join(", "));

    const list = makeEl("div", "ctr-list");
    const containers = review.containers ?? [];
    if (!containers.length) {
      list.append(makeEl("div", "empty-state", isActive(review) ? "No containers started yet." : "No containers recorded for this review."));
    }
    for (const ctr of containers) {
      const card = makeEl("article", "ctr");
      const top = makeEl("div", "ctr-top");
      const state = makeEl("span", "ctr-state", ctr.state ?? "unknown");
      state.dataset.state = String(ctr.state ?? "");
      top.append(makeEl("span", "ctr-name", ctr.name), makeEl("span", "ctr-role", [ctr.role, ctr.harness].filter(Boolean).join(" · ")), state);
      const facts = makeEl("div", "ctr-facts");
      fact(facts, "Image", ctr.image);
      fact(facts, "Exit code", ctr.exitCode);
      fact(facts, "Health", ctr.health);
      if (ctr.startedAt) fact(facts, "Started", makeTimeElement(ctr.startedAt));
      if (ctr.finishedAt) fact(facts, "Finished", makeTimeElement(ctr.finishedAt));
      card.append(top, facts);
      if (ctr.state === "removed") {
        card.append(makeEl("p", "quiet", ctr.output ? "Container removed; its last output is below." : "Container removed; its output is not kept."));
      }
      if (ctr.output) {
        if (ctr.output.subagents) {
          const { started, finished } = ctr.output.subagents;
          card.append(makeEl("p", "quiet", "Subagents in this output: " + started + " started · " + finished + " finished"));
        }
        const box = renderTranscript(ctr.output, previous.get(String(ctr.name)));
        box.dataset.name = String(ctr.name);
        card.append(box);
      } else if (ctr.state !== "removed") card.append(makeEl("p", "quiet", "No output yet."));
      list.append(card);
    }
    body.replaceChildren(meta, list);
    for (const box of body.querySelectorAll(".transcript")) box.restoreScroll?.();
  }

  // unsaved edits are discarded only when the operator agrees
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

  byId("login").addEventListener("submit", async (event) => {
    event.preventDefault();
    token = byId("token").value;
    try {
      // a newer sign-in superseded this one and reports its own outcome
      if (!await refresh()) return;
      byId("token").value = "";
      byId("sign-in").hidden = true;
      byId("dashboard").hidden = byId("metrics").hidden = byId("sync-meta").hidden = false;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(follow, 3000);
    } catch (error) { byId("login-status").textContent = error.message; }
  });

  byId("details-close").addEventListener("click", closeDetails);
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
      const response = await api("/api/learnings/" + repoPath(loadedRepo), { method: "PUT", headers: { "if-match": etag }, body: text });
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

  byId("metrics").addEventListener("click", async () => {
    const output = byId("metric-output");
    if (!output.hidden) {
      output.hidden = true;
      byId("metrics").setAttribute("aria-expanded", "false");
      return;
    }
    try {
      output.textContent = await (await api("/metrics")).text();
      output.hidden = false;
      byId("metrics").setAttribute("aria-expanded", "true");
    } catch (error) {
      output.textContent = error.message;
      output.hidden = false;
    }
  });
</script>
</body>
</html>`;
}
