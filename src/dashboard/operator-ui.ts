import { operatorScript } from "./operator-script.js";
import { operatorStyles } from "./operator-styles.js";

/** Leveret's mark (from assets/logo.svg: rabbit silhouette with diff-minus and diff-plus eyes), defined once and drawn by reference. */
const LEVERET_MARK_PATHS = `<g transform="translate(-9 13) translate(512 512) scale(1.3) translate(-512 -512)">
    <g transform="translate(0 49.5)">
      <g transform="translate(0,1024) scale(0.1,-0.1)" fill="#fafafa">
        <path d="M3192 8268 c-115 -231 -199 -482 -236 -698 -49 -293 -39 -614 29 -905 40 -172 114 -372 206 -557 l59 -118 121 0 c66 0 119 3 117 8 -1 4 -27 67 -56 140 -89 225 -154 467 -187 694 -23 152 -30 411 -16 566 13 143 40 309 72 437 28 112 92 306 144 436 25 61 45 113 45 115 0 2 -53 4 -118 4 l-119 0 -61 -122z"/>
        <path d="M6750 8384 c0 -3 16 -43 35 -90 169 -408 246 -806 231 -1194 -3 -91 -13 -211 -21 -268 -32 -226 -98 -468 -187 -694 -29 -73 -54 -136 -56 -140 -2 -5 51 -8 118 -8 l121 0 69 143 c110 228 171 406 214 627 66 344 49 723 -48 1055 -46 157 -103 301 -178 453 l-62 122 -118 0 c-65 0 -118 -3 -118 -6z"/>
        <path d="M3940 8305 c0 -5 821 -2207 825 -2213 1 -1 54 -1 118 0 l115 3 -413 1105 -413 1105 -116 3 c-64 1 -116 0 -116 -3z"/>
        <path d="M6061 8288 c-5 -13 -189 -504 -409 -1093 -220 -588 -403 -1078 -407 -1088 -7 -16 1 -17 111 -15 l118 3 413 1105 c227 608 413 1106 413 1108 0 1 -52 2 -115 2 -111 0 -116 -1 -124 -22z"/>
        <path d="M2550 5140 c-209 -417 -299 -834 -270 -1249 6 -83 19 -200 30 -260 39 -217 120 -453 234 -678 l56 -113 120 0 120 0 -22 53 c-160 391 -232 705 -245 1062 -13 388 56 752 219 1159 22 56 42 107 45 114 4 9 -23 12 -116 12 l-121 0 -50 -100z"/>
        <path d="M7403 5228 c3 -7 23 -58 45 -114 162 -405 233 -781 219 -1164 -8 -193 -34 -380 -77 -552 -35 -141 -117 -387 -161 -484 -16 -36 -29 -68 -29 -70 0 -2 54 -4 120 -4 l120 0 59 118 c120 240 199 477 240 723 6 36 15 132 21 213 17 255 -12 522 -84 773 -43 149 -90 270 -171 441 l-64 132 -121 0 c-94 0 -121 -3 -117 -12z"/>
      </g>
      <g transform="translate(0,1024) scale(0.1,-0.1)" fill="#ff6b68">
        <path d="M3280 3965 l0 -175 555 0 555 0 0 175 0 175 -555 0 -555 0 0 -175z"/>
      </g>
      <g transform="translate(0,1024) scale(0.1,-0.1)" fill="#a7ec21">
        <path d="M6298 4408 l-3 -213 -227 -3 -228 -2 0 -155 0 -155 230 0 230 0 0 -210 0 -210 125 0 125 0 0 210 0 210 225 0 225 0 0 155 0 155 -225 0 -225 0 0 215 0 215 -125 0 -125 0 -2 -212z"/>
        <path transform="rotate(90 6420 4040)" d="M6298 4408 l-3 -213 -227 -3 -228 -2 0 -155 0 -155 230 0 230 0 0 -210 0 -210 125 0 125 0 0 210 0 210 225 0 225 0 0 155 0 155 -225 0 -225 0 0 215 0 215 -125 0 -125 0 -2 -212z"/>
      </g>
    </g>
  </g>`;

const LEVERET_MARK_SYMBOL = `<svg xmlns="http://www.w3.org/2000/svg" hidden><symbol id="leveret-mark" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" rx="176" fill="#1d1728"/>
  ${LEVERET_MARK_PATHS}
</symbol></svg>`;

