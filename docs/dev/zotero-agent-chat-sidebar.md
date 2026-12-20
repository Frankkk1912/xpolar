# Design: in-Zotero chat with a connected local agent

Written 2026-12-20 for Frank to approve before any implementation. This is a
desk design grounded in the current tree (`main` at v0.11.0 plus the XPOLAR
rename). Nothing here was prototyped. CLI flags below come from the public
Claude Code and Codex CLI docs as of this writing; the first implementation
spike must re-check them against the binaries users actually have.

Frank reviewed the decision checklist on 2026-12-20 and approved items #2–#12
as written. Item #1 was updated: MVP must support **both** Claude Code CLI and
Codex CLI. The approved checklist is recorded in §4.

Related: [Zotero add-on](../zotero-xpi.md), [traceable reviews](../traceable-reviews.md),
[evidence-card schema](../../skills/literature-writing/references/evidence-card-schema.md),
[draft markers and export](../../skills/literature-writing/references/draft-markers-and-export.md),
[local-write spike](zotero-local-write-spike.md).

## Short answer

Keep the v0.11.0 Evidence section as the read-only card renderer. Add a second
item-pane section that talks to a **local helper process**, not to a CLI spawned
inside Zotero. The helper exposes one protocol and two adapters: the user's
already-signed-in **Claude Code CLI** and **Codex CLI**. The chat section lets
the user pick from the agents the helper actually detected and found signed in.
Both adapters wire only the existing MCP server `ai4s-literature-zotero` in
MVP (`ai4s-literature-fulltext` stays unloaded) and stream a structured answer
whose citations reuse `LiteratureEvidenceReader`.

Codex runs only under a dedicated `CODEX_HOME`. The helper never installs into
or modifies the default `~/.codex`. Codex MCP approval and the read-only
allowlist are MVP spike and MVP implementation work, not a v2 follow-up.

MVP is one open PDF or one selected regular item, a choice between the two
signed-in CLIs, read-only Q&A, ephemeral evidence cards, PDF page jumps, and a
handoff sentence that sends the user back to the existing host agent for draft
and Word export. The add-on still never writes the library, never stores a
model key, and never grows a Sci-Hub or other shadow-library path.

Frank approved the decision checklist on 2026-12-20, with item #1 updated to
both CLIs. Implementation may start from that approved list.

## 1. Background and goals

### What exists today

XPOLAR is an agent-hosted workbench. The user talks to Claude Code, Codex,
Claude Desktop, WorkBuddy, and the other hosts listed in `INSTALL.md`. Those
hosts launch two stdio MCP servers:

| Server ID (keep) | Entry | Role |
| --- | --- | --- |
| `ai4s-literature-zotero` | `runtime/bundle/index.mjs` (`runtime/src/index.ts`) | Zotero reads/writes, review corpus, evidence cards, close reading, draft verify/export |
| `ai4s-literature-fulltext` | `fulltext-runtime/bundle/index.mjs` | Legal OA / institutional PDF fetch. No Sci-Hub |

The Zotero Desktop add-on (`literature-metrics/`, id
`literature-metrics@frank-ai4s.local`) is a presentation layer. v0.11.0 added:

- `literature-metrics/src/evidence-trail.js` — read-only load of
  `<dataDir>/reviews/<user\|group>-<id>/<slug>/evidence.jsonl` and
  `close-readings/.../reading.json`. Soft-deleted cards are skipped. Zotero
  child notes marked `[AI4S-Evidence-Note:v1:…]` are a fallback only.
- `literature-metrics/src/evidence-pane.js` — item-pane section `evidence-trail`
  via `Zotero.ItemPaneManager.registerSection`. Fluent ids are attributes only
  (`.label` / `.tooltiptext`); a message value previously wiped the section body.
- `literature-metrics/src/evidence-reader.js` — click a full-text card to call
  `Zotero.Reader.open(attachmentId, { pageIndex })`. `card.page` is the 1-based
  physical page; `pageIndex` is `page - 1`. Approximate or missing pages open
  the PDF with no jump. Abstract-only cards stay in the pane.

The add-on already talks to the workbench through files, not through a live
agent: `literature-metrics/src/plugin-channel.js` polls
`<dataDir>/plugin-jobs/` (`presence.json`, `<uuid>.job.json`, and receipts).
That channel is sized for small jobs (`MAX_CHANNEL_FILE_BYTES = 32768`) and is
the wrong pipe for token streaming.

Config and data directories stay on the pre-rename names on purpose
(`CHANGELOG.md` Unreleased):

- Data: `LITERATURE_ZOTERO_MCP_DATA_DIR`, else `ZOTEUS_DATA_DIR`, else
  `literature-zotero-mcp` under the OS data root (`runtime/src/lib/paths.ts`,
  `literature-metrics/src/data-dir.js`).
- Private keys: `ai4s-literature-workbench/zotero.env`
  (`runtime/src/lib/env-files.ts`).
- Tools / full-text exchange: `ai4s-literature-workbench/...`, with
  `AI4S_TOOLS_DIR` and the other `AI4S_*` overrides.

