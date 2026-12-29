# Leveret in your own client (MCP)

Drive reviews yourself from any MCP-capable agent client. Start with
[Getting started](#getting-started); [How it works](#how-it-works) has the diagram.

## Contents

- [Getting started](#getting-started)
- [How it works](#how-it-works)
- [Tools and prompts](#tools-and-prompts)

## Getting started

Prerequisites: Node 22.19+ and `git` (no Docker, containers, or Serena installation
required).

**1. Build and register:**

```sh
git clone https://github.com/leveret-dev/leveret && cd leveret
npm install && npm run build
claude mcp add leveret -- node "$PWD/dist/server.js"
```

**2. In your client, run a review** of the current branch of any repo:

```text
Use the leveret `review` prompt with repo=/path/to/repo base=origin/main,
then the `verify` prompt on its concerns.
```

**3. Teach it.** When you disagree with a finding — or want a house rule enforced:

```text
Call leveret.learn with the ruling and my handle as author.
```

## How it works

```mermaid
flowchart TD
    subgraph client["💻 Your agent client — your model"]
        A["🤖 Agent, driving the<br>🐇 review / ⚖️ verify contracts"]:::agent
    end

    subgraph mcp["🔌 leveret MCP server"]
        direction LR
        TOOLS["📊 context"]:::core
        MEM["🧠 remember · memory · learn"]:::core
    end

    subgraph repo["📁 The reviewed repo"]
        direction LR
        CODE["working tree"]:::store
        PROF[".leveret.yml"]:::store
        STORE[(".leveret/memory.jsonl")]:::store
    end

    A -- "prompts + tool calls" --> mcp
    TOOLS -- "read git history" --> repo
    MEM -- "write verdicts<br>+ conventions" --> STORE
    STORE -. "rulings injected<br>into the contracts" .-> A
    classDef core fill:#7ed6a2,stroke:#3d9e6a,color:#111
    classDef agent fill:#c9a0f5,stroke:#9059d1,color:#111
    classDef store fill:#9fd8e3,stroke:#4d9aab,color:#111
```

- The **prompts** (`review`, `verify`) are the agent contracts, served with your
  repo's accumulated rulings — conventions and fingerprint reasons — substituted
  in, so the agent reviews with the repo's case law.
- The **tools** are the deterministic layer: `context` prioritizes attention by
  churn and recency; `remember` and `learn` write the
  verdicts and rulings back to the store, which is versioned in the repo.
- Your client supplies the model and the sandbox: probes the agent executes run
  under your normal tool permissions. This path is deliberately not standardized —
  you are present to judge.

## Tools and prompts

| Surface | Name | Purpose |
| --- | --- | --- |
| Prompt | `review` (`repo`, `base`) | Read-only discovery contract with repo rulings injected; emits falsifiable concerns as JSON. |
| Prompt | `verify` (`repo`, `base`) | Adversarial verification contract; refutes or grounds concerns and grades drops. |
| Tool | `context` (`repo`, `files`) | 12-month git churn and recency per file (prioritization signal, not findings). |
| Tool | `remember` (`repo`, `fp`, `grade`, `reason`, `author?`) | Persist a `priced-noise` or `false-positive` verdict to `.leveret/memory.jsonl`. |
| Tool | `memory` (`repo`) | List all persisted fingerprint verdicts and conventions for the repository. |
| Tool | `learn` (`repo`, `text`, `author`, `area?`, `scope?`) | Persist a human-taught convention to `.leveret/memory.jsonl`. |
