# The sandbox image for Leveret's harnesses: the harness CLIs, pinned, and the network-lock script.
# Leveret itself is not baked in; the runner bind-mounts its package read-only at /opt/leveret.
# The image tag (LEVERET_IMAGE in src/runner/container.ts) is part of the reviewer identity: bump it with any change here.
FROM node:22-bookworm-slim

# iptables (with ip6tables) is used only by net-lock.sh, run from a separate helper container.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates iptables ripgrep \
 && rm -rf /var/lib/apt/lists/*

# Claude Code matches the CLI that @anthropic-ai/claude-agent-sdk 0.3.335 bundles (2.1.335).
RUN npm install -g @anthropic-ai/claude-code@2.1.335 @openai/codex@0.173.0 \
 && npm cache clean --force

COPY net-lock.sh /opt/net-lock.sh
