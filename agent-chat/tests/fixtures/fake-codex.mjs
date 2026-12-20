#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const logPath = process.env.FAKE_ARGV_LOG;
if (logPath) {
  appendFileSync(
    logPath,
    `${JSON.stringify({
      argv: args,
      cwd: process.cwd(),
      codexHome: process.env.CODEX_HOME ?? null,
    })}\n`,
  );
}

if (args.includes('--version')) {
  process.stdout.write('codex-cli 0.50.0\n');
  process.exit(0);
}

if (args[0] === 'login' && args[1] === 'status') {
  const loggedIn = process.env.FAKE_AUTH !== 'out';
  process.stdout.write(loggedIn ? 'Logged in\n' : 'Not logged in\n');
  process.exit(loggedIn ? 0 : 1);
}

const mode = process.env.FAKE_MODE ?? 'ok';
const itemKey = process.env.FAKE_ITEM_KEY ?? 'ABCD1234';

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

if (mode === 'hang') {
  emit({ type: 'thread.started', thread_id: 't1' });
  setInterval(() => {}, 1_000);
} else if (mode === 'disallowed') {
  emit({ type: 'thread.started', thread_id: 't1' });
  emit({
    type: 'item.started',
    item: { id: '1', type: 'mcp_tool_call', server: 'ai4s-literature-zotero', tool: 'review_evidence_add' },
  });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'web') {
  emit({ type: 'item.started', item: { id: '1', type: 'web_search', query: 'shadow library' } });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'invalid') {
  emit({ type: 'item.completed', item: { id: '2', type: 'agent_message', text: 'not structured json' } });
  emit({ type: 'turn.completed', usage: {} });
  process.exit(0);
} else if (mode === 'authfail') {
  emit({ type: 'turn.failed', error: { message: '401 unauthorized' } });
  process.exit(1);
} else {
  const answer = {
    schema_version: '1.0',
    answer_markdown: 'Codex found a quoted result.',
    cards: [
      {
        card_id: 'CHAT-1',
        item_key: itemKey,
        attachment_key: 'XYZW4567',
        quote: 'verbatim sentence from the PDF',
        claim: 'short restatement',
        page: 3,
        page_label: '1187',
        page_source: 'exact',
        support_tier: 'full_text',
      },
    ],
    handoff: { item_key: itemKey, question: 'What did they find?', next_step: 'host_agent_draft' },
  };
  emit({ type: 'thread.started', thread_id: 't1' });
  emit({ type: 'turn.started' });
  emit({
    type: 'item.started',
    item: { id: '1', type: 'mcp_tool_call', server: 'ai4s-literature-zotero', tool: 'zotero_get_item' },
  });
  emit({ type: 'item.completed', item: { id: '2', type: 'agent_message', text: JSON.stringify(answer) } });
  emit({ type: 'turn.completed', usage: {} });
  if (process.env.FAKE_DONE_FILE) writeFileSync(process.env.FAKE_DONE_FILE, 'ok');
  process.exit(0);
}
