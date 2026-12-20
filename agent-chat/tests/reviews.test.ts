import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startHelper, type StartedHelper } from '../src/helper.js';
import { assertSafeSlug, listReviewArtifacts, refreshReviewViaRuntime, ReviewRequestError } from '../src/reviews.js';
import { authHeaders, fakeClaude, fakeCodex, repoRoot, tempDir } from './helpers.js';

const helpers: StartedHelper[] = [];

afterEach(async () => {
  while (helpers.length) {
    const helper = helpers.pop();
    if (helper) await helper.close();
  }
});

function writeProject(dataDir: string, libraryDir: string, slug: string, itemKey: string, extras: { draft?: string; docx?: boolean } = {}) {
  const directory = join(dataDir, 'reviews', libraryDir, slug);
  mkdirSync(join(directory, 'exports'), { recursive: true });
  writeFileSync(join(directory, 'project.json'), JSON.stringify({
    schema_version: '1.0',
    slug,
    question: 'Fixture',
    language: 'en',
    library: { type: libraryDir.startsWith('group-') ? 'group' : 'user', id: Number(libraryDir.split('-')[1]) },
    scope: { collection_key: null, include_subcollections: false, item_keys: [itemKey] },
    citation: { style: 'vancouver', locale: 'en-US' },
    created_at: '2026-01-01T00:00:00.000Z',
  }, null, 2));
  writeFileSync(join(directory, 'evidence.jsonl'), JSON.stringify({
    card_id: `EC-${itemKey}-0001`,
    item_key: itemKey,
    deleted_at: undefined,
  }) + '\n');
  if (extras.draft !== undefined) writeFileSync(join(directory, 'draft.md'), extras.draft);
  if (extras.docx) {
    writeFileSync(join(directory, 'exports', 'draft.vancouver.docx'), 'PK-fake-docx');
    writeFileSync(join(directory, 'exports', 'draft.vancouver.docx.audit.md'), '| Zotero key |\n| --- |\n| ' + itemKey + ' |\n');
  }
  return directory;
}

async function boot(dataDir: string, refreshReview?: Parameters<typeof startHelper>[0]['refreshReview']) {
  const helper = await startHelper({
    dataDir,
    pluginRoot: repoRoot,
    claudePath: fakeClaude,
    codexPath: fakeCodex,
    env: { ...process.env, FAKE_AUTH: 'in', LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir },
    refreshReview,
  });
  helpers.push(helper);
  return helper;
}

