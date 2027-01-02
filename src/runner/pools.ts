import { randomBytes } from "node:crypto";
import { constants, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { claudeAccounts, CODEX_PROVIDER_KEY, HARNESS_LOGIN_VARS } from "./harness-env.js";
import { ROUTED_PHASES, type Account, type LoadedRouting, type PoolMember, type RoutedPhase, type RoutePool } from "./experiment.js";

/**
 * How long a member stays out after a rate limit or a failed start; then the pool tries it again (`failover` goes
 * back to it). shortcut: one fixed time, whatever reset the provider names; read the reset from the error if a
 * harness reports one reliably.
 */
export const LIMIT_COOLDOWN_MS = 15 * 60_000;

/** How many sessions may be in flight on one account across the host, unless `LEVERET_ACCOUNT_CONCURRENCY` says otherwise (#239). */
const DEFAULT_ACCOUNT_CONCURRENCY = 8;

export function accountConcurrency(value: string | undefined): number {
  if (value === undefined) return DEFAULT_ACCOUNT_CONCURRENCY;
  const limit = Number(value);
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error(`LEVERET_ACCOUNT_CONCURRENCY must be an integer of at least 1, not ${value}`);
  return limit;
}

/**
 * What an account limit takes out, across sessions, phases and reviews: a member's credential (its harness and account,
 * or the host's login for that harness). Every member on that credential goes out with it.
 */
export const memberKey = ({ harness, account }: PoolMember): string => JSON.stringify([harness, account ?? null]);
/** What a capacity error takes out, likewise: one model on that credential, at every effort (#240). */
export const modelKey = ({ harness, account, model }: PoolMember): string => JSON.stringify([harness, account ?? null, model]);
/**
 * A member itself (its harness, account, model and effort): what a failed start takes out, since a start may fail
 * for one model alone, and what `load-balance` counts sessions in flight on.
 */
export const memberId = ({ harness, account, model, effort }: PoolMember): string => JSON.stringify([harness, account ?? null, model, effort]);
/** A pool's identity, for its round-robin turn: its strategy and members, whatever their efforts. */
export const poolKey = ({ strategy, routes }: RoutePool): string => JSON.stringify([strategy, routes.map(({ harness, model, account }) => [harness, model, account ?? null])]);

/**
 * The host's pool state (`LEVERET_POOL_STATE`, under `$LEVERET_DATA`), shared by every runner on the host: when a limit
 * last took each credential (`memberKey`) or model (`modelKey`) out, each round-robin pool's next turn, and the runner
 * processes (`processEntry`) with a session in flight on each member (one entry a session), and each credential's
 * weekly quota (the reset-aware strategies). Keyed by member and pool, so it survives a reload for the members
 * that still exist.
 */
export interface PoolData {
  limited: Record<string, number>;
  turns: Record<string, number>;
  inFlight: Record<string, string[]>;
  /** Each credential's (`memberKey`) weekly quota as a session last reported it: the share used and when it resets (epoch ms). */
  quotas: Record<string, Quota>;
}

interface Quota { used: number; resetsAt: number }

/** Whether process `pid` still runs on this host (one owned by another user counts). */
export const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

/**
 * A running process as the state names it: its pid and, where the host tells (Linux), its start time, so that a process
 * that reuses the pid is another one. Undefined when no process has that pid.
 */
export function processEntry(pid: number): string | undefined {
  if (!alive(pid)) return undefined;
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    // the 22nd field; the second is the command in parentheses, which may hold spaces and parentheses itself
    return `${pid} ${stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]}`;
  } catch {
    return String(pid);
  }
}
const SELF = processEntry(process.pid)!;

/** A lock is held for the few milliseconds of one read and write: one held longer was left by a holder that died. */
const LOCK_STALE_MS = 2_000;
/** How long a caller waits for the lock before it goes on with its own process's state. */
const LOCK_WAIT_MS = 3_000;
const pause = new Int32Array(new SharedArrayBuffer(4));

/**
 * Runs `fn` holding `lock`, a file only one process can create. A lock whose holder is gone, or that is older than
 * `LOCK_STALE_MS` (a holder killed before it wrote its pid), is taken over.
 * shortcut: the wait blocks this process's event loop (at most `LOCK_WAIT_MS`, only while another process holds a
 * lock), and two waiters that both find a stale lock may both take it over; locks go stale so rarely that an
 * asynchronous lock or a real one (flock, a native dependency) is not worth it.
 */
