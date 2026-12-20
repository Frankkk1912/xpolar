import { denyReason } from '../allowlist.js';
import type { AdapterEvent } from './types.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function geminiEventsFromJson(value: unknown): AdapterEvent[] {
  const rec = asRecord(value);
  if (!rec) return [];
  const events: AdapterEvent[] = [];
  const type = typeof rec.type === 'string' ? rec.type : '';

  if (type === 'init') {
    events.push({ type: 'status', message: 'init' });
  }

  if (type === 'message' && rec.role === 'assistant' && typeof rec.content === 'string' && rec.content) {
    events.push({ type: 'token', text: rec.content });
  }

  if (type === 'tool_use') {
    const name = typeof rec.tool_name === 'string' ? rec.tool_name : typeof rec.name === 'string' ? rec.name : '';
    const server = typeof rec.server === 'string' ? rec.server : typeof rec.server_name === 'string' ? rec.server_name : undefined;
    if (name) events.push({ type: 'tool', name, server });
  }

  if (type === 'error') {
    const severity = typeof rec.severity === 'string' ? rec.severity : 'error';
    const message = typeof rec.message === 'string' ? rec.message : 'Gemini CLI error';
    if (severity === 'error') {
      const unauthorized = /401|unauthor|not logged|sign(?:ed)? in|auth/i.test(message);
      events.push({ type: 'error', code: unauthorized ? 'signed_out' : 'cli_error', message });
    }
  }

  if (type === 'result') {
    const status = typeof rec.status === 'string' ? rec.status : 'success';
    const error = asRecord(rec.error);
    if (status === 'error') {
      const message = typeof error?.message === 'string' ? error.message : 'Gemini CLI returned an error';
      const unauthorized = /401|unauthor|not logged|sign(?:ed)? in|auth/i.test(message);
      events.push({ type: 'error', code: unauthorized ? 'signed_out' : 'cli_error', message });
    }
  }

  return events;
}

export function firstDisallowedGeminiTool(events: AdapterEvent[]): string | null {
  for (const event of events) {
    if (event.type !== 'tool') continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}
