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
    --accent: #15803d;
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
    :root:not([data-theme="light"]) {
      --bg: #0c1116;
      --surface: #131a21;
      --surface-2: #18212b;
      --surface-hover: #1c2733;
      --border: #263240;
      --border-strong: #374759;
      --text: #e6edf3;
      --text-muted: #9fb0c2;
      --text-subtle: #7d8f9f;
      --accent: #4ade80;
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

  :root[data-theme="dark"] {
    color-scheme: dark;
    --bg: #0c1116;
    --surface: #131a21;
    --surface-2: #18212b;
    --surface-hover: #1c2733;
    --border: #263240;
    --border-strong: #374759;
    --text: #e6edf3;
    --text-muted: #9fb0c2;
    --text-subtle: #7d8f9f;
    --accent: #4ade80;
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

  :root[data-theme="light"] {
    color-scheme: light;
  }

  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); }
  main { max-width: 1360px; margin: 0 auto; padding: 1.25rem clamp(.85rem, 2.5vw, 2rem) 3rem; }

  h1, h2, h3 { margin: 0; font-weight: 650; letter-spacing: -.02em; }
  h1 { font-size: 1.35rem; line-height: 1.2; }
  h2 { font-size: 1.05rem; line-height: 1.3; }
  p { margin: 0; }
  a { color: var(--link); text-decoration: none; }
  a:hover { color: var(--link-hover); text-decoration: underline; }
  :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  [hidden] { display: none !important; }

  /* Header */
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
  .live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--st-succeeded-fg);
    display: inline-block;
    flex-shrink: 0;
  }
  .live-dot.error { background: var(--st-failed-fg); }

  /* Inputs & Buttons */
  input, textarea, button, select {
    font: inherit;
    color: inherit;
    border: 1px solid var(--border-strong);
    border-radius: .45rem;
    padding: .42rem .72rem;
    line-height: 1.35;
  }
  input, textarea, select { background: var(--surface); }
  input::placeholder, textarea::placeholder { color: var(--text-subtle); }
  button {
    background: var(--surface);
    cursor: pointer;
    font-weight: 500;
    transition: background .12s ease, border-color .12s ease;
  }
  button:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--text-subtle); }
  button:disabled { opacity: .45; cursor: not-allowed; }
  .btn-primary, #login button[type="submit"], #save {
    background: var(--accent-bg);
    color: var(--accent-fg);
    border-color: transparent;
    font-weight: 600;
  }
  .btn-primary:hover:not(:disabled), #login button[type="submit"]:hover:not(:disabled), #save:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: transparent;
  }
  .btn-sm { padding: .28rem .58rem; font-size: .82rem; border-radius: .38rem; }
  .btn-danger {
    background: var(--danger-bg);
    border-color: var(--danger-bd);
    color: var(--danger-fg);
  }
  .btn-danger:hover:not(:disabled) { background: var(--danger-hover); border-color: var(--danger-fg); }
  .btn-ghost { background: transparent; border-color: var(--border); }

  /* Sign-in */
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

  /* Panels */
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

  /* Overview summary grid */
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: .8rem;
    margin-bottom: 1.15rem;
  }
  .stat-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: .7rem;
    padding: .85rem 1rem;
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: .35rem;
  }
  .stat-label { font-size: .78rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--text-muted); }
  .stat-value { font-size: 1.55rem; font-weight: 700; line-height: 1.15; font-variant-numeric: tabular-nums; }
  .stat-detail { font-size: .82rem; color: var(--text-muted); display: flex; align-items: center; gap: .45rem; flex-wrap: wrap; }
  .inst-list { display: flex; flex-direction: column; gap: .32rem; margin-top: .1rem; }
  .inst-row { display: flex; align-items: center; justify-content: space-between; gap: .5rem; font-size: .82rem; font-variant-numeric: tabular-nums; }
  .outcome-dots { display: flex; gap: .65rem; flex-wrap: wrap; font-size: .82rem; font-variant-numeric: tabular-nums; margin-top: .15rem; }
  .outcome-item { display: inline-flex; align-items: center; gap: .3rem; color: var(--text-muted); }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
  .dot-succeeded { background: var(--st-succeeded-fg); }
  .dot-failed { background: var(--st-failed-fg); }
  .dot-cancelled { background: var(--st-cancelled-fg); }
  .dot-skipped { background: var(--st-skipped-fg); }

  /* Badges */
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

  .pulse {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
    animation: leveret-pulse 1.6s ease-in-out infinite;
  }
  @keyframes leveret-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: .35; transform: scale(.8); }
  }
  @media (prefers-reduced-motion: reduce) {
    .pulse { animation: none; }
  }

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

  .trigger-tag {
    font-size: .8rem;
    color: var(--text-muted);
    white-space: nowrap;
  }
  .mono, code, textarea, pre { font-family: var(--mono); }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .quiet { color: var(--text-muted); }

  /* Active review cards */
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
  .run-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .75rem;
    flex-wrap: wrap;
  }
  .run-card-id { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; min-width: 0; }
  .pr-link { font-weight: 600; word-break: break-word; }
  .run-card-meta {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
    font-size: .83rem;
    color: var(--text-muted);
  }
  .run-card-meta strong { color: var(--text); font-weight: 600; }
  .chip-groups { display: flex; flex-direction: column; gap: .4rem; }
  .chip-row { display: flex; align-items: center; gap: .38rem; flex-wrap: wrap; }
  .chip-label { font-size: .74rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--text-subtle); min-width: 4.9rem; }
  .chip {
    font-family: var(--mono);
    font-size: .76rem;
    padding: .12rem .48rem;
    border-radius: .35rem;
    border: 1px solid transparent;
    word-break: break-all;
  }
  .chip-phase { background: var(--chip-phase-bg); border-color: var(--chip-phase-bd); color: var(--chip-phase-fg); }
  .chip-container { background: var(--chip-container-bg); border-color: var(--chip-container-bd); color: var(--chip-container-fg); }

  /* Filters */
  .filter-bar { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .filter-pills { display: inline-flex; align-items: center; gap: .25rem; flex-wrap: wrap; }
  .pill-btn {
    padding: .24rem .58rem;
    font-size: .8rem;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--text-muted);
  }
  .pill-btn[aria-pressed="true"] {
    background: var(--text);
    color: var(--bg);
    border-color: var(--text);
    font-weight: 600;
  }
  .search-input { width: 210px; max-width: 100%; padding: .28rem .6rem; font-size: .84rem; }
  .instance-select { padding: .28rem .55rem; font-size: .82rem; }

  /* Recent reviews table */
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
    border-top: 1px solid var(--border);
    white-space: nowrap;
  }
  tbody tr:hover { background: var(--surface-hover); }
  .actions { display: flex; align-items: center; gap: .4rem; flex-wrap: nowrap; }
  .actions-col { text-align: right; }
  .actions-col .actions { justify-content: flex-end; }
  time { cursor: help; border-bottom: 1px dotted var(--border-strong); white-space: nowrap; }

  /* Empty state */
  .empty-state {
    padding: 1.35rem 1rem;
    text-align: center;
    color: var(--text-muted);
    background: var(--surface-2);
    border: 1px dashed var(--border-strong);
    border-radius: .6rem;
    font-size: .9rem;
  }
  .empty-state button { margin-left: .6rem; }

  /* Metrics drawer */
  .metrics-panel pre {
    margin: .65rem 0 0;
    padding: .85rem 1rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: .5rem;
    overflow-x: auto;
    font-size: .8rem;
    line-height: 1.45;
    max-height: 360px;
  }

  /* Learnings editor */
  .learnings-form { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; margin-bottom: .8rem; }
  .learnings-form label { font-size: .85rem; color: var(--text-muted); font-weight: 550; }
  .learnings-form input { flex: 1 1 240px; max-width: 380px; }
  .editor-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
    margin-bottom: .4rem;
    font-size: .85rem;
  }
  .editor-head label { font-weight: 550; color: var(--text-muted); }
  textarea {
    display: block;
    width: 100%;
    min-height: 10rem;
    resize: vertical;
    font-size: .84rem;
    line-height: 1.45;
    padding: .75rem;
  }
  .editor-foot { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; margin-top: .7rem; }
  .note { min-height: 1.35em; font-size: .85rem; color: var(--text-muted); }
  .note.error { color: var(--st-failed-fg); }
  .note.ok { color: var(--st-succeeded-fg); }

  /* Responsive phone layout */
  @media (max-width: 760px) {
    main { padding: .9rem .75rem 2.25rem; }
    .panel { padding: .95rem .9rem; }
    .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .search-input { width: 100%; }
    .filter-bar { width: 100%; }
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
    td.cell-pr::before { display: none; }
    td.actions-col { padding-top: .5rem; margin-top: .3rem; border-top: 1px solid var(--border); justify-content: flex-start; }
    td.actions-col::before { display: none; }
    .actions-col .actions { justify-content: flex-start; }
    .learnings-form input { max-width: none; width: 100%; }
    .learnings-form button { width: 100%; }
  }
  @media (max-width: 440px) {
    .summary-grid { grid-template-columns: 1fr; }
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
      <button id="refresh-now" class="btn-sm btn-ghost" type="button" hidden>Refresh</button>
      <button id="metrics" class="btn-sm btn-ghost" type="button" aria-expanded="false" aria-controls="metrics-panel" hidden>Metrics</button>
      <button id="theme-toggle" class="btn-sm btn-ghost" type="button" aria-label="Switch color theme">Theme: Auto</button>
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
    <section id="metrics-panel" class="panel metrics-panel" hidden>
      <div class="panel-head">
        <div class="panel-title"><h2>Prometheus metrics</h2></div>
        <div class="actions">
          <button id="metrics-refresh" class="btn-sm" type="button">Reload</button>
          <button id="metrics-copy" class="btn-sm" type="button">Copy</button>
          <button id="metrics-close" class="btn-sm btn-ghost" type="button">Close</button>
        </div>
      </div>
      <pre id="metric-output"></pre>
    </section>

    <div class="summary-grid" aria-label="Dashboard summary">
      <div class="stat-card">
        <span class="stat-label">Active now</span>
        <span id="stat-active" class="stat-value">0</span>
        <span id="stat-active-detail" class="stat-detail">Idle</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Instances</span>
        <div id="stat-instances" class="inst-list"><span class="quiet">None detected</span></div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Recent outcomes</span>
        <span id="stat-completed" class="stat-value">0</span>
        <div id="stat-outcomes" class="outcome-dots"></div>
      </div>
      <div class="stat-card">
        <span class="stat-label">Active workload</span>
        <span id="stat-workload" class="stat-value">0</span>
        <span id="stat-workload-detail" class="stat-detail">0 phases · 0 containers</span>
      </div>
    </div>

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
        <div class="filter-bar">
          <div id="status-filters" class="filter-pills" role="group" aria-label="Filter by outcome">
            <button type="button" class="pill-btn" data-filter="all" aria-pressed="true">All</button>
            <button type="button" class="pill-btn" data-filter="succeeded" aria-pressed="false">Succeeded</button>
            <button type="button" class="pill-btn" data-filter="failed" aria-pressed="false">Failed</button>
            <button type="button" class="pill-btn" data-filter="cancelled" aria-pressed="false">Cancelled</button>
            <button type="button" class="pill-btn" data-filter="skipped" aria-pressed="false">Skipped</button>
          </div>
          <select id="instance-filter" class="instance-select" aria-label="Filter by instance" hidden>
            <option value="all">All instances</option>
          </select>
          <input id="search" class="search-input" type="search" placeholder="Filter repo, PR, SHA…" aria-label="Filter recent reviews">
        </div>
      </div>
      <div id="recent-empty" class="empty-state" hidden></div>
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
        <div class="panel-title">
          <h2 id="learnings-heading">Repository learnings</h2>
          <span id="learning-badge" class="count-pill" hidden></span>
        </div>
      </div>
      <form id="load" class="learnings-form">
        <label for="repo">Repository</label>
        <input id="repo" list="repo-suggestions" placeholder="owner/repo" required>
        <datalist id="repo-suggestions"></datalist>
        <button type="submit">Load</button>
      </form>
      <div class="editor-head">
        <label for="learnings" id="learning-source">Learnings (JSONL)</label>
        <span id="learning-meta" class="quiet num"></span>
      </div>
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
  const on = (id, event, fn) => { const el = byId(id); if (el && el.addEventListener) el.addEventListener(event, fn); };

  let token = "", loadedRepo = "", etag = "", activityError = "";
  let editorGeneration = 0;
  let refreshTimer;
  let latestRows = [];
  let lastUpdatedAt = 0;
  let statusFilter = "all";
  let instanceFilter = "all";
  let searchQuery = "";
  let savedText = "";

  const isActive = (run) => run.status === "running" || run.status === "cancelling";
  const repoPath = (repo) => String(repo ?? "").split("/").map(encodeURIComponent).join("/");
  const validRepo = (repo) => /^[^/\s]+\/[^/\s]+$/.test(String(repo ?? ""));
  const validPr = (pr) => Number.isInteger(Number(pr)) && Number(pr) > 0;
  const validSha = (sha) => /^[a-f0-9]{7,40}$/i.test(String(sha ?? ""));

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
    const seconds = total % 60;
    if (hours > 0) return hours + "h " + minutes + "m";
    return minutes + "m " + seconds + "s";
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
    const days = Math.floor(hr / 24);
    return days + "d ago";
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

  function makePrElement(run) {
    const label = String(run.repo ?? "") + " #" + String(run.pr ?? "");
    if (!validRepo(run.repo) || !validPr(run.pr)) return makeEl("span", "pr-link", label);
    const link = makeEl("a", "pr-link", label);
    link.href = "https://github.com/" + repoPath(run.repo) + "/pull/" + encodeURIComponent(String(run.pr));
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function makeShaElement(run) {
    const raw = String(run.headSha ?? "");
    if (!raw) return makeEl("span", "quiet", "—");
    const short = raw.slice(0, 7);
    if (validRepo(run.repo) && validSha(raw)) {
      const link = makeEl("a", "sha", short);
      link.href = "https://github.com/" + repoPath(run.repo) + "/commit/" + encodeURIComponent(raw);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.title = raw;
      return link;
    }
    const span = makeEl("span", "sha", short);
    span.title = raw;
    return span;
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

  function openLearningsFor(repo) {
    const input = byId("repo");
    if (input) {
      input.value = String(repo ?? "");
      input.focus();
    }
    const section = byId("learnings-section");
    if (section && section.scrollIntoView) section.scrollIntoView({ behavior: "smooth", block: "nearest" });
    void loadLearnings();
  }

  async function control(run, action) {
    activityError = "";
    try { await api("/api/reviews/" + encodeURIComponent(String(run.id)) + "/" + action, { method: "POST" }); }
    catch (error) { activityError = error.message; }
    await refresh();
  }

  function renderSummary(rows) {
    const active = rows.filter(isActive);
    const completed = rows.filter((r) => !isActive(r));
    const runningCount = active.filter((r) => r.status === "running").length;
    const cancellingCount = active.filter((r) => r.status === "cancelling").length;

    const statActive = byId("stat-active");
    if (statActive) statActive.textContent = String(active.length);
    const statActiveDetail = byId("stat-active-detail");
    if (statActiveDetail) {
      if (!active.length) statActiveDetail.textContent = "All instances idle";
      else {
        const parts = [];
        if (runningCount) parts.push(runningCount + " running");
        if (cancellingCount) parts.push(cancellingCount + " cancelling");
        statActiveDetail.textContent = parts.join(" · ");
      }
    }

    const activePill = byId("active");
    if (activePill) activePill.textContent = active.length + " active";

    // Instances breakdown
    const instMap = new Map();
    for (const run of rows) {
      const key = run.instance ? String(run.instance) : "local";
      const entry = instMap.get(key) ?? { active: 0, done: 0 };
      if (isActive(run)) entry.active++;
      else entry.done++;
      instMap.set(key, entry);
    }
    const instBox = byId("stat-instances");
    if (instBox && instBox.replaceChildren) {
      instBox.replaceChildren();
      const keys = [...instMap.keys()].sort();
      if (!keys.length) {
        instBox.append(makeEl("span", "quiet", "No reviews reported yet"));
      } else {
        for (const key of keys) {
          const counts = instMap.get(key);
          const row = makeEl("div", "inst-row");
          row.append(key === "local" ? makeEl("span", "inst-badge", "local") : makeInstanceBadge(key));
          row.append(makeEl("span", "quiet", counts.active + " active · " + counts.done + " done"));
          instBox.append(row);
        }
      }
    }

    // Populate instance filter options when multiple instances exist
    const instSelect = byId("instance-filter");
    if (instSelect && instSelect.replaceChildren) {
      const instanceKeys = [...new Set(rows.map((r) => r.instance).filter(Boolean).map(String))].sort();
      instSelect.hidden = instanceKeys.length < 2;
      if (!instanceKeys.includes(instanceFilter)) instanceFilter = "all";
      instSelect.replaceChildren();
      const allOpt = makeEl("option", "", "All instances");
      allOpt.value = "all";
      instSelect.append(allOpt);
      for (const inst of instanceKeys) {
        const opt = makeEl("option", "", inst === "8090" ? "blue :8090" : inst === "8091" ? "green :8091" : ":" + inst);
        opt.value = inst;
        instSelect.append(opt);
      }
      instSelect.value = instanceFilter;
    }

    // Recent outcomes
    const statCompleted = byId("stat-completed");
    if (statCompleted) statCompleted.textContent = String(completed.length);
    const outcomesBox = byId("stat-outcomes");
    if (outcomesBox && outcomesBox.replaceChildren) {
      outcomesBox.replaceChildren();
      const counts = { succeeded: 0, failed: 0, cancelled: 0, skipped: 0 };
      for (const run of completed) if (run.status in counts) counts[run.status]++;
      for (const key of ["succeeded", "failed", "cancelled", "skipped"]) {
        const item = makeEl("span", "outcome-item");
        item.append(makeEl("span", "dot dot-" + key), document.createTextNode(counts[key] + " " + key));
        outcomesBox.append(item);
      }
    }

    // Active workload (phases + containers)
    const totalPhases = active.reduce((sum, r) => sum + (Array.isArray(r.phases) ? r.phases.length : 0), 0);
    const totalContainers = active.reduce((sum, r) => sum + (Array.isArray(r.containers) ? r.containers.length : 0), 0);
    const statWorkload = byId("stat-workload");
    if (statWorkload) statWorkload.textContent = String(totalPhases + totalContainers);
    const statWorkloadDetail = byId("stat-workload-detail");
    if (statWorkloadDetail) {
      statWorkloadDetail.textContent = totalPhases + (totalPhases === 1 ? " phase" : " phases") + " · " + totalContainers + (totalContainers === 1 ? " container" : " containers");
    }

    // Repo suggestions for learnings editor
    const datalist = byId("repo-suggestions");
    if (datalist && datalist.replaceChildren) {
      datalist.replaceChildren();
      const repos = [...new Set(rows.map((r) => r.repo).filter(Boolean).map(String))].sort();
      for (const repo of repos) {
        const opt = makeEl("option");
        opt.value = repo;
        datalist.append(opt);
      }
    }
  }

  function renderActive(rows) {
    const container = byId("active-runs");
    if (!container || !container.replaceChildren) return;
    const active = rows
      .filter(isActive)
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "running" ? -1 : 1));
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
      const phases = Array.isArray(run.phases) ? run.phases : [];
      const containers = Array.isArray(run.containers) ? run.containers : [];
      if (!phases.length && !containers.length) {
        chips.append(makeEl("span", "quiet", "Starting up — no active phases or containers reported yet."));
      } else {
        if (phases.length) {
          const row = makeEl("div", "chip-row");
          row.append(makeEl("span", "chip-label", "Phases"));
          for (const phase of phases) row.append(makeEl("span", "chip chip-phase", phase));
          chips.append(row);
        }
        if (containers.length) {
          const row = makeEl("div", "chip-row");
          row.append(makeEl("span", "chip-label", "Containers"));
          for (const c of containers) row.append(makeEl("span", "chip chip-container", c));
          chips.append(row);
        }
      }

      card.append(top, meta, chips);
      container.append(card);
    }
  }

  function renderRecent(rows) {
    const body = byId("runs");
    const emptyEl = byId("recent-empty");
    const tableWrap = byId("recent-table-wrap");
    const countPill = byId("recent-count");
    if (!body || !body.replaceChildren) return;

    const completed = rows.filter((r) => !isActive(r));
    const q = searchQuery.trim().toLowerCase();
    const filtered = completed.filter((run) => {
      if (statusFilter !== "all" && run.status !== statusFilter) return false;
      if (instanceFilter !== "all" && String(run.instance ?? "") !== instanceFilter) return false;
      if (q) {
        const hay = (String(run.repo ?? "") + " #" + String(run.pr ?? "") + " " + String(run.headSha ?? "") + " " + String(run.action ?? "")).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (countPill) {
      countPill.textContent = filtered.length === completed.length
        ? String(completed.length)
        : filtered.length + " of " + completed.length;
    }

    body.replaceChildren();
    if (!filtered.length) {
      if (tableWrap) tableWrap.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        emptyEl.replaceChildren();
        if (!completed.length) {
          emptyEl.textContent = "No completed reviews on this server yet.";
        } else {
          emptyEl.append(document.createTextNode("No reviews match the current filter."));
          emptyEl.append(makeButton("Clear filters", "btn-sm", () => {
            statusFilter = "all";
            instanceFilter = "all";
            searchQuery = "";
            const searchEl = byId("search");
            if (searchEl) searchEl.value = "";
            updateFilterButtons();
            renderRecent(latestRows);
          }));
        }
      }
      return;
    }

    if (tableWrap) tableWrap.hidden = false;
    if (emptyEl) emptyEl.hidden = true;

    for (const run of filtered) {
      const row = body.insertRow();

      const prCell = row.insertCell();
      prCell.className = "cell-pr";
      prCell.append(makePrElement(run));

      const shaCell = row.insertCell();
      shaCell.dataset.label = "Commit";
      shaCell.append(makeShaElement(run));

      const instCell = row.insertCell();
      instCell.dataset.label = "Instance";
      instCell.append(makeInstanceBadge(run.instance));

      const statusCell = row.insertCell();
      statusCell.dataset.label = "Outcome";
      statusCell.append(makeStatusBadge(run.status));

      const triggerCell = row.insertCell();
      triggerCell.dataset.label = "Trigger";
      triggerCell.append(makeEl("span", "trigger-tag", String(run.action ?? "—")));

      const durCell = row.insertCell();
      durCell.dataset.label = "Duration";
      durCell.className = "num";
      durCell.textContent = formatDuration(run.elapsedMs);

      const startedCell = row.insertCell();
      startedCell.dataset.label = "Started";
      startedCell.append(makeTimeElement(run.startedAt));

      const actionsCell = row.insertCell();
      actionsCell.className = "actions-col";
      const group = makeEl("div", "actions");
      if (run.canRetry) group.append(makeButton("Retry", "btn-sm", () => control(run, "retry"), run.id + ":retry"));
      group.append(makeButton("Learnings", "btn-sm btn-ghost", () => openLearningsFor(run.repo), run.id + ":learnings"));
      actionsCell.append(group);
    }
  }

  function renderAll(rows) {
    const root = byId("dashboard");
    const activeEl = typeof document !== "undefined" ? document.activeElement : null;
    const focus = root && root.contains && activeEl && root.contains(activeEl) && activeEl.dataset ? activeEl.dataset.focus : "";
    renderSummary(rows);
    renderActive(rows);
    renderRecent(rows);
    if (focus && root && root.querySelectorAll) {
      [...root.querySelectorAll("[data-focus]")].find((item) => item.dataset.focus === focus)?.focus();
    }
    const statusEl = byId("activity-status");
    if (statusEl) statusEl.textContent = activityError;
  }

  function updateSyncMeta(ok, errorText) {
    const dot = byId("live-dot");
    const text = byId("sync-text");
    if (dot) dot.className = ok ? "live-dot" : "live-dot error";
    if (text) text.textContent = ok ? "Live · " + new Date(lastUpdatedAt).toLocaleTimeString() : ("Sync error" + (errorText ? ": " + errorText : ""));
  }

  async function refresh() {
    const rows = await (await api("/api/activity")).json();
    latestRows = Array.isArray(rows) ? rows : [];
    lastUpdatedAt = Date.now();
    renderAll(latestRows);
    updateSyncMeta(true);
  }

  async function follow() {
    try { await refresh(); }
    catch (error) {
      const statusEl = byId("activity-status");
      if (statusEl) statusEl.textContent = error.message;
      updateSyncMeta(false, error.message);
    }
    refreshTimer = setTimeout(follow, 3000);
  }

  function updateLearningMeta() {
    const ta = byId("learnings");
    const meta = byId("learning-meta");
    if (!ta || !meta) return;
    if (ta.disabled) { meta.textContent = ""; return; }
    const val = ta.value || "";
    const lines = val ? val.split("\n").filter((l) => l.trim()).length : 0;
    const bytes = typeof TextEncoder !== "undefined" ? new TextEncoder().encode(val).length : val.length;
    const dirty = val !== savedText ? " · Unsaved changes" : "";
    meta.textContent = lines + (lines === 1 ? " entry" : " entries") + " · " + (bytes / 1024).toFixed(1) + " / 128 KiB" + dirty;
  }

  function resetEditor() {
    editorGeneration++;
    loadedRepo = "";
    etag = "";
    savedText = "";
    const ta = byId("learnings");
    const saveBtn = byId("save");
    const badge = byId("learning-badge");
    if (ta) { ta.disabled = true; ta.value = ""; }
    if (saveBtn) saveBtn.disabled = true;
    if (badge) badge.hidden = true;
    updateLearningMeta();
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
      savedText = view.text;
      byId("learnings").value = view.text;
      byId("learnings").disabled = byId("save").disabled = false;
      const isOperator = view.location === "operator";
      byId("learning-source").textContent = isOperator ? "Operator learnings (JSONL)" : "Repository learnings (JSONL)";
      const badge = byId("learning-badge");
      if (badge) { badge.textContent = isOperator ? "Host override" : "Repository baseline"; badge.hidden = false; }
      const status = byId("learning-status");
      status.textContent = "";
      if ("className" in status) status.className = "note";
      updateLearningMeta();
    } catch (error) {
      if (generation === editorGeneration) {
        const status = byId("learning-status");
        status.textContent = error.message;
        if ("className" in status) status.className = "note error";
      }
    }
  }

  function updateFilterButtons() {
    const group = byId("status-filters");
    if (!group || !group.querySelectorAll) return;
    group.querySelectorAll("button[data-filter]").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.filter === statusFilter ? "true" : "false");
    });
  }

  on("status-filters", "click", (event) => {
    const btn = event.target && event.target.closest ? event.target.closest("button[data-filter]") : null;
    if (!btn) return;
    statusFilter = btn.dataset.filter || "all";
    updateFilterButtons();
    renderRecent(latestRows);
  });

  on("instance-filter", "change", (event) => {
    instanceFilter = event.target.value || "all";
    renderRecent(latestRows);
  });

  on("search", "input", (event) => {
    searchQuery = event.target.value || "";
    renderRecent(latestRows);
  });

  on("refresh-now", "click", () => { void refresh().catch((error) => { const el = byId("activity-status"); if (el) el.textContent = error.message; updateSyncMeta(false, error.message); }); });

  on("login", "submit", async (event) => {
    event.preventDefault();
    token = byId("token").value;
    try {
      await refresh();
      byId("token").value = "";
      byId("sign-in").hidden = true;
      byId("dashboard").hidden = false;
      const metricsBtn = byId("metrics"); if (metricsBtn) metricsBtn.hidden = false;
      const refreshBtn = byId("refresh-now"); if (refreshBtn) refreshBtn.hidden = false;
      const syncMeta = byId("sync-meta"); if (syncMeta) syncMeta.hidden = false;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(follow, 3000);
    } catch (error) { byId("login-status").textContent = error.message; }
  });

  on("load", "submit", (event) => { event.preventDefault(); void loadLearnings(); });
  on("repo", "input", resetEditor);
  on("learnings", "input", updateLearningMeta);

  on("save", "click", async () => {
    const generation = editorGeneration;
    const text = byId("learnings").value;
    byId("save").disabled = true;
    try {
      const response = await api("/api/learnings/" + repoPath(loadedRepo), { method: "PUT", headers: { "if-match": etag }, body: text });
      if (generation !== editorGeneration) return;
      etag = response.headers.get("etag");
      savedText = text;
      byId("learning-source").textContent = "Operator learnings (JSONL)";
      const badge = byId("learning-badge");
      if (badge) { badge.textContent = "Host override"; badge.hidden = false; }
      const status = byId("learning-status");
      status.textContent = byId("learnings").value === text ? "Saved for future reviews." : "Saved. Newer edits are still unsaved.";
      if ("className" in status) status.className = "note ok";
      updateLearningMeta();
    } catch (error) {
      if (generation === editorGeneration) {
        const status = byId("learning-status");
        status.textContent = error.message;
        if ("className" in status) status.className = "note error";
      }
    } finally {
      if (generation === editorGeneration) byId("save").disabled = false;
    }
  });

  async function loadMetrics() {
    const output = byId("metric-output");
    const panel = byId("metrics-panel");
    output.textContent = await (await api("/metrics")).text();
    if (panel) panel.hidden = false;
    byId("metrics").setAttribute("aria-expanded", "true");
  }

  on("metrics", "click", async () => {
    const panel = byId("metrics-panel");
    if (panel && !panel.hidden) {
      panel.hidden = true;
      byId("metrics").setAttribute("aria-expanded", "false");
      return;
    }
    try { await loadMetrics(); }
    catch (error) { byId("activity-status").textContent = error.message; }
  });

  on("metrics-refresh", "click", () => { void loadMetrics().catch((error) => { byId("activity-status").textContent = error.message; }); });
  on("metrics-close", "click", () => {
    const panel = byId("metrics-panel");
    if (panel) panel.hidden = true;
    const btn = byId("metrics");
    if (btn) btn.setAttribute("aria-expanded", "false");
  });
  on("metrics-copy", "click", async () => {
    const output = byId("metric-output");
    const copyBtn = byId("metrics-copy");
    if (!output || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(output.textContent || "");
      if (copyBtn) { copyBtn.textContent = "Copied"; setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500); }
    } catch {}
  });

  // Theme switcher (Auto -> Light -> Dark)
  const themes = ["auto", "light", "dark"];
  let themeIndex = 0;
  function applyTheme(mode) {
    const root = document.documentElement;
    if (root && root.dataset) {
      if (mode === "auto") delete root.dataset.theme;
      else root.dataset.theme = mode;
    }
    const btn = byId("theme-toggle");
    if (btn) btn.textContent = "Theme: " + mode[0].toUpperCase() + mode.slice(1);
    try { if (typeof localStorage !== "undefined") localStorage.setItem("leveret-theme", mode); } catch {}
  }
  try {
    if (typeof localStorage !== "undefined") {
      const stored = localStorage.getItem("leveret-theme");
      const idx = themes.indexOf(stored);
      if (idx !== -1) themeIndex = idx;
    }
  } catch {}
  applyTheme(themes[themeIndex]);
  on("theme-toggle", "click", () => {
    themeIndex = (themeIndex + 1) % themes.length;
    applyTheme(themes[themeIndex]);
  });
</script>
</body>
</html>`;
}
