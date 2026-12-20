import { describe, expect, it } from 'vitest';
import { cursorEventsFromJson, firstDisallowedAgentTool, grokEventsFromJson } from '../src/adapters/agent-parse.js';
import { firstDisallowedGeminiTool, geminiEventsFromJson } from '../src/adapters/gemini-parse.js';
import { buildCursorTurnArgs, buildGrokTurnArgs, flavorFromHelp, parseWhoami } from '../src/adapters/agent.js';
import { buildGeminiTurnArgs } from '../src/adapters/gemini.js';
import { splitJsonl, parseJsonLine } from '../src/adapters/jsonl.js';

describe('agent and gemini stream parsing', () => {
  it('parses Grok streaming-json tokens, tools, structured end, and errors', () => {
    expect(grokEventsFromJson({ type: 'text', data: 'Hello' })).toEqual([{ type: 'token', text: 'Hello' }]);
    expect(grokEventsFromJson({ type: 'tool_call', toolName: 'zotero_get_item', server: 'ai4s-literature-zotero' })).toEqual([
      { type: 'tool', name: 'zotero_get_item', server: 'ai4s-literature-zotero' },
    ]);
    expect(grokEventsFromJson({ type: 'tool_call', toolName: 'search_tool', rawInput: { query: 'zotero' } })).toEqual([]);
    expect(
      grokEventsFromJson({
        type: 'tool_call',
        toolName: 'use_tool',
        rawInput: { tool_name: 'ai4s-literature-zotero__zotero_get_fulltext', tool_input: { item_key: 'ABCD1234' } },
      }),
    ).toEqual([{ type: 'tool', name: 'zotero_get_fulltext', server: 'ai4s-literature-zotero' }]);
    expect(firstDisallowedAgentTool(grokEventsFromJson({ type: 'tool_call', toolName: 'search_tool' }))).toBeNull();
    expect(
      firstDisallowedAgentTool(
        grokEventsFromJson({
          type: 'tool_call',
          toolName: 'use_tool',
          rawInput: { tool_name: 'ai4s-literature-zotero__zotero_get_item' },
        }),
      ),
    ).toBeNull();
    expect(
      firstDisallowedAgentTool(
        grokEventsFromJson({
          type: 'tool_call',
          toolName: 'use_tool',
          rawInput: { tool_name: 'ai4s-literature-zotero__review_evidence_add' },
        }),
      ),
    ).toMatch(/allowlist/);
    expect(grokEventsFromJson({ type: 'tool_call', toolName: 'use_tool', rawInput: { file: '/tmp/mcp-call.json' } })).toEqual([
      { type: 'tool', name: 'use_tool' },
    ]);
    const answer = { schema_version: '1.0', answer_markdown: 'ok', cards: [] };
    expect(grokEventsFromJson({ type: 'end', text: JSON.stringify(answer), structuredOutput: answer })).toEqual([
      { type: 'final', text: JSON.stringify(answer), structured: answer },
    ]);
    expect(grokEventsFromJson({ type: 'error', message: '401 unauthorized' })[0]).toMatchObject({
      type: 'error',
      code: 'signed_out',
    });
  });

  it('parses Cursor stream-json partial tokens and skips duplicate flushes', () => {
    expect(
      cursorEventsFromJson({
        type: 'assistant',
        timestamp_ms: 1,
        message: { content: [{ type: 'text', text: 'Hi' }] },
      }),
    ).toEqual([{ type: 'token', text: 'Hi' }]);
    expect(
      cursorEventsFromJson({
        type: 'assistant',
        timestamp_ms: 2,
        model_call_id: 'call',
        message: { content: [{ type: 'text', text: 'Hi' }] },
      }),
    ).toEqual([]);
    expect(
      cursorEventsFromJson({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Hi' }] },
      }),
    ).toEqual([]);
    expect(
      cursorEventsFromJson({
        type: 'tool_call',
        subtype: 'started',
        tool_call: { function: { name: 'mcp__ai4s-literature-zotero__zotero_get_fulltext' } },
      }),
    ).toEqual([{ type: 'tool', name: 'mcp__ai4s-literature-zotero__zotero_get_fulltext', server: undefined }]);
    expect(
      cursorEventsFromJson({
        type: 'tool_call',
        subtype: 'started',
        tool_call: {
          mcpToolCall: {
            args: {
              toolName: 'zotero_get_fulltext',
              providerIdentifier: 'ai4s-literature-zotero',
              args: { item_key: 'ABCD1234' },
            },
          },
        },
      }),
    ).toEqual([{ type: 'tool', name: 'zotero_get_fulltext', server: 'ai4s-literature-zotero' }]);
    expect(
      firstDisallowedAgentTool(
        cursorEventsFromJson({
          type: 'tool_call',
          subtype: 'started',
          tool_call: {
            mcpToolCall: {
              args: { toolName: 'zotero_get_item', providerIdentifier: 'ai4s-literature-zotero' },
            },
          },
        }),
      ),
    ).toBeNull();
    expect(cursorEventsFromJson({ type: 'result', is_error: false, result: '{"ok":true}' })).toEqual([
      { type: 'final', text: '{"ok":true}', structured: undefined },
    ]);
  });

  it('parses Gemini stream-json messages, tools, and fatal errors', () => {
    expect(geminiEventsFromJson({ type: 'message', role: 'assistant', content: 'Quote', delta: true })).toEqual([
      { type: 'token', text: 'Quote' },
    ]);
    expect(geminiEventsFromJson({ type: 'tool_use', tool_name: 'zotero_get_fulltext', server: 'ai4s-literature-zotero' })).toEqual([
      { type: 'tool', name: 'zotero_get_fulltext', server: 'ai4s-literature-zotero' },
    ]);
    expect(geminiEventsFromJson({ type: 'error', severity: 'warning', message: 'slow' })).toEqual([]);
    expect(geminiEventsFromJson({ type: 'result', status: 'error', error: { message: 'not signed in' } })[0]).toMatchObject({
      type: 'error',
      code: 'signed_out',
    });
  });

  it('rejects tools outside the read-only allowlist', () => {
    expect(firstDisallowedAgentTool([{ type: 'tool', name: 'web_search' }])).toMatch(/disabled|allowlist/);
    expect(firstDisallowedGeminiTool([{ type: 'tool', name: 'google_web_search' }])).toMatch(/disabled/);
    expect(firstDisallowedGeminiTool([{ type: 'tool', name: 'zotero_get_item', server: 'ai4s-literature-zotero' }])).toBeNull();
  });

  it('builds non-interactive argv and detects CLI flavor from help text', () => {
    expect(flavorFromHelp('agent -p --single --output-format streaming-json')).toBe('grok');
    expect(flavorFromHelp('cursor-agent --print --output-format stream-json')).toBe('cursor');
    const grok = buildGrokTurnArgs({ prompt: 'Q', sessionDir: '/tmp/session', schemaJson: '{"type":"object"}' });
    expect(grok).toContain('streaming-json');
    expect(grok).toContain('--json-schema');
    expect(grok).toContain('--always-approve');
    expect(grok.join(' ')).not.toContain('--yolo');
    const cursor = buildCursorTurnArgs({ prompt: 'Q', sessionDir: '/tmp/session' });
    expect(cursor).toContain('stream-json');
    expect(cursor).toContain('--approve-mcps');
    expect(cursor).not.toContain('--force');
    const gemini = buildGeminiTurnArgs('Q');
    expect(gemini).toContain('stream-json');
    expect(gemini).toContain('ai4s-literature-zotero');
    expect(gemini).toContain('--approval-mode');
    expect(parseWhoami('{"isAuthenticated":true}')).toEqual({ logged_in: true, method: 'login' });
    expect(parseWhoami('Not authenticated')).toEqual({ logged_in: false, method: 'none' });
    expect(parseWhoami('Logged in as user')).toEqual({ logged_in: true, method: 'login' });
  });

  it('splits JSONL across chunk boundaries and ignores non-JSON lines', () => {
    const split = splitJsonl('{"type":"text"}\n{"type":"end"');
    expect(split.lines).toEqual(['{"type":"text"}']);
    expect(split.rest).toBe('{"type":"end"');
    expect(parseJsonLine('not json')).toBeNull();
  });
});
