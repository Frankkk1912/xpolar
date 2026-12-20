#!/usr/bin/env node
import { appendFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const logPath = process.env.FAKE_ARGV_LOG;
if (logPath) {
  appendFileSync(logPath, `${JSON.stringify({ argv: args, cwd: process.cwd(), env: { PATH: process.env.PATH } })}\n`);
}

if (args.includes('--version')) {
  process.stdout.write('2.1.200 (Claude Code)\n');
  process.exit(0);
}

if (args[0] === 'auth' && args[1] === 'status') {
  const loggedIn = process.env.FAKE_AUTH !== 'out';
  process.stdout.write(`${JSON.stringify({ loggedIn, authMethod: loggedIn ? 'claude.ai' : 'none' })}\n`);
  process.exit(loggedIn ? 0 : 1);
}

const mode = process.env.FAKE_MODE ?? 'ok';
const itemKey = process.env.FAKE_ITEM_KEY ?? 'ABCD1234';

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

if (mode === 'hang') {
  emit({ type: 'system', subtype: 'init' });
  setInterval(() => {}, 1_000);
} else if (mode === 'disallowed') {
  emit({ type: 'system', subtype: 'init' });
  emit({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'mcp__ai4s-literature-zotero__review_evidence_add' }] },
  });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'web') {
  emit({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'WebFetch' }] },
  });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'invalid') {
  emit({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'plain prose' } } });
  emit({ type: 'result', subtype: 'success', is_error: false, result: 'plain prose without json' });
  process.exit(0);
} else {
  const answer = {
    schema_version: '1.0',
    answer_markdown: 'The paper reports a measured effect.',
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
  emit({ type: 'system', subtype: 'init' });
  emit({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'The paper ' } } });
  emit({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'mcp__ai4s-literature-zotero__zotero_get_fulltext' }] },
  });
  emit({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'reports a measured effect.' } } });
  emit({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: JSON.stringify(answer),
    structured_output: answer,
  });
  if (process.env.FAKE_DONE_FILE) writeFileSync(process.env.FAKE_DONE_FILE, 'ok');
  process.exit(0);
}
