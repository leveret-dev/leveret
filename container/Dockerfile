# The sandbox images for Leveret's harnesses, one per harness (build target = harness id): a shared base with
# the network-lock script, plus one harness CLI, pinned. `npm run container:build [harness]` builds them.
# Leveret itself is not baked in; the runner bind-mounts its package read-only at /opt/leveret.
# The image tags (LEVERET_IMAGES in src/runner/container.ts) are part of the reviewer identity: bump a
# harness's tag with any change to its stage, and every tag with any change to the base.

# Base images are pinned by digest (the multi-architecture index), so a rebuild cannot change them silently;
# a new digest is a change to the base.

# Downloads the harness CLIs that npm does not ship; only the checked files reach the images.
FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e AS fetch
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

# Grok Build 2.0.9, from the feed its official installer (https://x.ai/cli/unified/install.sh) reads; the
# digest is the published .sha256 of the uncompressed binary.
FROM fetch AS fetch-grok
ARG TARGETARCH
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64) grok=linux-x86_64; grok_sha=4a7e09e96ebdd84cb9ed132594a3f2221a3ab6c3408a9df75563cb1de1bfa993 ;; \
      arm64) grok=linux-aarch64; grok_sha=d2bb3d5c083e2564348b230c56de72fad3c37d274dc6c778634d40ae3fda1d04 ;; \
      *) echo "unsupported architecture ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    mkdir -p /out/grok; \
    curl -fsSL "https://x.ai/cli/unified/agent-host-2.0.9-${grok}.gz" | gzip -dc > /out/grok/grok; \
    echo "${grok_sha}  /out/grok/grok" | sha256sum -c -; \
    chmod 0755 /out/grok/grok

# Antigravity CLI 1.5.23 (agy), from the release manifest its auto-updater serves, with that manifest's SHA-512.
FROM fetch AS fetch-antigravity
ARG TARGETARCH
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64) agy=linux-x64/cli_linux_x64.tar.gz; agy_sha=cc4e39f1b45ea810ffebb0616d0d411202462429078fc95bd70ca944f6d9845c55b07c2a768107b19460aa8b7cdd83ec6894d050d43eba56dcee36414ca88397 ;; \
      arm64) agy=linux-arm/cli_linux_arm64.tar.gz; agy_sha=88cae256113f33260a6bff218c23e69724f07d2e62a50637b0195b5082abd73e7d2189fde58ed7ee8d6014b1720e71feab529f9a3579ddc26834c3c9eeeaa4e3 ;; \
      *) echo "unsupported architecture ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    mkdir -p /out/antigravity; \
    curl -fsSL -o /tmp/agy.tar.gz "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.23-4790387785728000/${agy}"; \
    echo "${agy_sha}  /tmp/agy.tar.gz" | sha512sum -c -; \
    tar -xzf /tmp/agy.tar.gz -C /out/antigravity; \
    rm /tmp/agy.tar.gz

# Shared by every harness image: Node (which runs leveret-mcp-stdio), the network lock and the home mount point.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS base
# iptables (with ip6tables) is used only by net-lock.sh, run from a separate helper container.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates iptables ripgrep \
 && rm -rf /var/lib/apt/lists/*
COPY net-lock.sh /opt/net-lock.sh
# Bundled runtimes (agy's Python among them) look for the CA bundle in other distributions' places.
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
# The per-run home is mounted here; the harness's working directory is its work/ subdirectory.
RUN mkdir -p /home/leveret

# Claude Code matches the CLI that @anthropic-ai/claude-agent-sdk 0.3.335 bundles (2.1.335).
FROM base AS claude
RUN npm install -g @anthropic-ai/claude-code@2.1.335 \
 && npm cache clean --force

FROM base AS codex
RUN npm install -g @openai/codex@0.173.0 \
 && npm cache clean --force

FROM base AS grok
COPY --from=fetch-grok /out/grok /opt/grok
# Grok unpacks its runtime (about 400 MB) into GROK_HOME on every first launch; unpacked once here, the
# per-run home stays small.
ENV GROK_AGENT_HOST_RUNTIME_DIR=/opt/grok/runtime
RUN ln -s /opt/grok/grok /usr/local/bin/grok \
 && HOME=/tmp/grok-unpack GROK_HOME=/tmp/grok-unpack/.grok grok local-admission unpack </dev/null \
 && rm -rf /tmp/grok-unpack \
 && ls /opt/grok/runtime

FROM base AS antigravity
COPY --from=fetch-antigravity /out/antigravity /opt/antigravity
RUN ln -s /opt/antigravity/antigravity /usr/local/bin/agy
