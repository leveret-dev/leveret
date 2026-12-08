# The sandbox image for Leveret's harnesses: Node (which runs leveret-mcp-stdio and the egress proxy), the
# network-lock script and the tools the official harness installers need. No harness CLI is baked in: each is
# installed with its vendor's installer into a volume and copied once per version into the CLI store, from which
# reviews mount it read-only over the per-run home (src/runner/harness-install.ts). `npm run container:build` builds it.
# Leveret itself is not baked in; the runner bind-mounts its package read-only at /opt/leveret.
# The image tag (LEVERET_IMAGE in src/runner/container.ts) is part of the reviewer identity: bump it with any
# change here.

# The base image is pinned by digest (the multi-architecture index), so a rebuild cannot change it silently;
# a new digest is a change to the image.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
# iptables (with ip6tables) is used only by net-lock.sh, run from a separate helper container. git serves gitleaks, which reads commits. curl runs the
# installers. python3 is for the agents' own scripts, with or without the tools volume (whose Python 3.13 comes first on PATH).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl iptables git python3 ripgrep unzip \
 && rm -rf /var/lib/apt/lists/*
COPY net-lock.sh /opt/net-lock.sh
# Bundled runtimes (agy's Python among them) look for the CA bundle in other distributions' places.
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
# The per-run home is mounted here; the harness's working directory is its work/ subdirectory. The harness
# CLIs land in ~/.local/bin, where every installer links them.
RUN mkdir -p /home/leveret
ENV PATH=/home/leveret/.local/bin:$PATH