The workbench profile currently exposes 46 tools; `ZOTEUS_READ_ONLY=true` hides
library write tools but **keeps** `LOCAL_ONLY_TOOLS` in
`runtime/src/server.ts`, including `review_evidence_add`,
`close_reading_prepare`, `review_export`, and the other local writers. Read-only
chat therefore cannot mean "set `ZOTEUS_READ_ONLY` and hope".

### Goal

Let a user who is already reading in Zotero ask a question about the current
PDF or selected item, using the Claude Code or Codex CLI subscription they
already signed into, without leaving Zotero and without pasting a new API key.

The answer must be checkable: quotes and pages render as XPOLAR evidence cards,
and a full-text card with `page_source: "exact"` jumps to that physical page
with the same `LiteratureEvidenceReader.plan` rules as v0.11.0.

Drafting and Word export stay on the existing path (`review_verify_draft`,
`review_export`, `[@EC-…]` markers). The sidebar hands off; it does not become
a second writing environment in MVP.

### Non-goals

- Replacing the host-agent workflow, skills, or setup page.
- A model API key form inside Zotero.
- Sci-Hub, LibGen, or any other shadow library.
- Renaming MCP server IDs, `AI4S_*` variables, config directories, or the
  add-on id.
- Shipping a new `.xpi` from this design PR.

## 2. Phased scope

### MVP (post-1.0 minimal v1)

| In | Out |
| --- | --- |
| Current Reader PDF, or the selected regular item in the library tab | Multi-item or collection Q&A |
| Both Claude Code CLI and Codex CLI, behind one helper protocol | Extra agents beyond those two CLIs |
| UI agent selector listing detected and signed-in agents | Silent fallback to an unsigned-in or missing CLI |
| Read-only Q&A grounded in that item | Saving cards, notes, tags, drafts, or exports from the sidebar |
| Ephemeral cards in the chat transcript, same jump rules as Evidence | Writing `evidence.jsonl` |
| Clear handoff copy: continue in the already-installed host agent for close reading, draft, and Word | `review_export` / `docx` from Zotero |
| Detect each CLI install and login; guide sign-in | Storing or displaying tokens |
| Dedicated Codex `CODEX_HOME`; Codex MCP approval and read-only allowlist verified in the MVP spike | Writing or installing into the default `~/.codex` |

`close_reading_text` is **not** an MVP tool. It requires a prepared revision
from `close_reading_prepare` (`runtime/src/features/close-reading/reading.ts`),
and prepare writes local caches. MVP reads the open PDF through
`zotero_get_fulltext` with `precise_pages: true` so page numbers can be exact
when the runtime can extract the local PDF.

Fulltext MCP stays unloaded in MVP. The PDF is already in Zotero; fetch jobs
write the private store and can open a browser (`fulltext_session_open`,
`fulltext_fetch_submit`).

### Future (v2+)

- Multi-item and collection Q&A, still with an explicit scope chip in the UI.
- Additional local agents beyond Claude Code CLI and Codex CLI, still one
  in-flight session at a time.
- Sidebar actions that only **open or refresh** an existing draft under
  `<dataDir>/reviews/...`; apply/export still needs the host agent or a later
  confirmed write path.
- Optional load of `ai4s-literature-fulltext` after the user asks to attach a
  missing PDF, using the current legal OA routes only.
- Saving a chat quote as an evidence card, through the existing
  `review_evidence_add` verifier, after an explicit confirm.

### MVP adapters: Claude Code CLI and Codex CLI

Both CLIs are already first-class XPOLAR hosts. MVP ships both behind one
helper adapter interface. The UI never talks to `claude` or `codex` directly.

| | Claude Code CLI | Codex CLI |
| --- | --- | --- |
| Already a first-class XPOLAR host | Yes. `.claude-plugin/plugin.json`, marketplace install, `.mcpb` servers | Yes. `.codex-plugin/plugin.json`, `.mcp.json` |
| Non-interactive run | `claude -p` / `--print` | `codex exec` |
| Stream | `--output-format stream-json` (plus `--verbose --include-partial-messages` for token deltas) | `codex exec --json` JSONL (`thread.started`, `item.*`, `turn.completed`, `turn.failed`) |
| Per-run MCP config | `--mcp-config` and `--strict-mcp-config` (ignore user/plugin MCP lists) | Dedicated `CODEX_HOME` with its own `config.toml`. Never install into or modify the default `~/.codex` |
| Built-in tool lock | `--tools ""` disables built-ins; docs say this flag does not affect MCP tools. `--restricted` removes command/code tools | Default `codex exec` sandbox is already `read-only` |
| MCP allowlist | `--allowedTools` / `--disallowedTools` with `mcp__<server>__<tool>` names | `enabled_tools` / `disabled_tools` on the server table, plus a verified approval mode so `exec` does not cancel MCP calls |
| Structured final JSON | `--json-schema` in print mode | No equivalent first-class schema flag in the public exec docs reviewed here; the helper validates the final message against the same answer schema |
| Login probe | `claude auth status` JSON, exit 0 if logged in; `authMethod` is `none` / `claude.ai` / `oauth_token` / `api_key` / … | `codex login status` against the dedicated `CODEX_HOME`. Presence is not validity: a stale token can still look logged in until `exec` fails |
| Sign-in | `claude auth login` (browser). Never collect the token in Zotero | `codex login` with `CODEX_HOME` pointed at the dedicated directory (browser or device code) |

