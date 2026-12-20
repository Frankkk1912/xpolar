import { z } from 'zod';
import type { AgentId } from './discovery.js';
import type { TurnContext } from './prompt.js';

const ITEM_KEY = /^[A-Z0-9]{1,16}$/;

const librarySchema = z
  .object({
    type: z.enum(['user', 'group']).optional(),
    id: z.number().int().optional(),
  })
  .optional();

export const turnRequestSchema = z
  .object({
    agent: z.string(),
    item_key: z.string().regex(ITEM_KEY),
    title: z.string().max(500).optional(),
    library: librarySchema,
    library_type: z.enum(['user', 'group']).optional(),
    library_id: z.number().int().optional(),
    attachment_key: z.string().regex(ITEM_KEY).optional(),
    pdf_path: z.string().max(4_096).optional(),
    page: z.number().int().positive().optional(),
    selection: z.string().max(8_000).optional(),
    question: z.string().min(1).max(8_000).optional(),
    prompt: z.string().min(1).max(8_000).optional(),
    locale: z.enum(['zh', 'en']).optional(),
  })
  .strict();

export function normalizeAgentId(raw: string): AgentId | null {
  const value = raw.trim().toLowerCase();
  if (value === 'claude' || value === 'claude-code') return 'claude';
  if (value === 'codex') return 'codex';
  if (value === 'agent' || value === 'grok' || value === 'grok-build' || value === 'cursor' || value === 'cursor-agent') {
    return 'agent';
  }
  if (value === 'gemini' || value === 'gemini-cli') return 'gemini';
  return null;
}

export function parseTurnRequest(body: unknown): { ok: true; context: TurnContext } | { ok: false; error: string } {
  const parsed = turnRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid turn request' };
  }
  const agent = normalizeAgentId(parsed.data.agent);
  if (!agent) return { ok: false, error: 'agent must be claude, codex, agent, or gemini' };
  const question = parsed.data.question ?? parsed.data.prompt;
  if (!question) return { ok: false, error: 'question is required' };
  return {
    ok: true,
    context: {
      agent,
      item_key: parsed.data.item_key,
      title: parsed.data.title,
      library_type: parsed.data.library_type ?? parsed.data.library?.type,
      library_id: parsed.data.library_id ?? parsed.data.library?.id,
      attachment_key: parsed.data.attachment_key,
      pdf_path: parsed.data.pdf_path,
      page: parsed.data.page,
      selection: parsed.data.selection,
      question,
      locale: parsed.data.locale ?? 'en',
    },
  };
}
