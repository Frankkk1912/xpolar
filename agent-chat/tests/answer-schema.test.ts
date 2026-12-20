import { describe, expect, it } from 'vitest';
import { validateChatAnswer, validateChatAnswerText } from '../src/answer-schema.js';

const valid = {
  schema_version: '1.0',
  answer_markdown: 'Quoted finding.',
  cards: [
    {
      card_id: 'CHAT-1',
      item_key: 'ABCD1234',
      attachment_key: 'XYZW4567',
      quote: 'verbatim sentence from the PDF',
      claim: 'short restatement',
      page: 3,
      page_label: '1187',
      page_source: 'exact',
      support_tier: 'full_text',
    },
  ],
  handoff: { item_key: 'ABCD1234', question: 'What?', next_step: 'host_agent_draft' },
};

describe('chat answer schema', () => {
  it('accepts an ephemeral evidence-card answer for the scoped item', () => {
    const result = validateChatAnswer(valid, 'ABCD1234');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answer.cards[0]?.page).toBe(3);
    expect(result.answer.cards[0]?.quote_verified).toBe(false);
    expect(result.answer.cards[0]?.verification).toBe('schema_only');
  });

  it('drops cards for another item, saved EC ids, empty quotes, and illegal pages', () => {
    const result = validateChatAnswer(
      {
        ...valid,
        cards: [
          { ...valid.cards[0], item_key: 'OTHER123' },
          { ...valid.cards[0], card_id: 'EC-ABCD1234-0001' },
          { ...valid.cards[0], card_id: 'CHAT-2', quote: '   ' },
          { ...valid.cards[0], card_id: 'CHAT-3', page_source: 'exact', page: null },
          { ...valid.cards[0], card_id: 'CHAT-4', page_source: 'none', page: 2, page_label: '2' },
          valid.cards[0],
        ],
      },
      'ABCD1234',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.answer.cards).toHaveLength(1);
    expect(result.dropped_cards).toBe(5);
  });

  it('treats non-JSON Codex prose as unverified', () => {
    const result = validateChatAnswerText('The model wrote a paragraph.', 'ABCD1234');
    expect(result.ok).toBe(false);
  });

  it('extracts fenced JSON from a final Codex message', () => {
    const result = validateChatAnswerText('```json\n' + JSON.stringify(valid) + '\n```', 'ABCD1234');
    expect(result.ok).toBe(true);
  });
});
