import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildReviewCorpus } from '../../../src/features/review/corpus.js';
import { addReviewEvidence } from '../../../src/features/review/evidence-store.js';
import {
  assertSafeSlug,
  listReviewArtifacts,
  refreshReviewDocx,
  ReviewArtifactError,
} from '../../../src/features/review/artifacts.js';
import { initReviewProject, reviewDirectory } from '../../../src/features/review/project.js';
import { article, itemsScope, reviewMock } from './helpers.js';

let dataDir: string;
beforeEach(async () => { dataDir = await mkdtemp(join(tmpdir(), 'ai4s-review-artifacts-')); });
afterEach(async () => { await rm(dataDir, { recursive: true, force: true }); });

async function seedProject(slug: string, itemKey: string, library: { type: 'user' | 'group'; id: number } = { type: 'user', id: 123 }) {
  const mock = reviewMock(dataDir);
  mock.items.set(itemKey, {
    ...article(itemKey),
    csljson: JSON.stringify([{
      id: 'translator-id', type: 'article-journal', title: `Article ${itemKey}`,
      author: [{ family: 'Garcia', given: 'Julia' }],
      issued: { 'date-parts': [[2021]] }, 'container-title': 'Fixture Journal',
    }]),
  });
  await initReviewProject(dataDir, {
    slug,
    library,
    language: 'en',
    question: `Question for ${slug}`,
    scope: itemsScope([itemKey]),
  });
  const directory = reviewDirectory(dataDir, library, slug);
  await buildReviewCorpus(directory, mock.ctx);
  const quote = `The ${slug} fixture reported a stable effect.`;
  mock.items.get(itemKey).data.abstractNote = quote;
  await buildReviewCorpus(directory, mock.ctx, { force: true });
  await addReviewEvidence(directory, [{ item_key: itemKey, quote, claim: quote, claim_type: 'finding' }]);
  return { mock, directory, library };
}

describe('review artifact discovery', () => {
  it('groups every review project that contains the item', async () => {
    await seedProject('alpha-review', 'ABCD1234');
    await seedProject('beta-review', 'ABCD1234');
    await seedProject('gamma-review', 'ZZZZ9999');

    const grouped = await listReviewArtifacts({ dataDir, itemKey: 'ABCD1234' });
    expect(grouped.map((project) => project.slug)).toEqual(['alpha-review', 'beta-review']);
    expect(grouped.every((project) => project.item_keys.includes('ABCD1234'))).toBe(true);

    const none = await listReviewArtifacts({ dataDir, itemKey: 'NOITEM01' });
    expect(none).toEqual([]);
  });

  it('rejects path traversal, absolute paths, and invalid slugs', () => {
    for (const slug of ['../escape', '..', 'Alpha', 'has/slash', 'has\\slash', '/tmp/abs', 'bad_slug', '']) {
      expect(() => assertSafeSlug(slug)).toThrow(ReviewArtifactError);
    }
    expect(assertSafeSlug('alpha-review')).toBe('alpha-review');
  });

  it('does not list a project whose directory name is not a safe slug', async () => {
    await mkdir(join(dataDir, 'reviews', 'user-123', 'Not A Slug'), { recursive: true });
    await writeFile(join(dataDir, 'reviews', 'user-123', 'Not A Slug', 'evidence.jsonl'), '{}\n');
    const listed = await listReviewArtifacts({ dataDir, itemKey: 'ABCD1234' });
    expect(listed).toEqual([]);
  });
});

describe('deterministic review refresh', () => {
  it('re-exports Word and the audit table without rewriting the Markdown draft', async () => {
    const { mock, directory } = await seedProject('alpha-review', 'ENITEM01');
    const draftPath = join(directory, 'draft.md');
    const draft = '# Calibration\n\nThe fixture reported a stable effect [@EC-ENITEM01-0001].\n';
    await writeFile(draftPath, draft);
    const before = await readFile(draftPath);

    const first = await refreshReviewDocx(directory, mock.ctx);
    expect(first.docx_path.endsWith('.docx')).toBe(true);
    expect(first.audit_path.endsWith('.audit.md')).toBe(true);
    const docx = await readFile(first.docx_path);
    expect(docx.subarray(0, 2).toString()).toBe('PK');
    const audit = await readFile(first.audit_path, 'utf8');
    expect(audit).toMatch(/Citation|Zotero|ENITEM01/i);
    expect(await readFile(draftPath)).toEqual(before);
    expect(first.artifacts.docx.exists).toBe(true);
    expect(first.artifacts.audit.exists).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await refreshReviewDocx(directory, mock.ctx);
    expect(await readFile(draftPath, 'utf8')).toBe(draft);
    expect((await readFile(second.docx_path)).subarray(0, 2).toString()).toBe('PK');
    expect(second.artifacts.docx.mtime_ms ?? 0).toBeGreaterThanOrEqual(first.artifacts.docx.mtime_ms ?? 0);
  });

  it('fails clearly when the Markdown draft is missing', async () => {
    const { mock, directory } = await seedProject('alpha-review', 'ENITEM01');
    await expect(refreshReviewDocx(directory, mock.ctx)).rejects.toMatchObject({ code: 'draft_missing' });
  });
});

describe('review CLI library 0', () => {
  const run = promisify(execFile);
  const runtimeRoot = fileURLToPath(new URL('../../..', import.meta.url));
  const tsx = join(runtimeRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const reviewCli = join(runtimeRoot, 'src', 'review-cli.ts');
  const indexCli = join(runtimeRoot, 'src', 'index.ts');
  const bundle = join(runtimeRoot, 'bundle', 'index.mjs');

  async function listVia(command: string, args: string[]) {
    const { stdout } = await run(command, args, {
      cwd: runtimeRoot,
      env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir },
    });
    return JSON.parse(stdout.trim().split('\n').at(-1) ?? '{}') as { ok: boolean; projects: Array<{ slug: string; library_id: number }> };
  }

  it('lists a user-0 project the same way through tsx review-cli, tsx index, and the bundle', async () => {
    const directory = join(dataDir, 'reviews', 'user-0', 'alpha-review');
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'project.json'), JSON.stringify({
      schema_version: '1.0',
      slug: 'alpha-review',
      question: 'Fixture',
      language: 'en',
      library: { type: 'user', id: 0 },
      scope: { collection_key: null, include_subcollections: false, item_keys: ['ABCD1234'] },
      citation: { style: 'vancouver', locale: 'en-US' },
      created_at: '2026-01-01T00:00:00.000Z',
    }));
    await writeFile(join(directory, 'draft.md'), '# Draft\n');
    const flags = ['--review-artifacts', '--data-dir', dataDir, '--slug', 'alpha-review', '--library-type', 'user', '--library-id', '0'];
    const results = [];
    if (existsSync(tsx) && existsSync(reviewCli)) {
      results.push(await listVia(process.execPath, [tsx, reviewCli, ...flags]));
    }
    if (existsSync(tsx) && existsSync(indexCli)) {
      results.push(await listVia(process.execPath, [tsx, indexCli, ...flags]));
    }
    if (existsSync(bundle)) {
      results.push(await listVia(process.execPath, [bundle, ...flags]));
    }
    expect(results.length).toBeGreaterThan(0);
    for (const result of results) {
      expect(result.ok).toBe(true);
      expect(result.projects).toEqual([expect.objectContaining({ slug: 'alpha-review', library_id: 0 })]);
    }
  });
});
