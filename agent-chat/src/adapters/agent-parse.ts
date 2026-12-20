import { denyReason } from '../allowlist.js';
import { claudeEventsFromJson } from './claude-parse.js';
import type { AdapterEvent } from './types.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  const rec = asRecord(value);
  if (typeof rec?.text === 'string') return rec.text;
  if (typeof rec?.data === 'string') return rec.data;
  return '';
}

function cursorToolName(toolCall: Record<string, unknown> | null): { name: string; server?: string } | null {
  if (!toolCall) return null;
  const fn = asRecord(toolCall.function);
  if (typeof fn?.name === 'string' && fn.name) return { name: fn.name };
  for (const [key, value] of Object.entries(toolCall)) {
    const rec = asRecord(value);
    if (!rec) continue;
    const name = typeof rec.name === 'string' ? rec.name : typeof rec.tool === 'string' ? rec.tool : key;
    const server = typeof rec.server === 'string' ? rec.server : undefined;
    if (name) return { name, server };
  }
  return null;
}

export function grokEventsFromJson(value: unknown): AdapterEvent[] {
  const rec = asRecord(value);
  if (!rec) return [];
  const type = typeof rec.type === 'string' ? rec.type : '';
  const events: AdapterEvent[] = [];

  if (type === 'text') {
    const text = textOf(rec.data) || textOf(rec.text);
    if (text) events.push({ type: 'token', text });
  }

  if (type === 'tool_call') {
    const name = typeof rec.toolName === 'string' ? rec.toolName : typeof rec.tool === 'string' ? rec.tool : '';
    const server = typeof rec.server === 'string' ? rec.server : undefined;
    if (name) events.push({ type: 'tool', name, server });
  }

  if (type === 'end') {
    const structured = rec.structuredOutput ?? rec.structured_output;
    const text =
      (typeof rec.text === 'string' && rec.text) ||
      (structured ? JSON.stringify(structured) : '') ||
      textOf(rec.data);
    events.push({ type: 'final', text, structured });
  }

  if (type === 'error') {
    const message = typeof rec.message === 'string' ? rec.message : 'Grok Build turn failed';
    const unauthorized = /401|unauthor|not logged|sign in|not authenticated/i.test(message);
    events.push({ type: 'error', code: unauthorized ? 'signed_out' : 'cli_error', message });
  }

  if (type === 'result' || type === 'assistant' || type === 'stream_event') {
    events.push(...claudeEventsFromJson(value));
  }

  return events;
}

export function cursorEventsFromJson(value: unknown): AdapterEvent[] {
  const rec = asRecord(value);
  if (!rec) return [];
  const events: AdapterEvent[] = [];
  const type = typeof rec.type === 'string' ? rec.type : '';

  if (type === 'assistant') {
    const message = asRecord(rec.message);
    const content = message?.content;
    const partial = rec.timestamp_ms != null && rec.model_call_id == null;
    const skipDuplicate = rec.timestamp_ms != null && rec.model_call_id != null;
    if (!skipDuplicate && Array.isArray(content)) {
      for (const block of content) {
        const item = asRecord(block);
        if (item?.type === 'text' && typeof item.text === 'string' && item.text && (partial || rec.timestamp_ms == null)) {
          events.push({ type: 'token', text: item.text });
        }
        if (item?.type === 'tool_use' && typeof item.name === 'string') {
          events.push({ type: 'tool', name: item.name });
        }
      }
    }
  }

  if (type === 'tool_call' && (rec.subtype === 'started' || rec.subtype == null)) {
    const parsed = cursorToolName(asRecord(rec.tool_call));
    if (parsed) events.push({ type: 'tool', name: parsed.name, server: parsed.server });
  }

  if (type === 'result') {
    const structured = rec.structured_output ?? rec.structuredOutput;
    const text = typeof rec.result === 'string' ? rec.result : structured ? JSON.stringify(structured) : '';
    if (rec.is_error === true) {
      events.push({ type: 'error', code: 'cli_error', message: text || 'Cursor Agent returned an error' });
    } else {
      events.push({ type: 'final', text, structured });
    }
  }

  if (type === 'error') {
    const message = typeof rec.message === 'string' ? rec.message : 'Cursor Agent error';
    events.push({ type: 'error', code: 'cli_error', message });
  }

  return events;
}

export function firstDisallowedAgentTool(events: AdapterEvent[]): string | null {
  for (const event of events) {
    if (event.type !== 'tool') continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}
