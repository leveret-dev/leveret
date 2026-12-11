#!/usr/bin/env node
import { homedir } from "node:os";
import { join } from "node:path";
import { dashboardSessionDays } from "../app/config.js";
import { instanceSocketDir } from "../app/instance-api.js";
import { OperatorLearnings } from "../app/learnings.js";
import { formatLine } from "../app/log.js";
import { Instances } from "./instances.js";
import { listenForOperator } from "./operator.js";

// The operator dashboard, a service of its own: it restarts without touching a review. It shows and controls the
// reviews of every App server instance that shares its data directory, through their instance APIs.

/** The App's configuration file, read once: a change to the session's length takes a restart. */
async function sessionDays(dataDir: string): Promise<number | undefined> {
  try {
    return await dashboardSessionDays(process.env.LEVERET_CONFIG ?? join(dataDir, "config.yml"));
  } catch (err) {
    // the dashboard still serves, with the default session length
    process.stderr.write(`${formatLine("warn", "server configuration unreadable; dashboard sessions take the default length", { component: "dashboard" }, { err })}\n`);
    return undefined;
  }
}

async function main(): Promise<void> {
  // the App server's default data directory
  const dataDir = process.env.LEVERET_DATA ?? join(homedir(), ".leveret-app");
  const port = Number(process.env.LEVERET_DASHBOARD_PORT ?? 9090);
  const token = process.env.LEVERET_DASHBOARD_TOKEN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("LEVERET_DASHBOARD_PORT must be a valid port");
  if (!token || token.length < 32) throw new Error("LEVERET_DASHBOARD_TOKEN must be at least 32 characters");
  await listenForOperator(port, {
    activity: new Instances(instanceSocketDir(dataDir)),
    learnings: new OperatorLearnings(join(dataDir, "operator-learnings")),
    token,
    metricsToken: process.env.LEVERET_METRICS_TOKEN,
    sessionDays: await sessionDays(dataDir),
    signOutFile: join(dataDir, "dashboard-sign-out"),
  });
  process.stdout.write(`${formatLine("info", "dashboard listening", { component: "dashboard", address: "127.0.0.1", port })}\n`);
}

main().catch((err) => {
  process.stderr.write(`${formatLine("error", "dashboard failed", { component: "dashboard" }, { err })}\n`);
  process.exit(1);
});