function withLock<T>(lock: string, fn: () => T): T {
  const deadline = Date.now() + LOCK_WAIT_MS;
  const token = `${process.pid} ${randomBytes(8).toString("hex")}`;
  for (;;) {
    try {
      writeFileSync(lock, token, { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    let holder = NaN;
    let age = 0;
    try {
      holder = Number(readFileSync(lock, "utf8").split(" ")[0] || NaN);
      age = Date.now() - statSync(lock).mtimeMs;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; // released meanwhile
      throw error;
    }
    // a clock stepped back makes the age negative: stale as well
    if (Math.abs(age) > LOCK_STALE_MS || (Number.isSafeInteger(holder) && holder > 0 && !alive(holder))) {
      rmSync(lock, { force: true });
      continue;
    }
    if (Date.now() > deadline) throw new Error(`pool state lock ${lock} is held by process ${holder}`);
    Atomics.wait(pause, 0, 0, 5);
  }
  try {
    return fn();
  } finally {
    // only our own lock: a holder that stalled past LOCK_STALE_MS may have had its lock taken over
    try {
      if (readFileSync(lock, "utf8") === token) rmSync(lock, { force: true });
    } catch {
      // already gone
    }
  }
}

/** The state in `file`: empty when it is missing or unreadable, with the in-flight sessions of gone processes dropped. */
function readPoolData(file: string, now: number): PoolData {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // a missing or torn file starts over: the state only steers which member is tried first
  }
  const data = (typeof raw === "object" && raw !== null ? raw : {}) as Partial<Record<keyof PoolData, unknown>>;
  const record = <T>(value: unknown, keep: (item: unknown) => item is T): Record<string, T> =>
    Object.fromEntries(Object.entries(typeof value === "object" && value !== null ? value : {}).filter(([, item]) => keep(item))) as Record<string, T>;
  // a limit from the future (a clock stepped back) is dropped rather than kept out for longer than the cooldown
  const limited = record(data.limited, (at): at is number => typeof at === "number" && at <= now && now - at < LIMIT_COOLDOWN_MS);
  const turns = record(data.turns, (turn): turn is number => Number.isSafeInteger(turn) && (turn as number) >= 0);
  // in-flight keys are member ids (four fields); an older file's credential keys are dropped
  const running = (entry: unknown): entry is string => typeof entry === "string" && processEntry(Number(entry.split(" ")[0])) === entry;
  const inFlight = Object.fromEntries(Object.entries(record(data.inFlight, Array.isArray))
    .filter(([key]) => { try { return (JSON.parse(key) as unknown[]).length === 4; } catch { return false; } })
    .map(([key, entries]) => [key, (entries as unknown[]).filter(running)]));
  const quotas = record(data.quotas, (quota): quota is Quota => validQuota(quota, now));
  return { limited, turns, inFlight, quotas };
}

const DAY_MS = 24 * 3_600_000;

/**
 * A quota reading worth keeping: a share from 0 to 1 of a window that has not reset yet (once it has, the reading says
 * nothing of the new one) and resets within a week and a day (a later reset is a misread).
 */
function validQuota(quota: unknown, now: number): quota is Quota {
  const { used, resetsAt } = (typeof quota === "object" && quota !== null ? quota : {}) as Partial<Quota>;
  return typeof used === "number" && used >= 0 && used <= 1 && typeof resetsAt === "number" && resetsAt > now && resetsAt <= now + 8 * DAY_MS;
}

/**
 * Two readings of one credential's quota, in either order (sessions end, and so record, out of the order they read):
 * within one window (resets less than a day apart) the larger share; across windows (a reset moved earlier, or one
 * misread later) the one that resets first. Either way the earlier reset, which expires on its own if it was wrong.
 */
const mergeQuota = (a: Quota | undefined, b: Quota): Quota =>
  !a ? b : Math.abs(a.resetsAt - b.resetsAt) < DAY_MS ? { used: Math.max(a.used, b.used), resetsAt: Math.min(a.resetsAt, b.resetsAt) } : a.resetsAt < b.resetsAt ? a : b;

/**
 * How fast `quota`'s unused share is lost if left unused: the share left per millisecond until its reset. The member
 * with the most to lose goes first, so an account that resets tomorrow is used before one that resets in six days.
 */
const expiring = ({ used, resetsAt }: Quota, now: number): number => (1 - used) / Math.max(resetsAt - now, 1);

/** The members this process has sessions in flight on, one entry a session, per state file; emptied as it exits. */
const openSessions = new Map<string, string[]>();
process.once("exit", () => {
  for (const [file, open] of openSessions) if (open.length > 0) new PoolSelector(file).release();
});

/**
 * Picks the member for each session, across a review's phases and, through the host's state file, across every
 * review on the host: a member a limit took out stays out for `LIMIT_COOLDOWN_MS`, for every pool that has it. A
 * failed start takes a member out of this review alone: its cause may be the host's (a container runtime restarting).
 * Without a file, or while the file cannot be used, the state lives in this process. It also keeps since when
 * each model has stalled this review (#240).
 */
export class PoolSelector {
  /** The limits this process recorded, and the turns it took since the file was last written. */
  private readonly memory: Pick<PoolData, "limited" | "turns" | "quotas"> = { limited: {}, turns: {}, quotas: {} };
  /** This process's sessions in flight: the truth for its entries in the state, whatever the file holds. */
  private readonly open: string[];
  private readonly failed = new Map<string, number>();
  private readonly lastProgress = new Map<string, number>();
  private readonly stalled = new Map<string, number>();
  private warned = false;

  /** `limitPerAccount`: how many sessions may be in flight on one account (`memberKey`), over all its models and efforts. */
  constructor(private readonly file?: string, private readonly now = Date.now, private readonly limitPerAccount = DEFAULT_ACCOUNT_CONCURRENCY) {
    this.open = (file ? openSessions.get(file) : undefined) ?? [];
    if (file) openSessions.set(file, this.open);
  }

  /** `data` with what this process knows better: its sessions in flight, its limits and its unwritten turns. */
  private own(data: PoolData): PoolData {
    for (const [key, at] of Object.entries(this.memory.limited)) data.limited[key] = Math.max(at, data.limited[key] ?? -Infinity);
    Object.assign(data.turns, this.memory.turns);
    for (const [key, quota] of Object.entries(this.memory.quotas)) if (validQuota(quota, this.now())) data.quotas[key] = mergeQuota(data.quotas[key], quota);
    for (const [key, entries] of Object.entries(data.inFlight)) data.inFlight[key] = entries.filter((entry) => entry !== SELF);
    for (const key of this.open) (data.inFlight[key] ??= []).push(SELF);
    return data;
  }

  /**
   * Applies `change` to the state, read and written back under the file's lock. Best effort: the state only steers
   * which member is tried first, so a file that cannot be used never fails a review. This process's own state stands
   * in for that update, and the next one tries the file again.
   */
  private update<T>(change: (data: PoolData) => T): T {
    const { file } = this;
    if (file) {
      try {
        const result = withLock(`${file}.lock`, () => {
          const data = this.own(readPoolData(file, this.now()));
          const result = change(data);
          data.inFlight = Object.fromEntries(Object.entries(data.inFlight).filter(([, entries]) => entries.length > 0));
          const temp = `${file}.${process.pid}.tmp`;
          writeFileSync(temp, JSON.stringify(data), { mode: 0o600 });
          renameSync(temp, file);
          return result;
        });
        this.memory.turns = {};
        this.memory.quotas = {};
        return result;
      } catch (error) {
        if (!this.warned) process.stderr.write(`leveret: pool state ${file} is unusable, so this review uses its own until it is usable again: ${(error as Error).message}\n`);
        this.warned = true;
      }
    }
    const data = this.own({ limited: {}, turns: {}, inFlight: {}, quotas: {} });
    const result = change(data);
    this.memory.turns = data.turns;
    return result;
  }

  private limitedAt(data: PoolData, member: PoolMember): number {
    return Math.max(data.limited[memberKey(member)] ?? -Infinity, data.limited[modelKey(member)] ?? -Infinity, this.failed.get(memberId(member)) ?? -Infinity);
  }

  /** Whether `member`'s account has no room for another session, whichever of its models and efforts the others run. */
  private full(data: PoolData, member: PoolMember): boolean {
    const account = memberKey(member);
    const sessions = Object.entries(data.inFlight)
      .filter(([id]) => JSON.stringify((JSON.parse(id) as unknown[]).slice(0, 2)) === account)
      .reduce((sum, [, entries]) => sum + entries.length, 0);
    return sessions >= this.limitPerAccount;
  }

  /**
   * The index of the member the next session runs on, never one in `tried` (those this phase moved off and is not to go back to yet).
   * A member whose account is full is passed over; `full` when that leaves none of the members the phase could use.
   * When every member is out, a phase that has tried none yet gets the one limited longest ago rather than none (a
   * limit may have cleared early); one that has tried a member gets none, rather than a turn on each limited one.
   */
  private choose(data: PoolData, pool: RoutePool, tried: ReadonlySet<number>): number | "full" | undefined {
    const { routes } = pool;
    const left = routes.map((member, index) => ({ member, index })).filter(({ index }) => !tried.has(index));
    if (left.length === 0) return undefined;
    const at = ({ member }: { member: PoolMember }) => this.limitedAt(data, member);
    const usable = left.filter((item) => this.now() - at(item) >= LIMIT_COOLDOWN_MS);
    if (usable.length === 0 && tried.size > 0) return undefined;
    const open = (usable.length > 0 ? usable : left).filter(({ member }) => !this.full(data, member));
    if (open.length === 0) return "full";
    if (usable.length === 0) return open.reduce((oldest, item) => at(item) < at(oldest) ? item : oldest).index;
    if (pool.strategy === "failover") return open[0]!.index;
    if (pool.strategy === "load-balance") {
      const load = ({ member }: { member: PoolMember }) => data.inFlight[memberId(member)]?.length ?? 0;
      return open.reduce((best, item) => load(item) < load(best) ? item : best).index;
    }
    if (pool.strategy === "reset-aware" || pool.strategy === "vendor-fallback-reset-aware") {
      const now = this.now();
      // a member with no quota known counts as a fresh week, all of it left for seven days: used when nothing more
      // urgent is, and so learned; one constant, so that unknown members tie and the first goes
      const score = ({ member }: { member: PoolMember }) => {
        const quota = data.quotas[memberKey(member)];
        return quota && quota.resetsAt > now ? expiring(quota, now) : 1 / (7 * DAY_MS);
      };
      const ranked = pool.strategy === "reset-aware" ? open : open.filter(({ member }) => member.harness === open[0]!.member.harness);
      return ranked.reduce((best, item) => score(item) > score(best) ? item : best).index;
    }
    const key = poolKey(pool);
    const turn = (data.turns[key] ?? 0) % routes.length;
    // the first member open at or after the pool's turn, wrapping round
    const { index } = open.find((item) => item.index >= turn) ?? open[0]!;
    data.turns[key] = index + 1;
    return index;
  }

  /** The state as it stands, read without the lock: nothing is written. */
  private peek(): PoolData {
    return this.own(this.file ? readPoolData(this.file, this.now()) : { limited: {}, turns: {}, inFlight: {}, quotas: {} });
  }

  /** Whether a phase that moved off the members in `tried` has a member left to move on to. */
  hasNext(pool: RoutePool, tried: ReadonlySet<number>): boolean {
    return this.choose(this.peek(), pool, tried) !== undefined;
  }

  /** Whether a limit or a failed start still keeps `member` out. */
  isOut(member: PoolMember): boolean {
    return this.now() - this.limitedAt(this.peek(), member) < LIMIT_COOLDOWN_MS;
  }

  /**
   * Picks the member the next session runs on and counts the session in flight on it, in one step, until `end` is
   * called. Undefined once every member is in `tried`; `full` while each one it could use is at its account's limit.
   */
  take(pool: RoutePool, tried: ReadonlySet<number> = new Set()): { index: number; end: () => void } | "full" | undefined {
    const index = this.update((data) => {
      const chosen = this.choose(data, pool, tried);
      if (typeof chosen === "number") (data.inFlight[memberId(pool.routes[chosen]!)] ??= []).push(SELF);
      return chosen;
    });
    if (typeof index !== "number") return index;
    const key = memberId(pool.routes[index]!);
    this.open.push(key);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      this.open.splice(this.open.indexOf(key), 1);
      this.update(() => {});
    };
    return { index, end };
  }

  /** Drops every session this process has in flight, as it exits. */
  release(): void {
    this.open.length = 0;
    this.update(() => {});
  }

  /**
   * Takes `member` out for the cooldown: after a limit on its account or a lack of capacity for its model, on the host,
   * for every review; after a failed start, in this review alone.
   */
  limit(member: PoolMember, reason: "account" | "capacity" | "start_failed"): void {
    if (reason === "start_failed") this.failed.set(memberId(member), this.now());
    else {
      this.memory.limited[(reason === "capacity" ? modelKey : memberKey)(member)] = this.now();
      this.update(() => {});
    }
  }

  /** Records the weekly quota a session on `member` last reported: `used`, a share from 0 to 1, and `resetsAt`, in epoch ms. */
  quota(member: PoolMember, used: number, resetsAt: number): void {
    const quota = { used, resetsAt };
    if (!validQuota(quota, this.now())) return;
    const key = memberKey(member);
    // a reading kept since its window reset (without a usable state file) would win the merge as the earlier reset
    const kept = this.memory.quotas[key];
    this.memory.quotas[key] = mergeQuota(kept && validQuota(kept, this.now()) ? kept : undefined, quota);
    this.update(() => {});
  }

  /**
   * A limit stopped a session on `member` whose model last answered at `since`: the model is stalled from then, or from
   * a later progress on it, until progress ends the stall.
   */
  stall(member: PoolMember, since: number): void {
    const key = modelKey(member);
    if (!this.stalled.has(key)) this.stalled.set(key, Math.max(since, this.lastProgress.get(key) ?? -Infinity));
  }

  /** Since when no session of this review has made progress on `member`'s model, if a limit stopped one there. */
  stalledSince(member: PoolMember): number | undefined {
    return this.stalled.get(modelKey(member));
  }

  progressed(member: PoolMember): void {
    this.lastProgress.set(modelKey(member), this.now());
    this.stalled.delete(modelKey(member));
  }
}

/** The account names `CLAUDE_CODE_OAUTH_TOKEN`, `_2` and `_3` take: a colon, which configured names cannot hold. */
const legacyAccount = (variable: string) => `env:${variable}`;

/**
 * Each phase's pool for this review, and the accounts its members name. A phase on a single Claude route without an
 * account runs, when more than one of `CLAUDE_CODE_OAUTH_TOKEN`, `_2` and `_3` is set (and no API key, which Claude
 * Code would prefer), on a `reset-aware` pool of those tokens (#133's account failover, now spending first the quota
 * that resets soonest).
 */
export function reviewPools(routing: Pick<LoadedRouting, "pools" | "accounts">, env: Record<string, string | undefined>): {
  pools: Partial<Record<RoutedPhase, RoutePool>>;
  accounts: Record<string, Account>;
} {
  const legacy = claudeAccounts(env);
  const accounts: Record<string, Account> = { ...routing.accounts };
  const pools = { ...routing.pools };
  for (const phase of ROUTED_PHASES) {
    const pool = pools[phase];
    if (!pool) continue;
    const [only, ...more] = pool.routes;
    if (pool.strategy !== "failover" || more.length > 0 || only!.harness !== "claude" || only!.account !== undefined || legacy.length < 2) continue;
    for (const name of legacy) accounts[legacyAccount(name)] = { harness: "claude", variable: "CLAUDE_CODE_OAUTH_TOKEN", env: name };
    pools[phase] = { strategy: "reset-aware", routes: legacy.map((name) => ({ ...only!, account: legacyAccount(name) })) };
  }
  return { pools, accounts };
}

/**
 * A secret file: a regular file (a link to one counts: mounted secrets are links) its owner alone may read; its
 * content, trimmed.
 */
export async function readSecretFile(path: string): Promise<string> {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error(`${path} is not a regular file`);
    if (info.mode & 0o077) throw new Error(`${path} must be readable by its owner only (mode 0600)`);
    const secret = (await file.readFile("utf8")).trim();
    if (!secret) throw new Error(`${path} is empty`);
    return secret;
  } finally {
    await file.close();
  }
}

/**
 * The login variables an account gives its harness: its one variable, which replaces every login variable the host
 * sets for that harness, since a harness prefers some (Claude Code takes an API key over a token). None for a login
 * file account, whose file reaches the harness's home instead.
 */
export async function accountVariables(name: string, account: Account, env: Record<string, string | undefined>): Promise<Record<string, string> | undefined> {
  if ("login" in account) return undefined;
  const secret = "env" in account ? env[account.env] : await readSecretFile(account.file).catch((error: Error) => {
    throw new Error(`account ${name}: ${error.message}`);
  });
  if (!secret) throw new Error(`account ${name}: ${(account as { env: string }).env} is not set`);
  return { [account.variable]: secret };
}

/** A harness process environment without the host's login variables for that harness. */
export function withoutLogins(env: Record<string, string>, harness: Account["harness"]): Record<string, string> {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !HARNESS_LOGIN_VARS[harness].includes(name) && name !== CODEX_PROVIDER_KEY));
}
