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
      geminiHome: process.env.GEMINI_CLI_HOME ?? null,
    })}\n`,
  );
}

if (args.includes('--version')) {
  process.stdout.write('0.40.0\n');
  process.exit(0);
}

const mode = process.env.FAKE_MODE ?? 'ok';
const itemKey = process.env.FAKE_ITEM_KEY ?? 'ABCD1234';

function emit(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

if (mode === 'hang') {
  emit({ type: 'init', session_id: 'g1', model: 'gemini' });
  setInterval(() => {}, 1_000);
} else if (mode === 'disallowed') {
  emit({ type: 'tool_use', tool_name: 'review_evidence_add', server: 'ai4s-literature-zotero' });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'web') {
  emit({ type: 'tool_use', tool_name: 'google_web_search' });
  setTimeout(() => process.exit(0), 5_000);
} else if (mode === 'invalid') {
  emit({ type: 'message', role: 'assistant', content: 'not structured json', delta: true });
  emit({ type: 'result', status: 'success' });
  process.exit(0);
} else if (mode === 'authfail') {
  emit({ type: 'error', severity: 'error', message: '401 unauthorized' });
  process.exit(1);
} else {
  const answer = {
    schema_version: '1.0',
    answer_markdown: 'Gemini found a quoted result.',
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
  emit({ type: 'init', session_id: 'g1', model: 'gemini' });
  emit({ type: 'tool_use', tool_name: 'zotero_get_item', server: 'ai4s-literature-zotero' });
  emit({ type: 'message', role: 'assistant', content: JSON.stringify(answer), delta: false });
  emit({ type: 'result', status: 'success' });
  if (process.env.FAKE_DONE_FILE) writeFileSync(process.env.FAKE_DONE_FILE, 'ok');
  process.exit(0);
}
