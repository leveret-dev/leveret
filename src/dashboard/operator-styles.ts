/**
 * Inline CSS for Leveret's operator dashboard.
 *
 * Uses system font stacks only (no web fonts), light and dark themes via
 * `prefers-color-scheme` with an optional in-memory `data-theme` override,
 * and zero external URLs so it stays under the strict CSP.
 */
/** The dark palette, shared by the system preference and the explicit dark theme. */
const DARK_TOKENS = String.raw`
    --chrome-bg: #161120;
    --chrome-border: #2a213b;
    --bg: #0e1017;
    --surface: #151924;
    --surface-2: #1b202e;
    --surface-hover: #232a3c;
    --border: #2a3145;
    --border-strong: #3b4561;
    --text: #ebeff7;
    --text-muted: #a1adc4;
    --text-subtle: #828fa8;
    --primary: #7c5dfa;
    --primary-hover: #9075ff;
    --primary-fg: #ffffff;
    --primary-soft-bg: rgba(124, 93, 250, .18);
    --primary-soft-bd: rgba(154, 130, 255, .45);
    --primary-soft-fg: #c6b7ff;
    --link: #99b8ff;
    --link-hover: #c2d6ff;
    --focus: #9a82ff;
    --shadow: 0 1px 2px rgba(0, 0, 0, .35);
    --shadow-md: 0 6px 18px rgba(0, 0, 0, .42);
    --st-pending-bg: rgba(148, 163, 184, .12);
    --st-pending-bd: rgba(148, 163, 184, .3);
    --st-pending-fg: #a7b4c9;
    --st-running-bg: rgba(59, 130, 246, .16);
    --st-running-bd: rgba(96, 165, 250, .45);
    --st-running-fg: #82b8ff;
    --st-cancelling-bg: rgba(245, 158, 11, .16);
    --st-cancelling-bd: rgba(251, 191, 36, .42);
    --st-cancelling-fg: #fcd34d;
    --st-done-bg: rgba(34, 197, 94, .15);
    --st-done-bd: rgba(74, 222, 128, .38);
    --st-done-fg: #5ee38d;
    --st-failed-bg: rgba(244, 63, 94, .16);
    --st-failed-bd: rgba(251, 113, 133, .45);
    --st-failed-fg: #fca5a5;
    --st-cancelled-bg: rgba(148, 163, 184, .14);
    --st-cancelled-bd: rgba(148, 163, 184, .32);
    --st-cancelled-fg: #cbd5e1;
    --st-skipped-bg: rgba(167, 139, 250, .15);
    --st-skipped-bd: rgba(167, 139, 250, .38);
    --st-skipped-fg: #c9b8ff;
    --inst-blue-bg: rgba(59, 130, 246, .16);
    --inst-blue-bd: rgba(96, 165, 250, .42);
    --inst-blue-fg: #93c5fd;
    --inst-green-bg: rgba(16, 185, 129, .16);
    --inst-green-bd: rgba(52, 211, 153, .42);
    --inst-green-fg: #6ee7b7;
    --inst-other-bg: rgba(148, 163, 184, .14);
    --inst-other-bd: rgba(148, 163, 184, .32);
    --inst-other-fg: #cbd5e1;
    --danger-bg: rgba(244, 63, 94, .15);
    --danger-bd: rgba(251, 113, 133, .45);
    --danger-fg: #fca5a5;
    --danger-hover: rgba(244, 63, 94, .26);
    --chip-phase-bg: rgba(96, 165, 250, .14);
    --chip-phase-bd: rgba(96, 165, 250, .34);
    --chip-phase-fg: #93c5fd;
    --chip-container-bg: rgba(148, 163, 184, .12);
    --chip-container-bd: rgba(148, 163, 184, .28);
    --chip-container-fg: #cbd5e1;
    --tr-bg: #10141e;
    --tr-tool-bg: rgba(59, 130, 246, .14);
    --tr-tool-fg: #93c5fd;
    --tr-result-bg: rgba(148, 163, 184, .1);
    --tr-result-fg: #c6d0e0;
    --tr-subagent-bg: rgba(124, 93, 250, .16);
    --tr-subagent-bd: rgba(167, 139, 250, .5);
    --tr-subagent-fg: #c9b8ff;
    --tr-thinking-bg: rgba(148, 163, 184, .08);
    --tr-thinking-fg: #9ca7bc;
    --tr-assistant-bg: #171c29;
    --tr-error-bg: rgba(244, 63, 94, .16);
    --tr-error-bd: rgba(251, 113, 133, .45);
    --tr-error-fg: #fca5a5;
  `;

