import { z } from 'zod';

export const ANSWER_SCHEMA_VERSION = '1.0';

const ITEM_KEY = /^[A-Z0-9]{1,16}$/;
const ATTACHMENT_KEY = /^[A-Z0-9]{1,16}$/;
const SAVED_CARD_ID = /^EC-[A-Z0-9]+-\d{4}$/;
const CHAT_CARD_ID = /^CHAT-[A-Z0-9][A-Z0-9_-]{0,62}$/;

export const pageSourceSchema = z.enum(['exact', 'approximate', 'none']);
export const supportTierSchema = z.enum(['full_text', 'abstract']);

export const chatCardSchema = z
  .object({
    card_id: z.string().min(1),
    item_key: z.string().regex(ITEM_KEY),
    attachment_key: z.string().regex(ATTACHMENT_KEY).nullable().optional(),
    quote: z.string(),
    claim: z.string().optional().nullable(),
    page: z.number().int().nullable().optional(),
    page_label: z.string().nullable().optional(),
    page_source: pageSourceSchema,
    support_tier: supportTierSchema.optional(),
    quote_verified: z.boolean().optional(),
    verification: z.enum(['schema_only', 'unverified', 'quote_match']).optional(),
  })
  .strict();

export const chatAnswerSchema = z
  .object({
    schema_version: z.literal(ANSWER_SCHEMA_VERSION),
    answer_markdown: z.string(),
    cards: z.array(chatCardSchema),
    handoff: z
      .object({
        item_key: z.string().regex(ITEM_KEY),
        question: z.string(),
        next_step: z.literal('host_agent_draft'),
      })
      .strict()
      .optional(),
  })
  .strict();

export type ChatCard = z.infer<typeof chatCardSchema>;
export type ChatAnswer = z.infer<typeof chatAnswerSchema>;

export interface ValidatedAnswer {
  ok: true;
  answer: ChatAnswer;
  dropped_cards: number;
}

export interface InvalidAnswer {
  ok: false;
  reason: string;
  raw: string;
}

export const ANSWER_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['schema_version', 'answer_markdown', 'cards'],
  properties: {
    schema_version: { type: 'string', const: '1.0' },
    answer_markdown: { type: 'string' },
    cards: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['card_id', 'item_key', 'quote', 'page_source'],
        properties: {
          card_id: { type: 'string' },
          item_key: { type: 'string' },
          attachment_key: { type: ['string', 'null'] },
          quote: { type: 'string' },
          claim: { type: ['string', 'null'] },
          page: { type: ['integer', 'null'] },
          page_label: { type: ['string', 'null'] },
          page_source: { type: 'string', enum: ['exact', 'approximate', 'none'] },
          support_tier: { type: 'string', enum: ['full_text', 'abstract'] },
        },
      },
    },
    handoff: {
      type: 'object',
      additionalProperties: false,
      required: ['item_key', 'question', 'next_step'],
      properties: {
        item_key: { type: 'string' },
        question: { type: 'string' },
        next_step: { type: 'string', const: 'host_agent_draft' },
      },
    },
  },
} as const;

function pageLabel(value: string | null | undefined): string | null {
  if (value == null) return null;
  return value.trim() ? value : null;
}

function attachmentKey(value: string | null | undefined): string | null {
  if (value == null) return null;
  return ATTACHMENT_KEY.test(value) ? value : null;
}

export function extractJsonObject(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function cardPageRules(card: ChatCard): string | null {
  const page = card.page === undefined ? null : card.page;
  const label = pageLabel(card.page_label ?? null);
  if (page !== null && (!Number.isInteger(page) || page < 1)) return 'page must be a positive integer or null';
  if (card.page_source === 'none' && (page !== null || label !== null)) {
    return 'page_source none cannot carry a page or label';
  }
  if (card.page_source === 'exact' && (page === null || attachmentKey(card.attachment_key ?? null) === null)) {
    return 'page_source exact requires a physical page and PDF attachment_key';
  }
  return null;
}

export function validateChatAnswer(raw: unknown, scopeItemKey: string): ValidatedAnswer | InvalidAnswer {
  const parsed = chatAnswerSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: parsed.error.issues[0]?.message ?? 'answer failed schema validation', raw: stringifyRaw(raw) };
  }
  if (!/\S/.test(parsed.data.answer_markdown)) {
    return { ok: false, reason: 'answer_markdown is empty', raw: stringifyRaw(raw) };
  }
  const kept: ChatCard[] = [];
  let dropped = 0;
  for (const card of parsed.data.cards) {
    if (card.item_key !== scopeItemKey) {
      dropped += 1;
      continue;
    }
    if (!CHAT_CARD_ID.test(card.card_id) || SAVED_CARD_ID.test(card.card_id)) {
      dropped += 1;
      continue;
    }
    if (!/\S/.test(card.quote)) {
      dropped += 1;
      continue;
    }
    if (cardPageRules(card)) {
      dropped += 1;
      continue;
    }
    kept.push({
      ...card,
      attachment_key: attachmentKey(card.attachment_key ?? null),
      page: card.page ?? null,
      page_label: pageLabel(card.page_label ?? null),
      claim: card.claim && /\S/.test(card.claim) ? card.claim : null,
      quote_verified: false,
      verification: 'schema_only',
    });
  }
  return {
    ok: true,
    dropped_cards: dropped,
    answer: {
      ...parsed.data,
      cards: kept,
      handoff: parsed.data.handoff ?? {
        item_key: scopeItemKey,
        question: '',
        next_step: 'host_agent_draft',
      },
    },
  };
}

export function validateChatAnswerText(text: string, scopeItemKey: string): ValidatedAnswer | InvalidAnswer {
  const extracted = extractJsonObject(text);
  if (extracted == null) {
    return { ok: false, reason: 'final message is not JSON for the chat answer schema', raw: text };
  }
  return validateChatAnswer(extracted, scopeItemKey);
}

function stringifyRaw(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  try {
    return JSON.stringify(raw);
  } catch {
    return String(raw);
  }
}
