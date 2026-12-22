# XPOLAR agent chat helper

Local Node helper for the in-Zotero connected-agent chat. The helper speaks
loopback HTTP/SSE, runs the user's already-signed-in CLIs, and returns the
ephemeral answer schema. The Zotero item-pane UI lists every CLI the helper
detects.

Supported adapters:

- Claude Code (`claude`)
- Codex (`codex`)
- Grok Build / Cursor Agent CLI (`agent`, with `cursor-agent` and `grok` as
  discovery aliases)
- Gemini CLI (`gemini`)

The helper listens on `127.0.0.1` only. Pairing state lives under the existing
`literature-zotero-mcp` data directory at `agent-chat/helper.json` (mode 600).
It never stores model API keys.

Each adapter keeps the user's global CLI config untouched:

- Codex uses a dedicated `CODEX_HOME` and never writes `~/.codex`.
- Grok Build uses a dedicated `GROK_HOME` under `agent-chat/grok-home` and
  never writes `~/.grok`.
- Cursor Agent CLI uses a dedicated `CURSOR_CONFIG_DIR` under
  `agent-chat/cursor-config` and never writes `~/.cursor`.
- Gemini CLI uses a dedicated `GEMINI_CLI_HOME` under `agent-chat/gemini-home`
  and never writes `~/.gemini`. Session MCP settings live in
  `$GEMINI_CLI_HOME/.gemini/settings.json`.

Turns are non-interactive and stream JSONL. The helper writes a session MCP
config that loads only `ai4s-literature-zotero`. Override a binary with
`AGENT_CHAT_CLAUDE_PATH`, `AGENT_CHAT_CODEX_PATH`, `AGENT_CHAT_AGENT_PATH`, or
`AGENT_CHAT_GEMINI_PATH`. Those settings store a path only.

Authenticated loopback routes `GET /v1/reviews` and `POST /v1/reviews/refresh`
list review-project artifacts for an item or slug and re-export Word plus the
audit table through the runtime exporter. Refresh is serialized per slug,
rejects path traversal, and does not change `GET /v1/health` or `POST /v1/turns`.

End users do not start this helper from a terminal. The Zotero Ask sidebar and
the Zotero MCP runtime start the bundled `agent-chat/bundle/index.mjs` in the
background. Developers can still run it from a checkout:

```bash
cd agent-chat
npm ci
npm test
npm run bundle
node bundle/index.mjs
```