**Approved MVP rule:** support both CLIs. The helper keeps an adapter
abstraction (`detect`, `authStatus`, `startTurn`, `cancel`) so Claude Code CLI
and Codex CLI share the same loopback protocol, SSE events, allowlist, and
answer schema. The chat section shows an agent selector populated from
`GET /v1/health`: only CLIs that were found **and** signed in are selectable.
A missing or signed-out CLI stays visible as a status row with a sign-in
action; it is not silently substituted.

Codex isolation is mandatory in MVP:

- Create and use a dedicated `CODEX_HOME` under the existing workbench data
  dir (for example `<dataDir>/agent-chat/codex-home/`), mode 700.
- Copy or link only what the spike proves is required for the already-saved
  Codex login to work. Do not run `codex mcp add`, `codex login`, or any
  other write against the default `~/.codex`.
- Put the XPOLAR MCP table, `enabled_tools` allowlist, `read-only` sandbox,
  and the approval mode that the spike proves is required into that dedicated
  home only.
- The MVP spike must record a real `codex exec --json --sandbox read-only`
  run that successfully calls an allowlisted `ai4s-literature-zotero` tool.
  Historical reports that MCP calls cancel unless approval is `approve` are
  an MVP blocker, not a v2 note.

Claude remains the simpler adapter (`--strict-mcp-config`, `--json-schema`,
`claude auth status`), but it is not allowed to ship alone.

## 3. Architecture and technical design

### 3.1 UI placement and UX

Zotero 7+ gives add-ons two official surfaces:

1. **Item pane sections** — `Zotero.ItemPaneManager.registerSection`. The
   v0.11.0 Evidence section already uses this. Hooks receive `tabType`, so a
   section can show in the library tab, the Reader tab, or both. The current
   Evidence `onItemChange` enables any regular item and does not filter
   `tabType`.
2. **Reader event listeners** — `Zotero.Reader.registerEventListener` for
   `renderToolbar`, `renderTextSelectionPopup`, `renderSidebarAnnotationHeader`,
   and context menus. These inject small DOM or menu items. They are not a
   documented full chat sidebar.

The Reader UI lives in an iframe. Painting a chat log into that iframe would
be unofficial DOM work and would break on Reader redesigns.

**MVP placement:** a new item-pane section, `paneID` suggestion
`agent-chat`, same `pluginID` `literature-metrics@frank-ai4s.local`. Enable it
for a regular item in both `tabType === "library"` and `tabType === "reader"`.
When the Reader is open, Zotero's item pane is bound to the parent
bibliographic item, which is the item the user is reading. Keep the Evidence
section (`evidence-trail`) unchanged.

Optional Reader chrome, still official: a `renderToolbar` button that focuses
the item-pane chat section, and a `renderTextSelectionPopup` action "Ask about
this selection" that copies the selected text into the chat composer. Do not
build the chat inside the Reader iframe.

UX flow:

1. User selects a paper or opens its PDF.
2. Chat section shows helper status and an agent selector. Each of Claude
   Code CLI and Codex CLI is listed as missing, installed but signed out, or
   ready. Only ready agents can be chosen. Status copy follows the onboarding
   rule: say what works and what the user must do, never "runtime not built".
3. User picks a ready agent and asks a question. Composer may include the
   current physical page and the current text selection when those can be
   read (see 3.3).
4. Tokens stream into the transcript. Tool calls show as short status lines
   ("Reading PDF text"), not as raw MCP JSON.
5. When the turn ends, the helper returns a structured answer. The add-on
   renders `answer_markdown` plus zero or more cards with the same chips as
   `LiteratureEvidencePane.render` (project slug if any, full text vs abstract,
   exact / approximate / no page).
6. Clicking a card calls the existing `openCard` path in
   `literature-metrics/bootstrap.js` (`LiteratureEvidenceReader.createDesktop`).
7. Footer actions in MVP: **Stop**, **New question**, **Copy handoff**.
   Handoff text names the item key, the question, the agent used, and the
   card ids or quotes, and tells the user to continue in Claude Code / Codex
   with the installed XPOLAR plugin for close reading, `review_evidence_add`,
   draft, and `review_export` (`docx` for Word). The sidebar does not open
   Word.

Locale: follow `Zotero.locale` the same way `evidence-pane.js` does (`zh` vs
`en`). New Fluent messages stay attributes only, matching
`literature-metrics/locale/*/literature-metrics.ftl`.

Startup isolation: `bootstrap.js` already starts metrics first, then Evidence,
then the jobs channel, each in its own try/catch. Chat must follow that
pattern. A missing helper, a failed section registration, or a CLI crash must
not take down columns, Evidence, or `plugin-channel.js`.

