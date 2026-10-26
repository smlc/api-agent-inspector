ARG NODE_VERSION
ARG GO_VERSION

FROM node:${NODE_VERSION}-bookworm-slim AS node

FROM golang:${GO_VERSION}-bookworm

ARG GO_VERSION
ARG NODE_VERSION
ARG CLAUDE_CODE_VERSION
ARG CODEX_VERSION

ENV GOTOOLCHAIN=local
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt

RUN apt-get update \
  && apt-get install -y --no-install-recommends bash ca-certificates git jq python3 ripgrep \
  && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -sf /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

RUN npm install --global --no-fund --no-audit \
  --allow-scripts=@anthropic-ai/claude-code \
  "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
  "@openai/codex@${CODEX_VERSION}"

COPY --from=docker.io/cloudflare/sandbox:1.0.0 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

RUN mkdir -p /workspace

RUN go version | grep -Eq "go${GO_VERSION}([^0-9]|$)"
RUN test "$(node --version)" = "v${NODE_VERSION}"
RUN git --version && jq --version && python3 --version && rg --version
RUN command -v claude && command -v codex && test -x /usr/local/bin/sandbox-shim

RUN set -eux; \
  npm ls -g --depth=0 --json > /tmp/global-packages.json || true; \
  node -e "const p=require('/tmp/global-packages.json').dependencies; const v=(p['@anthropic-ai/claude-code']||{}).version; if (v!=='${CLAUDE_CODE_VERSION}') { console.error('claude-code version', v); process.exit(1); }"; \
  node -e "const p=require('/tmp/global-packages.json').dependencies; const v=(p['@openai/codex']||{}).version; if (v!=='${CODEX_VERSION}') { console.error('codex version', v); process.exit(1); }"; \
  rm -f /tmp/global-packages.json

WORKDIR /workspace
CMD ["sleep", "infinity"]
