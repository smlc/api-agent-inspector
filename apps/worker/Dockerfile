ARG NODE_VERSION
ARG GO_VERSION

FROM node:${NODE_VERSION}-bookworm-slim AS node

FROM golang:${GO_VERSION}-bookworm

ARG GO_VERSION
ARG CLAUDE_CODE_VERSION
ARG CODEX_VERSION

RUN apt-get update \
  && apt-get install -y --no-install-recommends bash ca-certificates git jq ripgrep \
  && rm -rf /var/lib/apt/lists/*

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -sf /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -sf /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

RUN npm install --global --no-fund --no-audit \
  "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
  "@openai/codex@${CODEX_VERSION}"

COPY --from=docker.io/cloudflare/sandbox:1.0.0 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

RUN mkdir -p /workspace

RUN go version | grep -q "go${GO_VERSION} "
RUN node --version && npm --version && git --version && jq --version && rg --version
RUN command -v claude && command -v codex && test -x /usr/local/bin/sandbox-shim

RUN npm ls -g --depth=0 --json > /tmp/global-packages.json
RUN node -e "const p=require('/tmp/global-packages.json').dependencies; const v=(p['@anthropic-ai/claude-code']||{}).version; if (v!=='${CLAUDE_CODE_VERSION}') { console.error('claude-code version', v); process.exit(1); }"
RUN node -e "const p=require('/tmp/global-packages.json').dependencies; const v=(p['@openai/codex']||{}).version; if (v!=='${CODEX_VERSION}') { console.error('codex version', v); process.exit(1); }"

WORKDIR /workspace
# Keep the container running between requests; the sandbox executes commands into it.
CMD ["sleep", "infinity"]
