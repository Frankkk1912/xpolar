# XPOLAR agent chat helper

Local Node helper for the in-Zotero connected-agent chat. Slice 1 is the
backend only: loopback HTTP/SSE, Claude Code and Codex adapters, and the
ephemeral answer schema. The Zotero item-pane UI is a later slice.

The helper listens on `127.0.0.1` only. Pairing state lives under the existing
`literature-zotero-mcp` data directory at `agent-chat/helper.json` (mode 600).
It never stores model API keys and never writes the default `~/.codex`.

```bash
cd agent-chat
npm ci
npm test
npx tsx src/index.ts
```