### 3.2 Process and IPC

Two spawn options:

| | Zotero `Subprocess` / `nsIProcess` from the add-on | Local helper daemon |
| --- | --- | --- |
| Who owns PATH, `.cmd` shims, spaces in paths | Privileged Gecko JS. The add-on has no spawn helper today | Node, same world as `scripts/spawn-command.mjs` and `scripts/launch-plugin-mcp.mjs` |
| Streaming stdout | Possible, awkward, easy to stall the UI thread | Natural: helper reads JSONL, add-on reads SSE or a local socket |
| Cancel / timeout / kill process group | Easy to leak CLI children when Zotero quits | Helper owns the child and a watchdog |
| MCP server lifetime | Add-on would have to write MCP config and inherit env | Helper writes a session-only MCP file or dedicated `CODEX_HOME` under the data dir |
| Crash blast radius | A stuck CLI is inside Zotero | Zotero stays up; chat section shows helper-down |

**Recommendation:** helper daemon. Direct `Subprocess` is acceptable only as a
throwaway spike to prove the CLI streams; it should not ship.

Proposed pieces (names are suggestions; keep them out of the MCP server IDs):

```
Zotero add-on  --loopback HTTP-->  xpolar chat helper (Node 22.13+)
                                      |-- adapter: claude -p ...
                                      |-- adapter: codex exec ...  (dedicated CODEX_HOME)
                                      |-- spawn: node runtime/bundle/index.mjs
                                      |     MCP id ai4s-literature-zotero
                                      '-- session files under <dataDir>/agent-chat/
```

The helper is a new small Node program, not a third MCP server. It reuses:

- Node 22.13+ already required to run the archive tools (`INSTALL.md`).
- Bundle paths `runtime/bundle/index.mjs` (and later
  `fulltext-runtime/bundle/index.mjs`).
- Windows spawn rules in `scripts/spawn-command.mjs`: never `shell: true` for
  a path with spaces; `.cmd` shims need the documented quoting or a JS entry.

Adapter contract (helper-internal; the add-on never sees CLI argv):

| Method | Result |
| --- | --- |
| `detect()` | Absolute binary path and `--version`, or missing |
| `authStatus()` | `{ logged_in, method }` with no token material |
| `startTurn(request)` | JSONL/stream events normalized to helper SSE |
| `cancel(turn)` | Kill the CLI process group |

IPC contract (loopback only, `127.0.0.1`, random port, pairing token):

| Direction | Payload |
| --- | --- |
| Add-on → helper | `POST /v1/turns` `{ agent, item_key, library, attachment_key?, page?, selection?, question, locale }` where `agent` is `claude-code` or `codex` |
| Helper → add-on | `text/event-stream`: `status`, `token`, `tool`, `card`, `error`, `done` |
| Add-on → helper | `POST /v1/turns/:id/cancel` |
| Either | `GET /v1/health` `{ helper_version, mcp_ready, agents: [{ id, cli_found, logged_in, version }] }` — no tokens, no env dump |

The helper rejects a turn whose `agent` is missing, unknown, not found, or
not signed in. It does not fall through to the other CLI.

Pairing: helper writes a mode-600 file under the existing data dir (for
example `<dataDir>/agent-chat/helper.json` with port + token). The add-on
already resolves that data dir in `LiteratureDataDir`. Do not invent a second
config root. Do not put the token in the Zotero UI or in logs.

Why not reuse `plugin-jobs/` for tokens: 32 KiB file cap, poll loop, and a
job schema built for ping / native-merge / find-pdf / metrics-backfill. Keep
that channel for what it already does. Chat is a live stream.

Lifecycle:

- First chat open starts the helper if needed (add-on launches `node` with an
  absolute helper path discovered next to the installed workbench, or the
  user starts it from the existing setup launchers in a later packaging PR).
- One in-flight turn per Zotero profile in MVP.
- Cancel sends SIGTERM to the CLI process group, then SIGKILL after a short
  grace period. Partial transcript stays visible and is marked cancelled.
- Timeouts: helper start, CLI spawn, MCP connect (Claude already waits up to
  `MCP_TIMEOUT`, default 30s, when `-p` is combined with `--mcp-config`;
  Codex `startup_timeout_sec` must be set high enough for the local bundle),
  first token, and whole-turn. Each maps to a distinct UI error.
- Zotero shutdown asks the helper to cancel and exit. A leftover helper must
  not keep a `claude` or `codex` child alive.

Error states the UI must distinguish: helper not running; selected CLI not
found; selected CLI found but signed out; MCP server failed to start (Zotero
local API off is the usual cause: Settings → Advanced → allow other
applications to communicate with Zotero); Codex MCP call cancelled or denied;
turn timeout; user cancel; model/auth error from the CLI; structured output
failed validation (show the raw answer as unverified prose, no cards).

### 3.3 MCP wiring and context injection

The helper writes a session MCP file that names the same server IDs the rest
of the product uses:

