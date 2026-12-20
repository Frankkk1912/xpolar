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
      grokHome: process.env.GROK_HOME ?? null,
      cursorConfig: process.env.CURSOR_CONFIG_DIR ?? null,
    })}\n`,
  );
}

if (args.includes('--version')) {
  process.stdout.write('grok 1.0.70\n');
  process.exit(0);
}

if (args.includes('--help')) {
  process.stdout.write('Usage: agent -p --single --output-format streaming-json\n');
  process.exit(0);
}

if (args[0] === 'whoami' || (args[0] === 'status' && args.includes('--format'))) {
  const loggedIn = process.env.FAKE_AUTH !== 'out';
  process.stdout.write(`${JSON.stringify({ isAuthenticated: loggedIn })}\n`);
  process.exit(0);
}

const mode = process.env.FAKE_MODE ?? 'ok';
const itemKey = process.env.FAKE_ITEM_KEY ?? 'ABCD1234';

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

if (mode === 'hang') {
  emit({ type: 'text', data: '' });
  setInterval(() => {}, 1_000);
} else if (mode === 'disallowed') {
  emit({ type: 'tool_call', toolName: 'review_evidence_add', server: 'ai4s-literature-zotero' });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'web') {
  emit({ type: 'tool_call', toolName: 'web_search' });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'invalid') {
  emit({ type: 'text', data: 'not structured json' });
  emit({ type: 'end', text: 'not structured json' });
  process.exit(0);
} else if (mode === 'authfail') {
  emit({ type: 'error', message: '401 unauthorized' });
  process.exit(1);
} else {
  const answer = {
    schema_version: '1.0',
    answer_markdown: 'Grok Build found a quoted result.',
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
  emit({ type: 'text', data: 'Grok Build found a quoted result.' });
  emit({ type: 'tool_call', toolName: 'zotero_get_fulltext', server: 'ai4s-literature-zotero' });
  emit({ type: 'end', text: JSON.stringify(answer), structuredOutput: answer });
  if (process.env.FAKE_DONE_FILE) writeFileSync(process.env.FAKE_DONE_FILE, 'ok');
  process.exit(0);
}
