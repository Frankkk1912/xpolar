# XPOLAR agent chat helper

Local Node helper for the in-Zotero connected-agent chat. Slice 1 is the
backend only: loopback HTTP/SSE, Claude Code and Codex adapters, and the
ephemeral answer schema. The Zotero item-pane UI is a later slice.

The helper listens on `127.0.0.1` only. Pairing state lives under the existing
`literature-zotero-mcp` data directory at `agent-chat/helper.json` (mode 600).
It never stores model API keys and never writes the default `~/.codex`.

Authenticated loopback routes `GET /v1/reviews` and `POST /v1/reviews/refresh`
list review-project artifacts for an item or slug and re-export Word plus the
audit table through the runtime exporter. Refresh is serialized per slug,
rejects path traversal, and does not change `GET /v1/health` or `POST /v1/turns`.

```bash
cd agent-chat
npm ci
npm test
npx tsx src/index.ts
```