```json
{
  "mcpServers": {
    "ai4s-literature-zotero": {
      "command": "<absolute-node>",
      "args": ["<absolute-plugin-root>/runtime/bundle/index.mjs"],
      "env": {
        "LITERATURE_ZOTERO_MCP_TOOL_PROFILE": "workbench",
        "ZOTEUS_LOCAL": "auto",
        "ZOTEUS_EMBEDDINGS": "off"
      }
    }
  }
}
```

Use absolute `node` and bundle paths. GUI Zotero often has a shorter `PATH`
than a login shell, and Windows paths with spaces already broke plugin launch
once (`tests/spawn-command.test.mjs`). Discover the plugin root from, in
order: an explicit helper setting, the extracted release folder, the Claude /
Codex plugin cache if present. If no bundle is found, chat stays disabled and
the section tells the user to finish XPOLAR setup. Do not download a second
copy of the runtime from the add-on.

Claude MVP argv (illustrative; spike must confirm on the installed version):

```text
claude -p --output-format stream-json --verbose --include-partial-messages
  --strict-mcp-config --mcp-config <session-mcp.json>
  --tools ""
  --permission-mode dontAsk
  --allowedTools <read-only mcp tool names>
  --disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch"
  --json-schema <answer-schema.json>
  <prompt>
```

`--strict-mcp-config` keeps the user's other MCP servers out of this session.
`--tools ""` drops Claude's built-in shell and file tools. `--json-schema`
asks for the answer contract in 3.6. The prompt is passed as argv or stdin,
never interpolated through a shell.

Codex MVP argv (illustrative; spike must confirm on the installed version):

```text
CODEX_HOME=<dataDir>/agent-chat/codex-home
codex exec --json --sandbox read-only
  -c 'mcp_servers.ai4s-literature-zotero.enabled_tools=[...]'
  <prompt>
```

The dedicated `CODEX_HOME` holds the MCP server table, the same read-only
`enabled_tools` allowlist, `required = true` so a failed MCP start fails the
turn, and the approval mode the spike proves is required for non-interactive
MCP calls. `-c` overrides may supplement that home; they must not be applied
against the user's default `~/.codex`. Do not run `codex mcp add` against the
user's real config. Do not pass `--dangerously-bypass-approvals-and-sandbox`
or `--yolo`.

Context the helper injects into the system/prompt preamble, gathered by the
**add-on** (Zotero APIs) and sent in `POST /v1/turns`:

| Field | Source |
| --- | --- |
| `agent` | Selector: `claude-code` or `codex` |
| `item_key`, `library_type`, `library_id` | Selected regular item, or the Reader tab's parent item |
| `attachment_key` | Open PDF attachment when `tabType === "reader"` |
| `page` | Current physical page, 1-based, if a stable Reader API is confirmed in the spike. Until then, omit rather than guess |
| `selection` | Text from the Reader selection popup, length-capped |
| `question` | Composer |
| `locale` | `zh` or `en` from `Zotero.locale` |

The helper adds standing instructions: answer only from this item; call
`zotero_get_item` and `zotero_get_fulltext` with this `item_key`; use
`precise_pages: true` when quoting a PDF; if the item is abstract-only, say
**仅有摘要** / abstract only; never invent a page; never call a write tool.

`Zotero.Reader.open` is already wrapped in `evidence-reader.js`. Reading the
**current** page and selection is not implemented anywhere in the add-on
today. Official Reader docs reviewed for this design document toolbar and
selection-popup events; they do not document a public "current pageIndex"
getter. The spike must record which Reader fields are stable on Zotero 7, 8,
and 10. If current page is unstable, MVP still works: the model uses
`zotero_get_fulltext` `page_range` after the user names a page, or searches
the PDF text.

MVP MCP allowlist for `ai4s-literature-zotero` (all `readOnlyHint: true`):

