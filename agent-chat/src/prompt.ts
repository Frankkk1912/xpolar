export interface TurnContext {
  agent: 'claude' | 'codex' | 'agent' | 'gemini';
  item_key: string;
  title?: string;
  library_type?: 'user' | 'group';
  library_id?: number;
  attachment_key?: string;
  pdf_path?: string;
  page?: number;
  selection?: string;
  question: string;
  locale: 'zh' | 'en';
}

const SELECTION_CAP = 4_000;
const QUESTION_CAP = 8_000;

export function capText(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

export function buildTurnPrompt(ctx: TurnContext): string {
  const zh = ctx.locale === 'zh';
  const lines = [
    zh
      ? '你是 XPOLAR 的只读文献助手。只根据当前这一篇文献回答，不要改图书馆，不要导出，不要访问 Sci-Hub 或其他影子图书馆。'
      : 'You are the XPOLAR read-only literature assistant. Answer only from the current item. Do not mutate the library, export files, or fetch from Sci-Hub or any other shadow library.',
    zh
      ? '先调用 zotero_get_item 和 zotero_get_fulltext（precise_pages: true）。只能使用允许的只读 MCP 工具。'
      : 'Call zotero_get_item and zotero_get_fulltext with precise_pages: true. Use only the allowlisted read-only MCP tools.',
    zh
      ? '如果只有摘要，明确说「仅有摘要」。不要编造页码。引语必须来自工具结果。'
      : 'If the item is abstract-only, say "abstract only". Never invent a page. Quotes must come from tool results.',
    zh
      ? '最后只输出一个 JSON 对象，字段为 schema_version、answer_markdown、cards、handoff。卡片 card_id 使用 CHAT- 前缀，不要使用 EC- 保存卡编号。'
      : 'Finally output only one JSON object with schema_version, answer_markdown, cards, and handoff. Use CHAT- card ids, never saved EC- ids.',
    '',
    `item_key: ${ctx.item_key}`,
  ];
  if (ctx.title) lines.push(`title: ${ctx.title}`);
  if (ctx.library_type) lines.push(`library_type: ${ctx.library_type}`);
  if (ctx.library_id !== undefined) lines.push(`library_id: ${ctx.library_id}`);
  if (ctx.attachment_key) lines.push(`attachment_key: ${ctx.attachment_key}`);
  if (ctx.pdf_path) lines.push(`pdf_path: ${ctx.pdf_path}`);
  if (ctx.page) lines.push(`page: ${ctx.page}`);
  const selection = capText(ctx.selection, SELECTION_CAP);
  if (selection) lines.push(`selection: ${selection}`);
  lines.push('', zh ? '问题：' : 'Question:', capText(ctx.question, QUESTION_CAP) ?? ctx.question);
  return lines.join('\n');
}