/** Standalone SVG favicon served at `/favicon.svg`: deep plum badge on light tabs, lifted plum with crisp violet rim on dark tabs. */
export const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <style>
    .bg { fill: #1d1728; stroke: none; }
    @media (prefers-color-scheme: dark) {
      .bg { fill: #28203c; stroke: #6c53c9; stroke-width: 36; }
    }
  </style>
  <rect class="bg" x="18" y="18" width="988" height="988" rx="196"/>
  ${LEVERET_MARK_PATHS}
</svg>`;

function leveretMark(className: string): string {
  return `<svg class="${className}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" aria-hidden="true"><use href="#leveret-mark"/></svg>`;
}

export function operatorPage(nonce: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Leveret — Operator Dashboard</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style nonce="${nonce}">${operatorStyles()}</style>
</head>
<body>
${LEVERET_MARK_SYMBOL}
<header class="app-header">
  <div class="app-header-inner">
    <div class="app-brand">
      ${leveretMark("brand-mark")}
      <h1 class="brand-name">Leveret</h1>
      <span class="brand-sub">Operator dashboard</span>
    </div>
    <div class="header-controls">
      <button id="back-to-list" class="header-btn" type="button" hidden>← Reviews</button>
      <span id="sync-meta" class="sync-meta" hidden><span id="live-dot" class="live-dot" aria-hidden="true"></span><span id="sync-text">Live</span></span>
      <button id="theme-toggle" class="header-btn" type="button">Theme: Auto</button>
      <button id="sign-out" class="header-btn header-btn-subtle" type="button" title="Sign out (ends all active sessions)" hidden>Sign out</button>
    </div>
  </div>
</header>

<main>
  <div id="login-wrap" class="login-wrap" hidden>
    <section id="sign-in" aria-labelledby="sign-in-heading" hidden>
      <div class="sign-in-head">
        ${leveretMark("sign-in-mark")}
        <div>
          <h2 id="sign-in-heading">Operator access</h2>
          <p class="sign-in-copy">Sign in with the dashboard token to open a browser session.</p>
        </div>
      </div>
      <p id="login-status" class="login-alert" role="alert"></p>
      <form id="login">
        <label for="token">Dashboard token</label>
        <input id="token" type="password" required autocomplete="current-password" placeholder="LEVERET_DASHBOARD_TOKEN">
        <button id="login-submit" type="submit">Sign in</button>
      </form>
      <p class="sign-in-foot">The token is exchanged once for an HttpOnly session cookie and is not kept in the page. Signing out ends all active sessions.</p>
    </section>
  </div>

  <div id="dashboard" hidden>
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
        <table class="data-table">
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

  <section id="details" aria-label="Review details" tabindex="-1" hidden>
    <div class="details-bar">
      <div class="details-bar-top">
        <div id="details-title-group" class="details-title-group"></div>
        <div class="actions">
          <span id="details-poll-status" class="poll-badge" role="status"></span>
          <div id="details-actions" class="actions"></div>
        </div>
      </div>
      <div id="details-header-meta" class="details-meta-row"></div>
    </div>

    <div id="details-error" class="alert" role="alert"></div>

    <div id="details-workspace" class="details-workspace">
      <div class="pipeline-panel">
        <div class="pipeline-head">
          <h2>Review pipeline</h2>
          <div class="pipeline-legend" aria-label="Step state legend">
            <span class="legend-item"><span class="state-dot" data-state="done" aria-hidden="true"></span>Done</span>
            <span class="legend-item"><span class="state-dot" data-state="running" aria-hidden="true"></span>Running</span>
            <span class="legend-item"><span class="state-dot" data-state="failed" aria-hidden="true"></span>Failed</span>
            <span class="legend-item"><span class="state-dot" data-state="skipped" aria-hidden="true"></span>Skipped</span>
            <span class="legend-item"><span class="state-dot" data-state="pending" aria-hidden="true"></span>Pending</span>
          </div>
        </div>
        <div id="pipeline-scroll-wrap" class="pipeline-scroll-wrap">
          <div id="pipeline-scroll" class="pipeline-scroll">
            <div id="pipeline-graph" class="pipeline-graph"></div>
          </div>
        </div>
        <div id="details-containers" class="containers-strip"></div>
      </div>

      <aside id="node-panel" aria-label="Task details" hidden></aside>
    </div>
  </section>
</main>
<script nonce="${nonce}">${operatorScript()}</script>
</body>
</html>`;
}