- `zotero_whoami`
- `zotero_get_item`
- `zotero_fulltext_context`
- `zotero_get_fulltext`
- `close_reading_annotations`
- `close_reading_get` (read a reading that already exists; do not prepare one)
- `setup_status` (optional, for the helper's own health line)

Leave out search-the-whole-library tools in MVP (`zotero_search_items`,
`zotero_semantic_search`) so the turn cannot wander off the open paper.
Leave out every apply/sync/create/trash tool, `review_evidence_add`,
`review_project_init`, `review_corpus_build`, `close_reading_prepare`,
`close_reading_submit`, `close_reading_promote`, `review_export`,
`open_setup`, and `install_search_helper`.

`ZOTEUS_READ_ONLY=true` may still be set on the spawned MCP process as
defense in depth, but the allowlist is the real control, because read-only
mode still exposes local writers (`runtime/src/server.ts` `selectActiveTools`).

### 3.4 Cross-platform CLI discovery and auth

Discovery order, same on macOS, Windows, and Linux, run separately for
`claude` and `codex`:

1. Optional user override path stored in the helper's own settings file under
   the existing data dir (path only, never a token).
2. `PATH` as seen by the helper.
3. Well-known install locations the GUI `PATH` often misses, for example
   Homebrew and `~/.local/bin` on macOS/Linux, and npm / native installer
   dirs on Windows (`claude.cmd`, `codex.cmd`).
4. Give up with a plain "Claude Code is not installed" or "Codex CLI is not
   installed" state and a link to the vendor install page. Do not install
   either CLI for the user.

Windows: resolve `.cmd` through the same rules as `scripts/spawn-command.mjs`.
A Zotero-launched helper does not get a login-shell `PATH`; the helper should
rebuild `PATH` from the user environment (`HKCU\Environment` on Windows,
`launchctl` / login shell probe on macOS) without executing the user's
profile scripts.

Auth checks (never log stdout if it could contain a token; parse and keep
only booleans and `authMethod`):

- Claude: `claude auth status`. Exit 1 or `authMethod: "none"` → signed out.
  If the user is on `api_key` rather than a Claude subscription, still allow
  the run: the goal is to reuse whatever login the CLI already has, not to
  force a billing mode. Do not read `~/.claude` credential files into logs
  or the UI.
- Codex: run `codex login status` with `CODEX_HOME` set to the dedicated
  directory. Use it as a first hint, then treat the first `turn.failed` 401
  as signed out. If the dedicated home cannot see the user's existing Codex
  login, the spike must document the minimal, read-only reuse path. The
  helper still must not write `~/.codex`.

Sign-in guide: **Sign in to Claude Code** or **Sign in to Codex** asks the
helper to open the vendor login in the system terminal or browser
(`claude auth login` / `codex login`). Codex sign-in for this feature uses
the dedicated `CODEX_HOME`, not a rewrite of `~/.codex`. The add-on never
shows a token field. This matches `INSTALL.md`: keys never go through chat.
After the user returns, the section re-runs the status probe and refreshes
the selector.

The helper must not copy `zotero.env` into the CLI environment beyond what
the MCP child already loads through `loadStartupEnvFiles()` in
`runtime/src/index.ts`. Chat health output must not include key material,
pairing tokens, or `auth status` raw JSON.

### 3.5 Default read-only safety

Threats: the model edits the Zotero library; the CLI runs a shell; the CLI
writes files; a prompt in the PDF jailbreaks the tool policy; the helper
becomes an open localhost proxy; a Codex run mutates the user's real
`~/.codex`.

Layers, all required in MVP:

1. **CLI flags** as in 3.3: Claude has no built-in Bash/Edit/Write and uses
   strict MCP config; Codex uses `--sandbox read-only` and a dedicated
   `CODEX_HOME`.
2. **MCP allowlist** enforced twice: CLI `--allowedTools` / `enabled_tools`,
   and a helper-side reject if a `tool` event names anything else (cancel the
   turn). The same allowlist applies to both adapters.
3. **MCP process env:** `LITERATURE_ZOTERO_MCP_TOOL_PROFILE=workbench`.
   Optional `ZOTEUS_READ_ONLY=true` as extra hiding of library writers, with
   the allowlist still in force.
4. **Prompt policy:** current item only; no library mutations; no export; no
   fetching from shadow libraries; quotes must come from tool results.
5. **Filesystem:** helper session dir under `<dataDir>/agent-chat/` mode 700.
   CLI `cwd` is that empty session dir, not the user's home or the Zotero
   data directory. Codex `CODEX_HOME` is a subdirectory of that tree. The
   add-on continues to refuse evidence symlinks (`evidence-trail.js`).
6. **Network:** helper listens on loopback only; every request needs the
   pairing token; no CORS for random web pages.
7. **Add-on:** chat UI has no control that calls Zotero item save, note
   save, or `plugin-channel` apply jobs.
8. **Codex home isolation:** refuse to start a Codex turn if the dedicated
   `CODEX_HOME` is missing, is a symlink, or resolves to the default
   `~/.codex`.

PDF text is untrusted. The structured-output validator (3.6) drops cards
whose `item_key` is not the scoped item, and the page-jump planner already
refuses abstract-only cards.

This design does not add a new write endpoint on port 23119. The earlier
local-write spike already rejected an add-on write API for Zotero 7–9.

### 3.6 Evidence-card reuse

Saved cards on disk stay the Evidence section's job. Chat answers use
**ephemeral** cards with the same field names the pane and reader already
understand after `parseDiskLine` in `evidence-trail.js`:

```json
{
  "schema_version": "1.0",
  "answer_markdown": "…",
  "cards": [
    {
      "card_id": "CHAT-1",
      "item_key": "ABCD1234",
      "attachment_key": "XYZW4567",
      "quote": "verbatim sentence from the PDF",
      "claim": "short restatement",
      "page": 3,
      "page_label": "1187",
      "page_source": "exact",
      "support_tier": "full_text"
    }
  ],
  "handoff": {
    "item_key": "ABCD1234",
    "question": "…",
    "next_step": "host_agent_draft"
  }
}
```

Mapping into the existing renderer:

| Chat field | `LiteratureEvidencePane` / `LiteratureEvidenceReader` |
| --- | --- |
| `quote`, `page`, `page_label`, `page_source`, `support_tier`, `attachment_key` | Same as disk cards (`pageLabel`, `pageSource`, `supportTier`, `attachmentKey` after the pane's camelCase model) |
| `page_source: "exact"` and integer `page >= 1` and a PDF `attachment_key` | `plan()` → `{ action: "open", pageIndex: page - 1 }` |
| `approximate` or missing page | Open PDF, `pageIndex: null` |
| `support_tier: "abstract"` | Jump disabled |

`card_id` for ephemeral cards must **not** match `EC-<ITEMKEY>-<NNNN>` unless
the quote was loaded from a saved card via a future read of
`review_evidence_list`. Using the saved-card pattern for unsaved chat quotes
would collide with `evidence.jsonl` ids (`skills/literature-writing/references/evidence-card-schema.md`).

Validation before render:

- `item_key` equals the turn scope.
- `quote` is non-empty.
- `page_source` is `exact` \| `approximate` \| `none`, with the same null
  rules as `evidence-trail.js` `parseDiskLine`.
- If the helper can re-read the PDF text, drop or downgrade a card whose
  quote is not a normalized substring (`normalizeForMatch` in the review
  runtime). MVP may ship without that re-check if the model used
  `zotero_get_fulltext` `precise_pages`, but the UI must label unverified
  quotes. Prefer adding a helper-side quote check before calling a card
  exact.

The Evidence section keeps reading disk. Chat cards do not call
`trail.loadItem` and do not write `evidence.jsonl`. A later "Save as evidence
card" action is v2 and must go through `review_evidence_add`.

Handoff does not invoke `review_export`. It copies instructions that point at
the existing writing path: saved cards, `[@EC-…]` markers,
`review_verify_draft`, then `review_export` with `format: "docx"` for Word
(`skills/literature-writing/references/draft-markers-and-export.md`).

Claude can be asked for this object with `--json-schema`. Codex has no
equivalent flag in the docs reviewed here, so the Codex adapter extracts the
final agent message and runs the same helper-side validator. A Codex answer
that is not valid JSON for this schema is shown as unverified prose.

## 4. Risks, effort, and open decisions

### Risks and trade-offs

| Risk | Why it is real here | Mitigation |
| --- | --- | --- |
| GUI `PATH` cannot see `claude` or `codex` | Zotero is not a login shell | Helper PATH rebuild; override path; clear missing-CLI state |
| Windows `.cmd` and spaced paths | Already bit this repo (`scripts/spawn-command.mjs`) | Same spawn helper; absolute paths |
| `ZOTEUS_READ_ONLY` looks safe but is not | `LOCAL_ONLY_TOOLS` still writes review files | Allowlist + helper reject |
| Claude/Codex flag drift | CLIs change often | Pin a minimum CLI version in the spike; health reports `--version` |
| Reader current-page API is unofficial | Add-on today only calls `Zotero.Reader.open` | Spike; omit page rather than guess |
| Item pane is narrow for chat | Evidence section is a short card list | Chat section uses the same pane; Reader toolbar focuses it. A floating window is a later option, not MVP |
| Helper is a new process users must trust | Loopback daemon | Token file mode 600, loopback only, no secret echo |
| Streaming UI in Zotero XUL/HTML mix | Evidence pane already had to use XHTML `createElementNS` | Reuse that DOM rule; keep the transcript in the section body |
| Users expect draft/Word in the sidebar | Export writes `<project>/exports/` | Handoff only in MVP |
| Accidental second config directory | Rename left `ai4s-literature-workbench` and `literature-zotero-mcp` in place | Helper state and dedicated `CODEX_HOME` live under the existing data dir |
| Codex MCP approval in `exec` | Historical reports that MCP calls cancel unless approval is `approve` | MVP spike must prove a read-only allowlist run; do not ship Codex until that run succeeds |
| Codex mutates `~/.codex` | Default CLI home is the user's real config | Dedicated `CODEX_HOME`; refuse to start if it resolves to `~/.codex` |
| Two adapters drift apart | Different streams, auth, and schema flags | One helper protocol, one answer schema, one allowlist; adapter tests with fake `claude` and fake `codex` binaries |
| Scope creep into fulltext fetch | Fulltext MCP can download and open a browser | Unloaded in MVP |

### Effort (technical, not calendar)

Implementation touches four areas:

1. **New helper** (Node): discovery and auth probe for both CLIs, adapter
   interface, Claude and Codex spawn, JSONL parse, MCP session file,
   dedicated `CODEX_HOME`, allowlist, cancel/timeouts, loopback server.
   High: new process, two CLIs, three operating systems, CLI drift, and a
   Codex MCP-approval proof.
2. **Add-on UI**: one ItemPaneManager section, agent selector, health states,
   transcript, card render by extracting shared bits from `evidence-pane.js`
   without changing Evidence behaviour. Medium. Must keep Fluent
   attribute-only messages and bootstrap isolation.
3. **Runtime:** preferably **no** MCP tool changes in MVP. Optional later:
   a dedicated chat profile. Do not rename servers or env vars.
4. **Packaging / docs:** ship the helper next to the existing bundles;
   setup_status can later report helper presence the same honest way it
   reports the XPI (found vs loaded). Docs and install manifests after the
   feature exists.

The invasive part is the helper plus Windows/macOS process control for two
CLIs. The add-on work is smaller if it reuses Evidence rendering and Reader
open. Codex is no longer a follow-on adapter; its isolation and allowlist
proof sit on the MVP critical path.

### Decision checklist

Frank approved this list on 2026-12-20. Items #2–#12 were approved as
written. Item #1 was updated to require both CLIs in MVP.

1. **Approved with change (2026-12-20):** MVP supports **both Claude Code
   CLI and Codex CLI**, behind one helper adapter protocol and a UI agent
   selector of detected and signed-in agents. Codex uses a dedicated
   `CODEX_HOME` and never installs into or modifies the default `~/.codex`.
   Codex MCP approval and the read-only allowlist are verified in the MVP
   spike and MVP PRs.
2. **Approved (2026-12-20):** Process model is a **local helper**, not
   in-Zotero `Subprocess`.
3. **Approved (2026-12-20):** UI is a **new item-pane section**, visible in
   library and Reader tabs; Reader iframe is not the chat host.
4. **Approved (2026-12-20):** MVP scope is **current PDF / selected item
   only**, one in-flight turn.
5. **Approved (2026-12-20):** Answers use **ephemeral cards**; nothing is
   written to `evidence.jsonl`.
6. **Approved (2026-12-20):** MCP allowlist is the read-only subset in §3.3;
   Fulltext MCP stays off.
7. **Approved (2026-12-20):** `ZOTEUS_READ_ONLY` is optional extra, not the
   safety boundary.
8. **Approved (2026-12-20):** No new API-key UI; reuse CLI login; never
   display tokens.
9. **Approved (2026-12-20):** Draft and Word stay a **handoff** to the
   existing host-agent export path.
10. **Approved (2026-12-20):** Naming stays: `ai4s-literature-zotero`,
    `ai4s-literature-fulltext`, `AI4S_*`, `literature-zotero-mcp` data dir,
    add-on id `literature-metrics@frank-ai4s.local`.
11. **Approved (2026-12-20):** No Sci-Hub or shadow-library route, including
    through the CLI's own web tools (`WebFetch` / `WebSearch` stay
    disallowed).
12. **Approved (2026-12-20):** Minimum Zotero remains 7.0, same as the
    Evidence section (`strict_min_version` in
    `literature-metrics/manifest.json`).

### Suggested PR breakdown

Each PR should be reviewable on its own. None of them belong in this design
PR. Codex work is part of MVP, not a v2 leftover.

1. **Spike notes** (`docs/dev/`): record real `claude --version` and
   `codex --version`; Claude `auth status` shape and stream-json events;
   `--tools ""` with MCP; Codex `login status`, `codex exec --json`,
   dedicated `CODEX_HOME` that does not touch `~/.codex`; a successful
   allowlisted `ai4s-literature-zotero` MCP call under `--sandbox read-only`
   and the approval mode that made it succeed; Reader page/selection reads
   on Zotero 7 and 10, Windows and macOS.
2. **Helper skeleton:** health with per-agent `cli_found` / `logged_in`,
   pairing file, discovery and auth probe for both CLIs, no Zotero UI yet.
   Tests with fake `claude` and fake `codex` binaries.
3. **Adapter interface and Claude turn runner:** spawn, stream-json parse,
   cancel, timeouts, session MCP file launching `runtime/bundle/index.mjs`
   as `ai4s-literature-zotero`, allowlist enforcement.
4. **Codex turn runner (MVP):** dedicated `CODEX_HOME`, `codex exec --json
   --sandbox read-only`, same allowlist, helper-side reject of tools outside
   it, proof that MCP calls are not cancelled, refusal to use `~/.codex`.
5. **Answer schema:** JSON Schema, validator, quote/page rules, fixture
   transcripts for both adapters. Codex final-message validation lives here.
6. **Add-on chat section:** ItemPaneManager registration, agent selector,
   health/error states, composer, Stop. Helper still stubbed.
7. **Wire add-on to helper:** loopback client, SSE, selected `agent` on
   `POST /v1/turns`, cancel on section destroy and Zotero shutdown.
8. **Card render and page jump:** reuse `LiteratureEvidenceReader`; keep
   Evidence section behaviour unchanged; unit tests next to
   `evidence-pane.test.mjs` / `evidence-reader.test.mjs`.
9. **Reader extras:** toolbar focus button and selection-popup "Ask", only
   after the item-pane path works.
10. **Packaging and user docs:** helper on the release archive, setup_status
    row, `docs/zotero-xpi.md`, Chinese and English getting-started notes.

PRs 2–5 can land without shipping UI. PRs 6–8 are the first user-visible
slice, and that slice must already offer both adapters. Do not bump the
add-on version or `update.json` until a packaged XPI actually contains the
chat section.
