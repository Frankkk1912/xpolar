import { denyReason } from '../allowlist.js';
import type { AdapterEvent } from './types.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function contentBlocks(message: unknown): Record<string, unknown>[] {
  const rec = asRecord(message);
  const content = rec?.content;
  if (!Array.isArray(content)) return [];
  return content.map(asRecord).filter((block): block is Record<string, unknown> => Boolean(block));
}

export function claudeEventsFromJson(value: unknown): AdapterEvent[] {
  const rec = asRecord(value);
  if (!rec) return [];
  const events: AdapterEvent[] = [];
  const type = typeof rec.type === 'string' ? rec.type : '';

  if (type === 'stream_event') {
    const event = asRecord(rec.event);
    const delta = asRecord(event?.delta);
    if (delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text) {
      events.push({ type: 'token', text: delta.text });
    }
  }

  if (type === 'assistant') {
    for (const block of contentBlocks(rec.message)) {
      if (block.type === 'tool_use' && typeof block.name === 'string') {
        events.push({ type: 'tool', name: block.name });
      }
    }
  }

  if (type === 'result') {
    const structured = rec.structured_output;
    const text = typeof rec.result === 'string' ? rec.result : structured ? JSON.stringify(structured) : '';
    if (rec.is_error === true) {
      events.push({
        type: 'error',
        code: 'cli_error',
        message: text || 'Claude Code returned an error',
      });
    } else {
      events.push({ type: 'final', text, structured });
    }
  }

  return events;
}

export function firstDisallowedClaudeTool(events: AdapterEvent[]): string | null {
  for (const event of events) {
    if (event.type !== 'tool') continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}
