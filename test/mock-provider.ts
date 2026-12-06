/**
 * A mock model provider for integration tests, as a script that `node -e` runs on the host or inside a harness
 * container (whose network lock leaves only its own loopback). It prints every request it receives as one JSON
 * line (`{ url, body }`) on stdout and `listening <port>` on stderr once ready. It listens on MOCK_HOST
 * (default 127.0.0.1) and MOCK_PORT (default 8787).
 *
 * Anthropic Messages requests whose messages contain `MOCK_PROMPT_MARK` (the harness's main loop) get the tool
 * calls in `MOCK_STEPS` (a JSON array of `[name, input]`), one per request, then a final text reply; every other
 * Messages request gets a plain text reply. With `MOCK_RESPONSES=1`, a Responses API request (Codex) gets a final
 * text reply; every other request gets HTTP 400, which ends the Codex turn after its first request.
 */
export const MOCK_PROVIDER_SCRIPT = String.raw`
const http = require("node:http");
const steps = JSON.parse(process.env.MOCK_STEPS || "[]");
const mark = process.env.MOCK_PROMPT_MARK || "MOCK_PROMPT_MARK";
function sse(res, block, stop) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (event, data) => res.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
  send("message_start", { type: "message_start", message: { id: "msg_" + Math.random().toString(36).slice(2), type: "message", role: "assistant", model: "mock", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 3, output_tokens: 1 } } });
  if (block.type === "text") {
    send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: block.text } });
  } else {
    send("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: block.id, name: block.name, input: {} } });
    send("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } });
  }
  send("content_block_stop", { type: "content_block_stop", index: 0 });
  send("message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } });
  send("message_stop", { type: "message_stop" });
  res.end();
}
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString("utf8");
    process.stdout.write(JSON.stringify({ url: req.url, body }) + "\n");
    if (req.url.startsWith("/v1/responses") && process.env.MOCK_RESPONSES === "1") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const send = (type, data) => res.write("event: " + type + "\ndata: " + JSON.stringify({ type, ...data }) + "\n\n");
      const id = "resp_" + Math.random().toString(36).slice(2);
      send("response.created", { response: { id } });
      send("response.output_item.done", { item: { type: "message", role: "assistant", id: "msg_" + id, content: [{ type: "output_text", text: "done" }] } });
      send("response.completed", { response: { id, usage: { input_tokens: 5, input_tokens_details: { cached_tokens: 0 }, output_tokens: 2, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 7 } } });
      return res.end();
    }
    if (!req.url.startsWith("/v1/messages")) {
      res.writeHead(400, { "content-type": "application/json" });
      return res.end('{"type":"error","error":{"type":"invalid_request_error","message":"mock"}}');
    }
    let request = {};
    try { request = JSON.parse(body); } catch {}
    const messages = JSON.stringify(request.messages || []);
    if (!request.stream) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ id: "msg_x", type: "message", role: "assistant", model: "mock", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
    }
    if (!messages.includes(mark)) return sse(res, { type: "text", text: "ok" }, "end_turn");
    const done = (messages.match(/"tool_result"/g) || []).length;
    if (done < steps.length) return sse(res, { type: "tool_use", id: "toolu_" + done, name: steps[done][0], input: steps[done][1] }, "tool_use");
    sse(res, { type: "text", text: "done" }, "end_turn");
  });
});
server.listen(Number(process.env.MOCK_PORT || 8787), process.env.MOCK_HOST || "127.0.0.1", () => process.stderr.write("listening " + server.address().port + "\n"));
`;

export interface MockRequest { url: string; body: string }

/** Parses the mock's stdout into its requests. */
export function mockRequests(stdout: string): MockRequest[] {
  return stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line) as MockRequest);
}