describe('review artifact helper endpoints', () => {
  it('lists and groups every project that contains the item', async () => {
    const dataDir = tempDir('xpolar-reviews-');
    writeProject(dataDir, 'user-0', 'alpha-review', 'ABCD1234', { draft: '# Alpha\n' });
    writeProject(dataDir, 'user-0', 'beta-review', 'ABCD1234', { draft: '# Beta\n', docx: true });
    writeProject(dataDir, 'user-0', 'gamma-review', 'ZZZZ9999', { draft: '# Gamma\n' });
    const listed = await listReviewArtifacts({ dataDir, itemKey: 'ABCD1234' });
    expect(listed.map((project) => project.slug)).toEqual(['alpha-review', 'beta-review']);
    expect(listed[1]?.docx.exists).toBe(true);

    const helper = await boot(dataDir);
    const denied = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews?item_key=ABCD1234`);
    expect(denied.status).toBe(401);
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews?item_key=ABCD1234`, {
      headers: authHeaders(helper.token),
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { projects: Array<{ slug: string }> };
    expect(body.projects.map((project) => project.slug)).toEqual(['alpha-review', 'beta-review']);
  });

  it('rejects traversal, absolute paths, invalid slugs, and missing bearer tokens', async () => {
    for (const slug of ['../escape', '..', '/tmp/abs', 'has/slash', 'BadSlug', 'no_underscores']) {
      expect(() => assertSafeSlug(slug)).toThrow(ReviewRequestError);
    }
    const dataDir = tempDir('xpolar-reviews-auth-');
    writeProject(dataDir, 'user-0', 'alpha-review', 'ABCD1234', { draft: '# Draft\n' });
    const helper = await boot(dataDir);

    const traversal = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews?slug=${encodeURIComponent('../etc')}`, {
      headers: authHeaders(helper.token),
    });
    expect(traversal.status).toBe(400);
    expect(await traversal.json()).toMatchObject({ error: 'invalid_slug' });

    const absolute = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews/refresh`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify({ slug: '/tmp/abs' }),
    });
    expect(absolute.status).toBe(400);

    const pathBody = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews/refresh`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify({ slug: 'alpha-review', path: '../secret' }),
    });
    expect(pathBody.status).toBe(400);
    expect(await pathBody.json()).toMatchObject({ error: 'invalid_path' });

    const unauth = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: 'alpha-review' }),
    });
    expect(unauth.status).toBe(401);

    const health = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, { headers: authHeaders(helper.token) });
    expect(health.status).toBe(200);
  });

  it('refreshes Word and the audit table without rewriting Markdown or calling an LLM', async () => {
    const dataDir = tempDir('xpolar-reviews-refresh-');
    const directory = writeProject(dataDir, 'user-0', 'alpha-review', 'ABCD1234', { draft: '# Keep this draft\n' });
    const draftBefore = readFileSync(join(directory, 'draft.md'), 'utf8');
    let refreshCalls = 0;
    const helper = await boot(dataDir, async ({ slug }) => {
      refreshCalls += 1;
      const draftPath = join(directory, 'draft.md');
      expect(readFileSync(draftPath, 'utf8')).toBe(draftBefore);
      const docxPath = join(directory, 'exports', 'draft.vancouver.docx');
      const auditPath = `${docxPath}.audit.md`;
      writeFileSync(docxPath, `PK-refreshed-${refreshCalls}`);
      writeFileSync(auditPath, `| slug | ${slug} |\n`);
      const artifacts = (await listReviewArtifacts({ dataDir, slug }))[0]!;
      return {
        ok: true,
        slug,
        library_dir: 'user-0',
        draft_path: draftPath,
        docx_path: docxPath,
        audit_path: auditPath,
        citation_count: 1,
        reference_count: 1,
        style: 'vancouver',
        locale: 'en-US',
        artifacts,
        summary: 'Re-exported 1 citation(s).',
      };
    });

    const first = await fetch(`http://127.0.0.1:${helper.port}/v1/reviews/refresh`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify({ slug: 'alpha-review', library_type: 'user', library_id: 0 }),
    });
    expect(first.status).toBe(200);
    const body = await first.json() as { ok: boolean; artifacts: { docx: { exists: boolean }; audit: { exists: boolean } } };
    expect(body.ok).toBe(true);
    expect(body.artifacts.docx.exists).toBe(true);
    expect(body.artifacts.audit.exists).toBe(true);
    expect(readFileSync(join(directory, 'draft.md'), 'utf8')).toBe(draftBefore);
    expect(readFileSync(join(directory, 'exports', 'draft.vancouver.docx'), 'utf8')).toContain('PK-refreshed-1');
    expect(readFileSync(join(directory, 'exports', 'draft.vancouver.docx.audit.md'), 'utf8')).toContain('alpha-review');

    const [left, right] = await Promise.all([
      fetch(`http://127.0.0.1:${helper.port}/v1/reviews/refresh`, {
        method: 'POST',
        headers: authHeaders(helper.token),
        body: JSON.stringify({ slug: 'alpha-review' }),
      }),
      fetch(`http://127.0.0.1:${helper.port}/v1/reviews/refresh`, {
        method: 'POST',
        headers: authHeaders(helper.token),
        body: JSON.stringify({ slug: 'alpha-review' }),
      }),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    expect(refreshCalls).toBe(3);
    expect(readFileSync(join(directory, 'draft.md'), 'utf8')).toBe(draftBefore);
  });

  it('runs the runtime CLI for a user-0 library instead of exiting with an empty tsx response', async () => {
    const dataDir = tempDir('xpolar-reviews-user0-');
    writeProject(dataDir, 'user-0', 'alpha-review', 'ABCD1234', { draft: '# User zero\n' });
    await expect(refreshReviewViaRuntime({
      dataDir,
      pluginRoot: repoRoot,
      slug: 'alpha-review',
      libraryType: 'user',
      libraryId: 0,
    })).rejects.toMatchObject({
      code: 'refresh_failed',
    });
    try {
      await refreshReviewViaRuntime({
        dataDir,
        pluginRoot: repoRoot,
        slug: 'alpha-review',
        libraryType: 'user',
        libraryId: 0,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toMatch(/Invalid user ID/i);
      expect(message).not.toMatch(/Word refresh failed/);
      expect(message.length).toBeGreaterThan(0);
    }
  });
});
