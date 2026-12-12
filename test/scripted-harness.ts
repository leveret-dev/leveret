import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { isFilterError, limitOf, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type Usage } from "../src/runner/harness.js";
import { MCP_SOCKET_URL, unixSocketFetch } from "../src/runner/mcp-socket.js";

export interface ToolReply { isError: boolean; text: string }

export interface ScriptedTurn {
  prompt: string;
  options: HarnessOpenOptions;
  signal: AbortSignal;
  /** Calls one of Leveret's MCP tools, as the model would. */
  call(name: string, args: Record<string, unknown>): Promise<ToolReply>;
  listTools(): Promise<string[]>;
  /** Reports a harness-native tool call (for example the harness's own file read). */
  native(name: string, failed?: boolean): void;
  message(text: string): void;
}

/**
 * An in-memory harness for runner tests: each turn connects to the phase's MCP socket the way
 * `leveret-mcp-stdio` would and runs a script in place of the model. It never starts a process.
 */
export class ScriptedHarness implements Harness {
  readonly opened: HarnessOpenOptions[] = [];
  constructor(
    private readonly script: (turn: ScriptedTurn) => Promise<void>,
    private readonly usage: Usage = { input: 100, cachedInput: 900, cacheWrite: 10, output: 50, reasoning: 20 },
    readonly id: Harness["id"] = "codex",
    private readonly resolveSocket: (socket: string) => string = (socket) => socket,
  ) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    this.opened.push(options);
    const { script, usage, resolveSocket } = this;
    return {
      async *runTurn(prompt, signal): AsyncIterable<HarnessEvent> {
        const events: HarnessEvent[] = [];
        const client = new Client({ name: "scripted-harness", version: "1" });
        await client.connect(new StreamableHTTPClientTransport(new URL(MCP_SOCKET_URL), {
          fetch: unixSocketFetch(resolveSocket(options.mcp.env.LEVERET_MCP_SOCKET!)),
          requestInit: { headers: { authorization: `Bearer ${options.mcp.env.LEVERET_MCP_TOKEN}` } },
        }));
        let error: string | undefined;
        /** The session a failed turn can be resumed as, from the script's error. */
        let session: string | undefined;
        try {
          await script({
            prompt,
            options,
            signal,
            async call(name, args) {
              events.push({ type: "tool", name: `leveret.${name}`, status: "started" });
              const result = await client.callTool({ name, arguments: args });
              const text = (result.content as Array<{ type: string; text?: string }>).map((item) => item.text ?? "").join("\n");
              events.push({ type: "tool", name: `leveret.${name}`, status: result.isError ? "failed" : "completed" });
              return { isError: result.isError === true, text };
            },
            async listTools() {
              return (await client.listTools()).tools.map((tool) => tool.name);
            },
            native(name, failed = false) {
              events.push({ type: "tool", name, status: "started" }, { type: "tool", name, status: failed ? "failed" : "completed" });
            },
            message(text) {
              events.push({ type: "message", text });
            },
          });
        } catch (failure) {
          error = String(failure);
          session = (failure as { session?: string } | undefined)?.session;
        } finally {
          await client.close();
        }
        yield* events;
        const status = signal.aborted ? "interrupted" : error ? "failed" : "completed";
        yield { type: "terminal", status, usage, ...(error ? { error } : {}), ...(isFilterError(error) ? { filterBlocked: true } : {}), ...(limitOf(error) ? { rateLimited: limitOf(error) } : {}), ...(session ? { session } : {}) };
      },
      async close() {},
    };
  }
}

/** Waits until the signal aborts. */
export function aborted(signal: AbortSignal): Promise<void> {
  return signal.aborted ? Promise.resolve() : new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}
