import { denyReason } from '../allowlist.js';
import type { AdapterEvent } from './types.js';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const BLOCKED_ITEM_TYPES = new Set(['command_execution', 'file_change', 'web_search', 'collab_tool_call']);

export function codexEventsFromJson(value: unknown): AdapterEvent[] {
  const rec = asRecord(value);
  if (!rec) return [];
  const events: AdapterEvent[] = [];
  const type = typeof rec.type === 'string' ? rec.type : '';
  const item = asRecord(rec.item);

  if (type === 'thread.started' || type === 'turn.started') {
    events.push({ type: 'status', message: type });
  }

  if (item && (type === 'item.started' || type === 'item.updated' || type === 'item.completed')) {
    const itemType = typeof item.type === 'string' ? item.type : '';
    if (BLOCKED_ITEM_TYPES.has(itemType)) {
      events.push({ type: 'tool', name: itemType });
    }
    if (itemType === 'mcp_tool_call') {
      const tool = typeof item.tool === 'string' ? item.tool : typeof item.name === 'string' ? item.name : '';
      const server = typeof item.server === 'string' ? item.server : undefined;
      if (tool) events.push({ type: 'tool', name: tool, server });
    }
    if (itemType === 'agent_message' && typeof item.text === 'string' && item.text) {
      if (type === 'item.updated' || type === 'item.completed') {
        events.push({ type: 'token', text: item.text });
      }
      if (type === 'item.completed') {
        events.push({ type: 'final', text: item.text });
      }
    }
  }

  if (type === 'turn.failed') {
    const error = asRecord(rec.error);
    const message = typeof error?.message === 'string' ? error.message : typeof rec.message === 'string' ? rec.message : 'Codex turn failed';
    const unauthorized = /401|unauthor|not logged|sign in/i.test(message);
    events.push({ type: 'error', code: unauthorized ? 'signed_out' : 'cli_error', message });
  }

  if (type === 'error') {
    const message = typeof rec.message === 'string' ? rec.message : 'Codex error';
    events.push({ type: 'error', code: 'cli_error', message });
  }

  return events;
}

export function firstDisallowedCodexTool(events: AdapterEvent[]): string | null {
  for (const event of events) {
    if (event.type !== 'tool') continue;
    const reason = denyReason(event.name, event.server);
    if (reason) return reason;
  }
  return null;
}
