import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Harness, HarnessEvent, HarnessOpenOptions, HarnessSession, Usage } from "../src/runner/harness.js";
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
  ) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    this.opened.push(options);
    const { script, usage } = this;
    return {
      async *runTurn(prompt, signal): AsyncIterable<HarnessEvent> {
        const events: HarnessEvent[] = [];
        const client = new Client({ name: "scripted-harness", version: "1" });
        await client.connect(new StreamableHTTPClientTransport(new URL(MCP_SOCKET_URL), {
          fetch: unixSocketFetch(options.mcp.env.LEVERET_MCP_SOCKET!),
          requestInit: { headers: { authorization: `Bearer ${options.mcp.env.LEVERET_MCP_TOKEN}` } },
        }));
        let error: string | undefined;
        try {
          // A prompt `onStop` returns continues the same turn, as the real harnesses do.
          let text: string | undefined = prompt;
          while (text !== undefined) {
            await script({
              prompt: text,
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
            text = signal.aborted ? undefined : options.onStop?.();
          }
        } catch (failure) {
          error = String(failure);
        } finally {
          await client.close();
        }
        yield* events;
        const status = signal.aborted ? "interrupted" : error ? "failed" : "completed";
        yield { type: "terminal", status, usage, ...(error ? { error } : {}) };
      },
      async close() {},
    };
  }
}

/** Waits until the signal aborts. */
export function aborted(signal: AbortSignal): Promise<void> {
  return signal.aborted ? Promise.resolve() : new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}