export function operatorStyles(): string {
  return String.raw`
  :root {
    color-scheme: light dark;
    font-synthesis: none;
    text-rendering: optimizeLegibility;

    /* Leveret brand chrome (from assets/logo.svg: deep plum-indigo #1d1728, diff-plus lime #a7ec21, diff-minus coral #ff6b68) */
    --chrome-bg: #1d1728;
    --chrome-border: #2f2642;
    --chrome-fg: #fafafa;
    --chrome-muted: rgba(250, 250, 250, .72);
    --brand-accent: #a7ec21;
    --brand-coral: #ff6b68;

    /* Light theme surfaces & ink (Andaru-inspired cool ground + crisp cards) */
    --bg: #f2f4f7;
    --surface: #ffffff;
    --surface-2: #f7f8fb;
    --surface-hover: #eef1f6;
    --border: #d0d7e2;
    --border-strong: #b6c0cf;
    --text: #171a26;
    --text-muted: #50596c;
    --text-subtle: #646f84;

    /* Primary action palette (Leveret indigo-plum, >= 6.5:1 on white) */
    --primary: #5236b8;
    --primary-hover: #42299b;
    --primary-fg: #ffffff;
    --primary-soft-bg: #f1edff;
    --primary-soft-bd: #cfc3fa;
    --primary-soft-fg: #42299b;

    --link: #3d2ca6;
    --link-hover: #281b75;
    --focus: #5236b8;
    --shadow: 0 1px 2px rgba(23, 26, 38, .05), 0 1px 3px rgba(23, 26, 38, .04);
    --shadow-md: 0 4px 12px rgba(23, 26, 38, .08);

    /* Semantic states (review + pipeline steps) */
    --st-pending-bg: #f1f4f9;
    --st-pending-bd: #cbd4e1;
    --st-pending-fg: #4b5565;

    --st-running-bg: #eef4ff;
    --st-running-bd: #9ec0fa;
    --st-running-fg: #1d4ed8;

    --st-cancelling-bg: #fffbeb;
    --st-cancelling-bd: #f6cf65;
    --st-cancelling-fg: #a15c07;

    --st-done-bg: #edfbf1;
    --st-done-bd: #86dfaa;
    --st-done-fg: #146c37;

    --st-failed-bg: #fef1f2;
    --st-failed-bd: #f7a4ab;
    --st-failed-fg: #b4232c;

    --st-cancelled-bg: #f1f4f9;
    --st-cancelled-bd: #c6d0dd;
    --st-cancelled-fg: #4b5565;

    --st-skipped-bg: #f4f1fe;
    --st-skipped-bd: #cfc2fa;
    --st-skipped-fg: #5b37b7;

    /* Instances */
    --inst-blue-bg: #eff6ff;
    --inst-blue-bd: #93c5fd;
    --inst-blue-fg: #1e40af;
    --inst-green-bg: #ecfdf5;
    --inst-green-bd: #6ee7b7;
    --inst-green-fg: #065f46;
    --inst-other-bg: #f1f4f9;
    --inst-other-bd: #cbd4e1;
    --inst-other-fg: #334155;

    --danger-bg: #fef1f2;
    --danger-bd: #f4a4ab;
    --danger-fg: #b4232c;
    --danger-hover: #fde2e4;

    --chip-phase-bg: #eff5ff;
    --chip-phase-bd: #bdd6fe;
    --chip-phase-fg: #1e4ea8;
    --chip-container-bg: #f1f4f9;
    --chip-container-bd: #cbd4e1;
    --chip-container-fg: #364152;

    /* Transcript entry tones */
    --tr-bg: #f8f9fc;
    --tr-tool-bg: #eef4ff;
    --tr-tool-fg: #1e40af;
    --tr-result-bg: #f1f4f9;
    --tr-result-fg: #334155;
    --tr-subagent-bg: #f4f0ff;
    --tr-subagent-bd: #b69ef8;
    --tr-subagent-fg: #4c2ba8;
    --tr-thinking-bg: #f6f7fa;
    --tr-thinking-fg: #586276;
    --tr-assistant-bg: #ffffff;
    --tr-error-bg: #fef1f2;
    --tr-error-bd: #f4a4ab;
    --tr-error-fg: #b4232c;

    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    --sans: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    --radius: .5rem;
    --radius-sm: .35rem;
    --header-h: 3.5rem;

    font: 14px/1.5 var(--sans);
    background: var(--bg);
    color: var(--text);
  }

  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {${DARK_TOKENS}}
  }

  :root[data-theme="dark"] {
    color-scheme: dark;${DARK_TOKENS}}

  :root[data-theme="light"] {
    color-scheme: light;
  }

  html { scrollbar-gutter: stable; }
  * { box-sizing: border-box; }
  body { margin: 0; min-width: 20rem; min-height: 100vh; background: var(--bg); color: var(--text); }

  h1, h2, h3 { margin: 0; font-weight: 650; letter-spacing: -.015em; }
  h1 { font-size: 1.12rem; line-height: 1.2; }
  h2 { font-size: 1.05rem; line-height: 1.3; }
  h3 { font-size: .92rem; line-height: 1.35; }
  p { margin: 0; }
  a { color: var(--link); text-decoration: none; }
  a:hover { color: var(--link-hover); text-decoration: underline; }
  :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  [hidden] { display: none !important; }

  /* Persistent dark chrome header (Andaru AppFrame style in Leveret plum) */
  .app-header {
    position: sticky;
    top: 0;
    z-index: 20;
    height: var(--header-h);
    background: var(--chrome-bg);
    border-bottom: 1px solid var(--chrome-border);
    color: var(--chrome-fg);
  }
  .app-header-inner {
    max-width: 1480px;
    height: 100%;
    margin: 0 auto;
    padding: 0 clamp(.85rem, 2.5vw, 1.75rem);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .75rem;
  }
  .app-brand {
    display: flex;
    align-items: center;
    gap: .65rem;
    min-width: 0;
  }
  .brand-mark {
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    display: block;
    border-radius: .42rem;
  }
  .brand-name {
    font-size: 1.08rem;
    font-weight: 700;
    letter-spacing: -.02em;
    color: var(--chrome-fg);
  }
  .brand-sub {
    color: var(--chrome-muted);
    font-size: .85rem;
    font-weight: 450;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .header-controls {
    display: flex;
    align-items: center;
    gap: .5rem;
    flex-shrink: 0;
  }
  .sync-meta {
    display: inline-flex;
    align-items: center;
    gap: .42rem;
    font-size: .8rem;
    color: rgba(250, 250, 250, .86);
    padding: .24rem .62rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, .08);
    border: 1px solid rgba(255, 255, 255, .18);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .sync-meta.is-error {
    background: #b4232c;
    border-color: #f4a4ab;
    color: #ffffff;
    font-weight: 600;
  }
  .live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--brand-accent);
    display: inline-block;
    flex-shrink: 0;
  }
  .live-dot.error { background: #ffffff; }

  .header-btn {
    background: transparent;
    border: 1px solid rgba(255, 255, 255, .28);
    color: var(--chrome-fg);
    border-radius: var(--radius-sm);
    padding: .28rem .58rem;
    font-size: .8rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }
  .header-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, .12);
    border-color: rgba(255, 255, 255, .45);
  }
  .header-btn:focus-visible { outline-color: var(--brand-accent); }
  .header-btn-subtle {
    border-color: rgba(255, 255, 255, .18);
    color: rgba(250, 250, 250, .82);
  }
  .header-btn-subtle:hover:not(:disabled) {
    color: var(--chrome-fg);
  }

  main {
    max-width: 1480px;
    margin: 0 auto;
    padding: 1.25rem clamp(.85rem, 2.5vw, 1.75rem) 3rem;
  }

  /* Form controls & buttons */
  input, textarea, button {
    font: inherit;
    color: inherit;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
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
    background: var(--primary);
    color: var(--primary-fg);
    border-color: transparent;
    font-weight: 600;
  }
  #login button[type="submit"]:hover:not(:disabled), #save:hover:not(:disabled) {
    background: var(--primary-hover);
    border-color: transparent;
  }
  .btn-sm { padding: .28rem .6rem; font-size: .82rem; border-radius: var(--radius-sm); }
  .btn-danger { background: var(--danger-bg); border-color: var(--danger-bd); color: var(--danger-fg); }
  .btn-danger:hover:not(:disabled) { background: var(--danger-hover); border-color: var(--danger-fg); }
  .btn-ghost { background: transparent; border-color: var(--border); }
  .btn-soft { background: var(--primary-soft-bg); border-color: var(--primary-soft-bd); color: var(--primary-soft-fg); font-weight: 600; }
  .btn-soft:hover:not(:disabled) { border-color: var(--primary); background: var(--primary-soft-bg); }

  /* Sign-in card (Andaru SignInCard structure) */
  .login-wrap {
    min-height: calc(100vh - var(--header-h) - 3rem);
    display: grid;
    place-items: center;
    padding: 1.5rem 0;
  }
  #sign-in {
    width: min(100%, 26rem);
    background: var(--surface);
    border: 1px solid var(--border);
    border-top: 4px solid var(--primary);
    border-radius: var(--radius);
    padding: 1.75rem;
    box-shadow: var(--shadow-md);
  }
  .sign-in-head {
    display: flex;
    align-items: center;
    gap: .85rem;
    margin-bottom: 1.15rem;
  }
  .sign-in-mark {
    width: 44px;
    height: 44px;
    border-radius: .6rem;
    flex-shrink: 0;
    display: block;
  }
  #sign-in h2 { font-size: 1.2rem; margin-bottom: .15rem; }
  .sign-in-copy { color: var(--text-muted); font-size: .88rem; }
  #login { display: flex; flex-direction: column; gap: .7rem; }
  #login label { font-size: .84rem; font-weight: 600; color: var(--text-muted); }
  #login input { width: 100%; padding: .55rem .75rem; }
  #login button { width: 100%; padding: .6rem .85rem; margin-top: .25rem; }
  .login-alert {
    margin: 0 0 .9rem;
    padding: .6rem .75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--st-failed-bd);
    background: var(--st-failed-bg);
    color: var(--st-failed-fg);
    font-size: .84rem;
    line-height: 1.45;
  }
  .login-alert[data-tone="notice"] {
    border-color: var(--st-cancelling-bd);
    background: var(--st-cancelling-bg);
    color: var(--st-cancelling-fg);
  }
  .login-alert:empty { display: none; }
  .sign-in-foot {
    margin-top: 1rem;
    padding-top: .85rem;
    border-top: 1px solid var(--border);
    font-size: .8rem;
    color: var(--text-subtle);
  }

  /* Panels */
  .panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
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
    font-size: .76rem;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    padding: .12rem .52rem;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
  }
  .outcomes-summary { font-size: .84rem; color: var(--text-muted); font-variant-numeric: tabular-nums; }

  /* Badges */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: .35rem;
    font-size: .76rem;
    font-weight: 600;
    padding: .15rem .54rem;
    border-radius: 999px;
    border: 1px solid transparent;
    white-space: nowrap;
    line-height: 1.3;
  }
  .state[data-status="pending"] { background: var(--st-pending-bg); border-color: var(--st-pending-bd); color: var(--st-pending-fg); }
  .state[data-status="running"] { background: var(--st-running-bg); border-color: var(--st-running-bd); color: var(--st-running-fg); }
  .state[data-status="cancelling"] { background: var(--st-cancelling-bg); border-color: var(--st-cancelling-bd); color: var(--st-cancelling-fg); }
  .state[data-status="succeeded"],
  .state[data-status="done"],
  .state[data-status="exited"] { background: var(--st-done-bg); border-color: var(--st-done-bd); color: var(--st-done-fg); }
  .state[data-status="failed"] { background: var(--st-failed-bg); border-color: var(--st-failed-bd); color: var(--st-failed-fg); }
  .state[data-status="cancelled"],
  .state[data-status="removed"],
  .state[data-status="unknown"],
  .state[data-status="not reported"] { background: var(--st-cancelled-bg); border-color: var(--st-cancelled-bd); color: var(--st-cancelled-fg); }
  .state[data-status="skipped"] { background: var(--st-skipped-bg); border-color: var(--st-skipped-bd); color: var(--st-skipped-fg); }
  .state[data-status="chosen"],
  .state[data-status="kept"],
  .state[data-status="posted"],
  .state[data-status="confirmed"],
  .state[data-status="demonstrated"],
  .state[data-status="fix"] { background: var(--st-done-bg); border-color: var(--st-done-bd); color: var(--st-done-fg); }
  .state[data-status="updated"] { background: var(--st-running-bg); border-color: var(--st-running-bd); color: var(--st-running-fg); }
  .state[data-status="withheld"],
  .state[data-status="unsettled"],
  .state[data-status="undemonstrated"],
  .state[data-status="suspicion"] { background: var(--st-cancelling-bg); border-color: var(--st-cancelling-bd); color: var(--st-cancelling-fg); }
  .state[data-status="disclosed"] { background: var(--st-skipped-bg); border-color: var(--st-skipped-bd); color: var(--st-skipped-fg); }
  .state[data-status="refuted"],
  .state[data-status="unreachable"],
  .state[data-status="cleanup"],
  .state[data-status="declined"] { background: var(--st-cancelled-bg); border-color: var(--st-cancelled-bd); color: var(--st-cancelled-fg); }
  .state[data-status="sure"] { background: var(--primary-soft-bg); border-color: var(--primary-soft-bd); color: var(--primary-soft-fg); }
  .state[data-status="high"],
  .state[data-status="external"] { background: var(--st-failed-bg); border-color: var(--st-failed-bd); color: var(--st-failed-fg); }
  .state[data-status="medium"] { background: var(--st-cancelling-bg); border-color: var(--st-cancelling-bd); color: var(--st-cancelling-fg); }
  .state[data-status="low"],
  .state[data-status="internal"] { background: var(--st-pending-bg); border-color: var(--st-pending-bd); color: var(--st-pending-fg); }
  .outcome-cell { display: inline-flex; align-items: center; gap: .45rem; flex-wrap: wrap; }
  .skip-reason { font-size: .8rem; color: var(--text-muted); word-break: break-word; }

  .pulse {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: currentColor;
    animation: leveret-pulse 1.6s ease-in-out infinite;
    flex-shrink: 0;
  }
  .pulse[data-state="running"] { background: var(--st-running-fg); }
  @keyframes leveret-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: .35; transform: scale(.78); }
  }
  @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }

  .inst-badge {
    font-family: var(--mono);
    font-size: .75rem;
    font-weight: 600;
    padding: .14rem .46rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--inst-other-bd);
    background: var(--inst-other-bg);
    color: var(--inst-other-fg);
    white-space: nowrap;
  }
  .inst-badge[data-instance="8090"] { background: var(--inst-blue-bg); border-color: var(--inst-blue-bd); color: var(--inst-blue-fg); }
  .inst-badge[data-instance="8091"] { background: var(--inst-green-bg); border-color: var(--inst-green-bd); color: var(--inst-green-fg); }

  .sha {
    font-family: var(--mono);
    font-size: .79rem;
    padding: .1rem .38rem;
    border-radius: .3rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
    white-space: nowrap;
  }
  a.sha:hover { color: var(--link); border-color: var(--link); text-decoration: none; }

  .trigger-tag { font-size: .8rem; color: var(--text-muted); white-space: nowrap; }
  textarea, pre, code { font-family: var(--mono); }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .quiet { color: var(--text-muted); }

  /* Running review cards */
  .active-list { display: flex; flex-direction: column; gap: .75rem; }
  .run-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-left: 3px solid var(--st-running-fg);
    border-radius: var(--radius);
    padding: .9rem 1rem;
    display: flex;
    flex-direction: column;
    gap: .65rem;
  }
  .run-card[data-status="cancelling"] { border-left-color: var(--st-cancelling-fg); }
  .run-card-top { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
  .run-card-id { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; min-width: 0; }
  .pr-link { font-weight: 650; word-break: break-word; }
  .run-card-meta { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; font-size: .83rem; color: var(--text-muted); }
  .run-card-meta strong { color: var(--text); font-weight: 600; }
  .chip-groups { display: flex; flex-direction: column; gap: .4rem; }
  .chip-row { display: flex; align-items: center; gap: .38rem; flex-wrap: wrap; }
  .chip-label { font-size: .72rem; font-weight: 650; text-transform: uppercase; letter-spacing: .04em; color: var(--text-subtle); min-width: 4.9rem; }
  .chip { font-family: var(--mono); font-size: .75rem; padding: .12rem .48rem; border-radius: .32rem; border: 1px solid transparent; word-break: break-all; }
  .chip-phase { background: var(--chip-phase-bg); border-color: var(--chip-phase-bd); color: var(--chip-phase-fg); }
  .chip-container { background: var(--chip-container-bg); border-color: var(--chip-container-bd); color: var(--chip-container-fg); }

  /* Recent table (Andaru data-table style) */
  .table-wrap { margin: 0 -1.25rem; overflow-x: auto; }
  table.data-table { width: 100%; border-collapse: collapse; }
  table.data-table th, table.data-table td { padding: .62rem .75rem; border-top: 1px solid var(--border); text-align: left; vertical-align: middle; }
  table.data-table th:first-child, table.data-table td:first-child { padding-left: 1.25rem; }
  table.data-table th:last-child, table.data-table td:last-child { padding-right: 1.25rem; }
  table.data-table th {
    font-size: .74rem;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-muted);
    background: var(--surface-2);
    white-space: nowrap;
  }
  table.data-table tbody tr:hover { background: var(--surface-hover); }
  .actions { display: flex; align-items: center; gap: .4rem; flex-wrap: nowrap; }
  table.data-table th.actions-col,
  table.data-table td.actions-col,
  .actions-col { text-align: right; }
  .actions-col .actions { justify-content: flex-end; }
  time { cursor: help; border-bottom: 1px dotted var(--border-strong); white-space: nowrap; }

  /* Empty, loading & alert states */
  .empty-state {
    padding: 1.4rem 1rem;
    text-align: center;
    color: var(--text-muted);
    background: var(--surface-2);
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius);
    font-size: .9rem;
  }
  .alert {
    padding: .7rem .9rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--st-failed-bd);
    background: var(--st-failed-bg);
    color: var(--st-failed-fg);
    font-size: .86rem;
    margin-bottom: .9rem;
  }
  .alert:empty { display: none; }

  /* Learnings editor */
  .learnings-form { display: flex; align-items: center; gap: .55rem; flex-wrap: wrap; margin-bottom: .8rem; }
  .learnings-form label, #learning-source { font-size: .84rem; color: var(--text-muted); font-weight: 600; }
  .learnings-form input { flex: 1 1 240px; max-width: 380px; }
  #learning-source { display: block; margin-bottom: .4rem; }
  textarea { display: block; width: 100%; min-height: 10rem; resize: vertical; font-size: .84rem; line-height: 1.45; padding: .75rem; }
  .editor-foot { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; margin-top: .7rem; }
  .note { min-height: 1.35em; font-size: .85rem; color: var(--text-muted); }
  .note.error { color: var(--st-failed-fg); }
  .note.ok { color: var(--st-done-fg); }

  /* ==================== Review Details View ==================== */
  .details-bar {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: .95rem 1.2rem;
    margin-bottom: 1rem;
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: .65rem;
  }
  .details-bar-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .75rem;
    flex-wrap: wrap;
  }
  .details-title-group {
    display: flex;
    align-items: center;
    gap: .6rem;
    flex-wrap: wrap;
    min-width: 0;
  }
  .details-meta-row {
    display: flex;
    flex-direction: column;
    gap: .5rem;
    font-size: .83rem;
    color: var(--text-muted);
  }
  .details-meta-primary {
    display: flex;
    align-items: center;
    gap: 1.1rem;
    flex-wrap: wrap;
  }
  .details-usage-strip {
    display: flex;
    flex-direction: column;
    gap: .35rem;
    padding-top: .5rem;
    border-top: 1px solid var(--border);
    font-size: .8rem;
  }
  .details-usage-row {
    display: flex;
    align-items: center;
    gap: .35rem 1rem;
    flex-wrap: wrap;
  }
  .details-meta-row strong { color: var(--text); font-weight: 600; }
  .poll-badge {
    font-size: .76rem;
    color: var(--text-muted);
    background: var(--surface-2);
    border: 1px solid var(--border);
    padding: .14rem .52rem;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
  }

  /* Split layout: Pipeline graph + Inspector panel */
  .details-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }
  .details-workspace.has-panel {
    grid-template-columns: minmax(0, 1fr) minmax(420px, 540px);
  }

  .pipeline-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    min-width: 0;
    overflow: hidden;
  }
  .pipeline-head {
    padding: .8rem 1.1rem;
    border-bottom: 1px solid var(--border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .65rem;
    flex-wrap: wrap;
    background: var(--surface-2);
  }
  .pipeline-legend {
    display: flex;
    align-items: center;
    gap: .65rem;
    flex-wrap: wrap;
    font-size: .76rem;
    color: var(--text-muted);
  }
  .legend-item { display: inline-flex; align-items: center; gap: .3rem; }
  .state-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    display: inline-block;
    flex-shrink: 0;
  }
  .state-dot[data-state="pending"] { background: var(--st-pending-fg); opacity: .65; }
  .state-dot[data-state="running"] { background: var(--st-running-fg); }
  .state-dot[data-state="done"] { background: var(--st-done-fg); }
  .state-dot[data-state="failed"] { background: var(--st-failed-fg); }
  .state-dot[data-state="skipped"] { background: var(--st-skipped-fg); }

  /* Horizontal GitHub Actions-style pipeline graph */
  .pipeline-scroll-wrap {
    position: relative;
  }
  .pipeline-scroll-wrap::before,
  .pipeline-scroll-wrap::after {
    content: "";
    position: absolute;
    top: 0;
    bottom: 10px;
    width: 40px;
    pointer-events: none;
    z-index: 2;
    opacity: 0;
    transition: opacity .15s ease;
  }
  .pipeline-scroll-wrap::before {
    left: 0;
    background: linear-gradient(to right, var(--bg) 18%, transparent);
  }
  .pipeline-scroll-wrap::after {
    right: 0;
    background: linear-gradient(to left, var(--bg) 18%, transparent);
  }
  .pipeline-scroll-wrap[data-can-scroll-left="true"]::before { opacity: 1; }
  .pipeline-scroll-wrap[data-can-scroll-right="true"]::after { opacity: 1; }

  .pipeline-scroll {
    position: relative;
    overflow-x: auto;
    padding: 1.1rem;
    background: var(--bg);
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) var(--surface-2);
  }
  .pipeline-scroll::-webkit-scrollbar { height: 10px; }
  .pipeline-scroll::-webkit-scrollbar-track { background: var(--surface-2); border-top: 1px solid var(--border); }
  .pipeline-scroll::-webkit-scrollbar-thumb {
    background: var(--border-strong);
    border-radius: 999px;
    border: 2px solid var(--surface-2);
  }
  .pipeline-scroll::-webkit-scrollbar-thumb:hover { background: var(--text-subtle); }
  .pipeline-graph {
    display: flex;
    align-items: flex-start;
    gap: 0;
    min-width: max-content;
  }
  .stage-connector {
    width: 22px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    padding-top: 2.05rem;
  }
  .stage-connector-line {
    width: 100%;
    height: 2px;
    background: var(--border-strong);
    position: relative;
  }
  .stage-connector[data-active="true"] .stage-connector-line {
    background: var(--primary);
    opacity: .65;
  }
  .stage-connector-line::after {
    content: "";
    position: absolute;
    right: -1px;
    top: -3px;
    border-top: 4px solid transparent;
    border-bottom: 4px solid transparent;
    border-left: 6px solid var(--border-strong);
  }
  .stage-connector[data-active="true"] .stage-connector-line::after {
    border-left-color: var(--primary);
  }

  .stage-col {
    width: 222px;
    flex-shrink: 0;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .stage-col[data-state="running"] { border-color: var(--st-running-bd); }
  .stage-col[data-state="failed"] { border-color: var(--st-failed-bd); }
  .stage-col.is-single {
    width: 176px;
    border-left: 3px solid var(--st-pending-fg);
  }
  .stage-col.is-single[data-state="running"] { border-left-color: var(--st-running-fg); }
  .stage-col.is-single[data-state="done"] { border-left-color: var(--st-done-fg); }
  .stage-col.is-single[data-state="failed"] { border-left-color: var(--st-failed-fg); background: var(--st-failed-bg); }
  .stage-col.is-single[data-state="skipped"] { border-left-color: var(--st-skipped-fg); opacity: .88; }
  .stage-col.is-single.is-selected {
    border-color: var(--primary);
    border-left-color: var(--primary);
    box-shadow: 0 0 0 2px var(--primary-soft-bd);
    opacity: 1;
  }
  .stage-single-btn {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: .62rem .72rem;
    display: flex;
    flex-direction: column;
    gap: .32rem;
  }
  .stage-single-btn:hover { background: var(--surface-hover); }
  .stage-col.is-single.is-selected .stage-single-btn { background: var(--primary-soft-bg); }

  .stage-col-head {
    width: 100%;
    text-align: left;
    background: var(--surface-2);
    border: 0;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
    padding: .62rem .72rem;
    display: flex;
    flex-direction: column;
    gap: .28rem;
  }
  .stage-col-head:hover { background: var(--surface-hover); }
  .stage-col-head.is-selected {
    background: var(--primary-soft-bg);
    box-shadow: inset 3px 0 0 var(--primary);
  }
  .stage-col-title {
    display: flex;
    align-items: center;
    gap: .42rem;
    font-size: .82rem;
    font-weight: 650;
    color: var(--text);
  }
  .stage-col-stats {
    display: flex;
    align-items: center;
    gap: .45rem;
    flex-wrap: wrap;
    font-size: .72rem;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .stage-col-nodes {
    padding: .55rem;
    display: flex;
    flex-direction: column;
    gap: .45rem;
  }

  /* Graph node card (step or standalone stage node) */
  .node-group {
    border: 1px solid var(--border);
    border-left: 3px solid var(--st-pending-fg);
    border-radius: var(--radius-sm);
    background: var(--surface);
    overflow: hidden;
    transition: border-color .12s ease, box-shadow .12s ease;
  }
  .node-group[data-state="running"] { border-left-color: var(--st-running-fg); }
  .node-group[data-state="done"] { border-left-color: var(--st-done-fg); }
  .node-group[data-state="failed"] { border-left-color: var(--st-failed-fg); background: var(--st-failed-bg); }
  .node-group[data-state="skipped"] { border-left-color: var(--st-skipped-fg); opacity: .86; }
  .node-group.is-selected {
    border-color: var(--primary);
    border-left-color: var(--primary);
    box-shadow: 0 0 0 2px var(--primary-soft-bd);
    opacity: 1;
  }

  .graph-node {
    width: 100%;
    text-align: left;
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: .5rem .6rem;
    display: flex;
    flex-direction: column;
    gap: .26rem;
  }
  .graph-node:hover { background: var(--surface-hover); }
  .graph-node-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .35rem;
  }
  .graph-node-label {
    font-size: .8rem;
    font-weight: 600;
    color: var(--text);
    display: flex;
    align-items: center;
    gap: .38rem;
    min-width: 0;
    word-break: break-word;
  }
  .graph-node-dur {
    font-size: .72rem;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .graph-node-meta {
    display: flex;
    align-items: center;
    gap: .4rem;
    flex-wrap: wrap;
    font-size: .71rem;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }
  .node-pill {
    padding: .05rem .36rem;
    border-radius: .25rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    font-size: .69rem;
    color: var(--text-muted);
  }
  .node-pill-cost {
    color: var(--text);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .graph-node-note {
    font-size: .72rem;
    line-height: 1.35;
    color: var(--text-muted);
    word-break: break-word;
  }
  .graph-node-route {
    font-family: var(--mono);
    font-size: .67rem;
    line-height: 1.3;
    color: var(--text-subtle);
    word-break: break-word;
  }
  .route-tag {
    font-family: var(--mono);
    font-size: .74rem;
    padding: .08rem .42rem;
    border-radius: .28rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text);
    word-break: break-word;
  }

  /* Attached scout sub-node */
  .graph-subnode {
    width: 100%;
    text-align: left;
    border: 0;
    border-top: 1px dashed var(--border);
    border-radius: 0;
    background: var(--surface-2);
    padding: .36rem .6rem;
    display: flex;
    flex-direction: column;
    gap: .16rem;
    font-size: .72rem;
    color: var(--text-muted);
  }
  .graph-subnode-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .4rem;
    width: 100%;
  }
  .graph-subnode-route {
    font-family: var(--mono);
    font-size: .64rem;
    color: var(--text-subtle);
    padding-left: .95rem;
    word-break: break-word;
  }
  .graph-subnode:hover { background: var(--surface-hover); color: var(--text); }
  .graph-subnode.is-selected {
    background: var(--primary-soft-bg);
    color: var(--primary-soft-fg);
    font-weight: 600;
  }
  .graph-subnode-left {
    display: flex;
    align-items: center;
    gap: .35rem;
    min-width: 0;
  }

  /* Review containers summary bar below graph */
  .containers-strip {
    padding: .85rem 1.1rem;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
  .containers-strip-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    margin-bottom: .55rem;
  }
  .containers-strip-title {
    font-size: .78rem;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-muted);
  }
  .container-groups {
    display: flex;
    flex-direction: column;
    gap: .55rem;
  }
  .container-group {
    display: flex;
    align-items: flex-start;
    gap: .55rem;
    flex-wrap: wrap;
  }
  .container-group-label {
    font-size: .7rem;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-subtle);
    min-width: 7.4rem;
    padding-top: .34rem;
    flex-shrink: 0;
  }
  .container-pill-list {
    display: flex;
    flex-wrap: wrap;
    gap: .4rem;
    flex: 1 1 240px;
    min-width: 0;
  }
  .container-pill {
    display: inline-flex;
    align-items: center;
    gap: .4rem;
    font-family: var(--mono);
    font-size: .74rem;
    padding: .26rem .52rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text);
    flex-wrap: wrap;
    text-align: left;
  }
  .container-pill:hover { background: var(--surface-hover); border-color: var(--border-strong); }
  .container-pill.is-linked {
    background: var(--primary-soft-bg);
    border-color: var(--primary-soft-bd);
    color: var(--primary-soft-fg);
  }
  .container-pill.is-selected {
    background: var(--primary-soft-bg);
    border-color: var(--primary);
    box-shadow: 0 0 0 1px var(--primary);
    color: var(--primary-soft-fg);
  }
  .container-role-tag {
    font-family: var(--sans);
    font-size: .69rem;
    color: var(--text-muted);
  }
  .container-pill.is-linked .container-role-tag,
  .container-pill.is-selected .container-role-tag {
    color: inherit;
    opacity: .88;
  }

  /* Inspector Side Panel */
  #node-panel {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow-md);
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
  }
  .inspector-head {
    padding: .85rem 1rem;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: .65rem;
  }
  .inspector-title-wrap {
    display: flex;
    flex-direction: column;
    gap: .32rem;
    min-width: 0;
  }
  .inspector-title-row {
    display: flex;
    align-items: center;
    gap: .5rem;
    flex-wrap: wrap;
  }
  .inspector-subtitle {
    font-size: .78rem;
    color: var(--text-muted);
  }
  .inspector-close {
    padding: .2rem .5rem;
    font-size: .95rem;
    line-height: 1.1;
    border-color: var(--border);
    background: var(--surface);
    flex-shrink: 0;
  }
  .inspector-body {
    padding: .95rem 1rem 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
  }

  /* Facts table (Andaru .facts style) */
  table.facts { width: 100%; border-collapse: collapse; font-size: .83rem; }
  table.facts th, table.facts td { padding: .3rem 0; border-bottom: 1px solid var(--border); vertical-align: top; }
  table.facts tr:last-child th, table.facts tr:last-child td { border-bottom: 0; }
  table.facts th {
    width: 6.5rem;
    color: var(--text-muted);
    font-weight: 500;
    text-align: left;
    padding-right: .75rem;
    white-space: nowrap;
  }
  table.facts td {
    color: var(--text);
    word-break: break-word;
    font-variant-numeric: tabular-nums;
  }

  .inspector-note {
    padding: .6rem .75rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--border);
    font-size: .83rem;
    color: var(--text);
    word-break: break-word;
  }

  /* Container cards & transcripts inside inspector */
  .container-section {
    display: flex;
    flex-direction: column;
    gap: .75rem;
  }
  .container-card {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    overflow: hidden;
  }
  .container-card.is-focused {
    border-color: var(--primary);
    box-shadow: 0 0 0 1px var(--primary-soft-bd);
  }
  .container-card-head {
    padding: .6rem .75rem;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: .35rem;
  }
  .container-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
  }
  .container-name {
    font-family: var(--mono);
    font-size: .78rem;
    font-weight: 600;
    word-break: break-all;
  }
  .container-card-meta {
    display: flex;
    align-items: center;
    gap: .55rem;
    flex-wrap: wrap;
    font-size: .75rem;
    color: var(--text-muted);
  }
  .subagent-pill {
    display: inline-flex;
    align-items: center;
    gap: .3rem;
    padding: .1rem .45rem;
    border-radius: 999px;
    background: var(--tr-subagent-bg);
    border: 1px solid var(--tr-subagent-bd);
    color: var(--tr-subagent-fg);
    font-size: .72rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .removed-banner {
    padding: .42rem .75rem;
    font-size: .78rem;
    color: var(--text-muted);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }

  .transcript {
    max-height: 420px;
    overflow-y: auto;
    padding: .55rem;
    background: var(--tr-bg);
    display: flex;
    flex-direction: column;
    gap: .38rem;
  }
  .tr-entry {
    border-radius: var(--radius-sm);
    padding: .4rem .55rem;
    font-size: .78rem;
    line-height: 1.45;
    border: 1px solid transparent;
    word-break: break-word;
    white-space: pre-wrap;
  }
  .tr-entry.is-subagent {
    margin-left: 1rem;
    border-left: 2px solid var(--tr-subagent-bd);
  }
  .tr-entry-head {
    display: flex;
    align-items: center;
    gap: .35rem;
    flex-wrap: wrap;
    margin-bottom: .16rem;
    font-family: var(--sans);
  }
  .tr-expand-btn {
    margin-left: auto;
    padding: .08rem .42rem;
    font-size: .68rem;
    font-family: var(--sans);
    font-weight: 600;
    border-radius: .25rem;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--text);
    line-height: 1.3;
  }
  .tr-expand-btn:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--primary);
    color: var(--primary-soft-fg);
  }
  .tr-expand-err {
    margin-top: .32rem;
    padding: .34rem .48rem;
    border-radius: .25rem;
    background: var(--tr-error-bg);
    border: 1px solid var(--tr-error-bd);
    color: var(--tr-error-fg);
    font-family: var(--sans);
    font-size: .74rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
  }
  .tr-kind {
    font-size: .66rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .04em;
    opacity: .85;
  }
  .tr-sub-tag {
    font-size: .64rem;
    padding: .02rem .3rem;
    border-radius: .2rem;
    background: var(--tr-subagent-bg);
    color: var(--tr-subagent-fg);
    font-weight: 600;
  }
  .tr-err-tag {
    font-size: .64rem;
    padding: .02rem .3rem;
    border-radius: .2rem;
    background: var(--tr-error-bg);
    color: var(--tr-error-fg);
    font-weight: 700;
  }
  .tr-step-tag {
    font-size: .64rem;
    font-family: var(--mono);
    padding: .02rem .34rem;
    border-radius: .2rem;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
    font-weight: 500;
  }
  .restored-tag {
    font-size: .7rem;
    font-weight: 550;
    padding: .08rem .42rem;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-subtle);
    white-space: nowrap;
  }
  .tr-text { margin: 0; }
  .tr-text.is-json {
    font-family: var(--mono);
    font-size: .72rem;
    line-height: 1.4;
    overflow-x: auto;
  }
  .tr-text.is-expanded {
    max-height: 26rem;
    overflow: auto;
    padding-top: .15rem;
  }

  /* Session Inputs & Structured Output sections */
  .session-box {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    overflow: hidden;
  }
  .session-toggle {
    width: 100%;
    border: 0;
    border-radius: 0;
    background: var(--surface-2);
    padding: .55rem .75rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    text-align: left;
  }
  .session-toggle:hover { background: var(--surface-hover); }
  .session-toggle-left {
    display: flex;
    align-items: center;
    gap: .45rem;
    font-size: .82rem;
    font-weight: 650;
    color: var(--text);
  }
  .session-caret {
    display: inline-block;
    width: .85rem;
    font-size: .72rem;
    color: var(--text-muted);
    text-align: center;
  }
  .session-toggle-meta {
    font-size: .73rem;
    color: var(--text-muted);
    font-weight: 500;
  }
  .session-body {
    border-top: 1px solid var(--border);
    background: var(--surface);
    padding: .75rem;
    display: flex;
    flex-direction: column;
    gap: .75rem;
  }
  .attempt-block {
    display: flex;
    flex-direction: column;
    gap: .6rem;
  }
  .attempt-block + .attempt-block {
    padding-top: .75rem;
    border-top: 1px dashed var(--border-strong);
  }
  .attempt-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .45rem;
    flex-wrap: wrap;
    font-size: .76rem;
    color: var(--text-muted);
  }
  .attempt-title {
    font-weight: 650;
    color: var(--text);
  }
  .sub-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .45rem;
    flex-wrap: wrap;
    margin-bottom: .3rem;
  }
  .sub-section-label {
    font-size: .72rem;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-subtle);
  }
  .code-block {
    margin: 0;
    padding: .55rem .65rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--tr-bg);
    color: var(--text);
    font-family: var(--mono);
    font-size: .73rem;
    line-height: 1.45;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 20rem;
    overflow: auto;
  }
  .file-list {
    display: flex;
    flex-direction: column;
    gap: .45rem;
  }
  .file-card {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    overflow: hidden;
  }
  .file-card-head {
    padding: .34rem .55rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .45rem;
    flex-wrap: wrap;
    font-family: var(--mono);
    font-size: .73rem;
    color: var(--text);
  }
  .file-card .code-block {
    border: 0;
    border-top: 1px solid var(--border);
    border-radius: 0;
    max-height: 14rem;
  }
  .file-empty-tag {
    font-family: var(--sans);
    font-size: .67rem;
    font-weight: 600;
    padding: .05rem .36rem;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text-subtle);
  }

  /* Leveret-native structured output & stage detail tables */
  .summary-bar {
    display: flex;
    align-items: center;
    gap: .38rem;
    flex-wrap: wrap;
  }
  .summary-chip {
    display: inline-flex;
    align-items: center;
    gap: .28rem;
    font-size: .73rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: .12rem .48rem;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    color: var(--text-muted);
  }
  .view-toggle-btn {
    padding: .16rem .48rem;
    font-size: .72rem;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    border: 1px solid var(--border-strong);
    color: var(--text);
  }
  .view-toggle-btn[aria-pressed="true"] {
    background: var(--primary-soft-bg);
    border-color: var(--primary);
    color: var(--primary-soft-fg);
  }

  .structured-table-wrap {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow-x: auto;
    background: var(--surface);
  }
  table.structured-table {
    width: 100%;
    border-collapse: collapse;
    font-size: .77rem;
  }
  table.structured-table th,
  table.structured-table td {
    padding: .42rem .52rem;
    border-top: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
    word-break: break-word;
  }
  table.structured-table thead th {
    border-top: 0;
    background: var(--surface-2);
    font-size: .68rem;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: .04em;
    color: var(--text-muted);
    white-space: nowrap;
  }
  .cell-mono { font-family: var(--mono); font-size: .74rem; }
  .cell-sub { display: block; font-size: .71rem; color: var(--text-muted); margin-top: .16rem; }
  .cell-title { display: block; font-weight: 600; color: var(--text); margin-bottom: .14rem; }
  .cell-origin {
    display: block;
    margin-top: .25rem;
    padding: .2rem .38rem;
    border-radius: .22rem;
    background: var(--tr-bg);
    border: 1px solid var(--border);
    font-family: var(--mono);
    font-size: .7rem;
    white-space: pre-wrap;
  }

  .cand-list { display: flex; flex-direction: column; gap: .55rem; }
  .cand-card {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    padding: .58rem .68rem;
    display: flex;
    flex-direction: column;
    gap: .38rem;
  }
  .cand-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .4rem;
    flex-wrap: wrap;
  }
  .cand-id-row { display: flex; align-items: center; gap: .38rem; flex-wrap: wrap; min-width: 0; }
  .cand-id {
    font-family: var(--mono);
    font-size: .74rem;
    font-weight: 700;
    color: var(--text);
  }
  .cand-loc {
    font-family: var(--mono);
    font-size: .72rem;
    color: var(--text-muted);
    word-break: break-all;
  }
  .cand-pills { display: flex; align-items: center; gap: .3rem; flex-wrap: wrap; }
  .cand-field { font-size: .78rem; line-height: 1.42; color: var(--text); word-break: break-word; }
  .cand-field-label {
    font-size: .69rem;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: .03em;
    color: var(--text-subtle);
    margin-right: .35rem;
  }

  .group-list { display: flex; flex-direction: column; gap: .4rem; }
  .group-row {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    padding: .42rem .58rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
  }
  .group-name { font-family: var(--mono); font-size: .76rem; font-weight: 650; color: var(--text); }
  .finding-pills { display: flex; align-items: center; gap: .28rem; flex-wrap: wrap; }
  .finding-pill {
    font-family: var(--mono);
    font-size: .71rem;
    padding: .06rem .38rem;
    border-radius: .24rem;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text);
  }

  .fix-list { display: flex; flex-direction: column; gap: .5rem; }
  .fix-card {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    overflow: hidden;
  }
  .fix-card-head {
    padding: .42rem .58rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .4rem;
    flex-wrap: wrap;
  }
  .fix-card-body {
    padding: .42rem .58rem;
    border-top: 1px solid var(--border);
    background: var(--surface);
    font-size: .78rem;
    color: var(--text-muted);
  }
  .fix-card .code-block { border: 0; border-top: 1px solid var(--border); border-radius: 0; }

  /* Stage summary & detail blocks */
  .detail-block { display: flex; flex-direction: column; gap: .42rem; }
  .detail-head { display: flex; align-items: center; justify-content: space-between; gap: .45rem; }
  .detail-title { font-size: .84rem; font-weight: 650; color: var(--text); }
  .stage-step-list { display: flex; flex-direction: column; gap: .38rem; }
  .stage-step-btn {
    width: 100%;
    text-align: left;
    padding: .46rem .6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    display: flex;
    flex-direction: column;
    gap: .22rem;
  }
  .stage-step-btn:hover { background: var(--surface-hover); border-color: var(--border-strong); }
  .stage-step-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .45rem;
    flex-wrap: wrap;
  }
  .stage-step-meta {
    display: flex;
    align-items: center;
    gap: .45rem;
    flex-wrap: wrap;
    font-size: .72rem;
    color: var(--text-muted);
  }
  .link-btn {
    background: transparent;
    border: 0;
    padding: 0;
    color: var(--link);
    font-weight: 600;
    font-size: inherit;
    text-align: left;
    cursor: pointer;
  }
  .link-btn:hover { color: var(--link-hover); text-decoration: underline; background: transparent; }
  .stage-container-row {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    padding: .46rem .6rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
  }

  /* Usage & cost cards inside inspector */
  .usage-section { gap: .55rem; }
  .usage-card {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    padding: .55rem .7rem;
    display: flex;
    flex-direction: column;
    gap: .45rem;
  }
  .usage-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .45rem;
    flex-wrap: wrap;
  }
  .usage-card-title {
    font-size: .78rem;
    font-weight: 650;
    color: var(--text);
  }
  .usage-card table.facts {
    font-size: .79rem;
  }
  .usage-card table.facts th {
    width: 7.8rem;
    padding-top: .22rem;
    padding-bottom: .22rem;
  }
  .usage-card table.facts td {
    padding-top: .22rem;
    padding-bottom: .22rem;
  }
  .usage-model {
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    padding: .48rem .6rem;
    display: flex;
    flex-direction: column;
    gap: .3rem;
  }
  .usage-model-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .45rem;
    flex-wrap: wrap;
  }
  .usage-model-name {
    font-weight: 650;
    color: var(--text);
    word-break: break-all;
  }

  .tr-entry[data-kind="status"] {
    background: transparent;
    color: var(--text-muted);
    font-size: .74rem;
    padding: .22rem .45rem;
    border-left: 2px solid var(--border-strong);
  }
  .tr-entry[data-kind="thinking"] {
    background: var(--tr-thinking-bg);
    color: var(--tr-thinking-fg);
    border-color: var(--border);
    font-style: italic;
  }
  .tr-entry[data-kind="assistant"] {
    background: var(--tr-assistant-bg);
    color: var(--text);
    border-color: var(--border);
  }
  .tr-entry[data-kind="tool"] {
    background: var(--tr-tool-bg);
    color: var(--tr-tool-fg);
    font-family: var(--mono);
    font-size: .74rem;
  }
  .tr-entry[data-kind="result"] {
    background: var(--tr-result-bg);
    color: var(--tr-result-fg);
    font-family: var(--mono);
    font-size: .73rem;
  }
  .tr-entry[data-kind="subagent"] {
    background: var(--tr-subagent-bg);
    border-color: var(--tr-subagent-bd);
    color: var(--tr-subagent-fg);
    font-weight: 500;
  }
  .tr-entry[data-kind="text"] {
    background: var(--tr-result-bg);
    color: var(--text);
    font-family: var(--mono);
    font-size: .73rem;
  }
  .tr-entry.is-error {
    background: var(--tr-error-bg);
    border-color: var(--tr-error-bd);
    color: var(--tr-error-fg);
  }

  /* Responsive: tablet & phone */
  @media (max-width: 1160px) {
    .details-workspace.has-panel {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 760px) {
    main { padding: .9rem .75rem 2.25rem; }
    .panel { padding: .95rem .9rem; }
    .brand-sub { display: none; }
    .app-header-inner { gap: .45rem; padding: 0 .65rem; }
    .header-controls { gap: .35rem; }
    .sync-meta { padding: .2rem .48rem; font-size: .74rem; }
    .header-btn { padding: .24rem .46rem; font-size: .74rem; }
    button, input { min-height: 2.5rem; }
    .btn-sm, .header-btn, .inspector-close { min-height: 2.2rem; }
    .table-wrap { margin: 0; overflow-x: visible; }
    table.data-table, table.data-table tbody, table.data-table tr, table.data-table td { display: block; width: 100%; }
    table.data-table thead {
      clip-path: inset(50%);
      height: 1px;
      overflow: hidden;
      position: absolute;
      width: 1px;
    }
    table.data-table tbody tr {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: .7rem .8rem;
      margin-bottom: .65rem;
    }
    table.data-table tbody tr:hover { background: var(--surface-2); }
    table.data-table td, table.data-table td:first-child, table.data-table td:last-child {
      padding: .24rem 0;
      border-top: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .6rem;
    }
    table.data-table td[data-label]::before {
      content: attr(data-label);
      font-size: .73rem;
      font-weight: 650;
      text-transform: uppercase;
      letter-spacing: .03em;
      color: var(--text-subtle);
      flex-shrink: 0;
    }
    table.data-table td.cell-pr { display: block; padding-bottom: .4rem; margin-bottom: .25rem; border-bottom: 1px solid var(--border); }
    table.data-table td.cell-pr::before, table.data-table td.actions-col::before { display: none; }
    table.data-table td.actions-col { padding-top: .5rem; margin-top: .3rem; border-top: 1px solid var(--border); justify-content: flex-start; }
    .actions-col .actions { justify-content: flex-start; flex-wrap: wrap; }
    .learnings-form input { max-width: none; width: 100%; }
    .learnings-form button { width: 100%; }
    .pipeline-scroll { padding: .75rem; }
    .stage-col { width: 196px; }
    .stage-col.is-single { width: 168px; }
    .outcome-cell { justify-content: flex-end; text-align: right; }
    .transcript { max-height: 360px; }
    .details-usage-row { gap: .28rem .75rem; }
    .usage-card table.facts th { width: 6.8rem; }
  }

  /* Below 600px, the mark alone carries the brand in the header (matching Andaru), leaving room for controls. */
  @media (max-width: 600px) {
    .brand-name {
      clip-path: inset(50%);
      height: 1px;
      overflow: hidden;
      position: absolute;
      width: 1px;
    }
    .header-controls { gap: .25rem; }
    .header-btn { padding: .22rem .4rem; font-size: .72rem; }
    .sync-meta { padding: .18rem .4rem; font-size: .72rem; }
  }
`;
}
