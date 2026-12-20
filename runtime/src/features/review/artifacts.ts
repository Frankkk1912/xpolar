import { lstat, readdir, readFile, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { LibraryRef } from '../../api/web-client.js';
import type { ToolContext } from '../../registry/registry.js';
import { isActiveEvidenceCard, readEvidence } from './evidence-store.js';
import { hasFileError, loadReviewProject, reviewDirectory } from './project.js';
import { exportReviewDraft } from './render.js';
import { reviewLibrarySchema, reviewSlugSchema } from './schemas.js';

export const REVIEW_ITEM_KEY = /^[A-Z0-9]{1,16}$/;
export const REVIEW_LIBRARY_DIR = /^(user|group)-(\d+)$/;
const PREFERRED_DRAFTS = ['draft.md', 'manuscript.md', 'review.md'] as const;
const MAX_TEXT_BYTES = 8 * 1024 * 1024;

export interface ArtifactFile {
  exists: boolean;
  path: string | null;
  name: string | null;
  mtime_ms: number | null;
  size: number | null;
}

export interface ReviewProjectArtifacts {
  slug: string;
  library_dir: string;
  library_type: 'user' | 'group';
  library_id: number;
  directory: string;
  item_keys: string[];
  draft: ArtifactFile;
  docx: ArtifactFile;
  audit: ArtifactFile;
}

export interface ListReviewArtifactsQuery {
  dataDir: string;
  itemKey?: string;
  slug?: string;
  libraryType?: 'user' | 'group';
  libraryId?: number;
}

export class ReviewArtifactError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function emptyFile(): ArtifactFile {
  return { exists: false, path: null, name: null, mtime_ms: null, size: null };
}

export function insideRoot(root: string, target: string): boolean {
  const resolvedRoot = resolve(root);
  const resolvedTarget = resolve(target);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : resolvedRoot + sep;
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(prefix);
}

export function assertSafeSlug(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) {
    throw new ReviewArtifactError('invalid_slug', 'Review slug is required.');
  }
  if (raw.includes('..') || raw.includes('/') || raw.includes('\\') || isAbsolute(raw) || raw.includes('\0')) {
    throw new ReviewArtifactError('invalid_slug', 'Review slug is not a safe project name.');
  }
  const parsed = reviewSlugSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ReviewArtifactError('invalid_slug', 'Review slug must be lowercase letters, digits, and hyphens.');
  }
  return parsed.data;
}

export function assertSafeItemKey(raw: unknown): string {
  if (typeof raw !== 'string' || !REVIEW_ITEM_KEY.test(raw)) {
    throw new ReviewArtifactError('invalid_item_key', 'Item key must be 1–16 uppercase letters or digits.');
  }
  return raw;
}

export function parseLibraryDir(name: string): { type: 'user' | 'group'; id: number } | null {
  const match = REVIEW_LIBRARY_DIR.exec(name);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isInteger(id) || id < 0) return null;
  if (match[1] === 'group' && id < 1) return null;
  return { type: match[1] as 'user' | 'group', id };
}

function libraryFromQuery(query: ListReviewArtifactsQuery): LibraryRef | null {
  if (query.libraryType === undefined && query.libraryId === undefined) return null;
  const parsed = reviewLibrarySchema.safeParse({
    type: query.libraryType ?? 'user',
    id: query.libraryId ?? (query.libraryType === 'group' ? undefined : 0),
  });
  if (!parsed.success) {
    throw new ReviewArtifactError('invalid_library', 'Library type and id are invalid.');
  }
  return parsed.data;
}

async function safeStat(path: string) {
  try {
    const link = await lstat(path);
    if (link.isSymbolicLink()) {
      throw new ReviewArtifactError('symlink', 'Refusing to follow a symbolic link.', 400);
    }
    const info = await stat(path);
    return info;
  } catch (error) {
    if (error instanceof ReviewArtifactError) throw error;
    if (hasFileError(error, 'ENOENT')) return null;
    throw error;
  }
}

async function fileInfo(path: string): Promise<ArtifactFile> {
  const info = await safeStat(path);
  if (!info || !info.isFile()) return emptyFile();
  return {
    exists: true,
    path,
    name: basename(path),
    mtime_ms: info.mtimeMs,
    size: info.size,
  };
}

async function readTextLimited(path: string): Promise<string | null> {
  const info = await safeStat(path);
  if (!info || !info.isFile()) return null;
  if (info.size > MAX_TEXT_BYTES) return null;
  return readFile(path, 'utf8');
}

async function listDir(path: string): Promise<string[]> {
  const info = await safeStat(path);
  if (!info) return [];
  if (!info.isDirectory()) return [];
  return readdir(path);
}

function itemInJsonl(text: string, itemKey: string): boolean {
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line) as { item_key?: unknown; deleted_at?: unknown };
      if (row && row.item_key === itemKey && !row.deleted_at) return true;
    } catch {
      // Skip unreadable evidence lines; discovery stays best-effort.
    }
  }
  return false;
}

function itemInCorpus(text: string, itemKey: string): boolean {
  try {
    const parsed = JSON.parse(text) as { entries?: Array<{ item_key?: unknown }> };
    return Array.isArray(parsed.entries) && parsed.entries.some((entry) => entry?.item_key === itemKey);
  } catch {
    return false;
  }
}

async function collectItemKeys(directory: string): Promise<string[]> {
  const keys = new Set<string>();
  try {
    const project = await loadReviewProject(directory);
    for (const key of project.scope.item_keys) keys.add(key);
  } catch {
    // A missing or invalid project.json still allows evidence/corpus discovery.
  }
  const evidence = await readTextLimited(join(directory, 'evidence.jsonl'));
  if (evidence) {
    for (const line of evidence.split('\n')) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line) as { item_key?: unknown; deleted_at?: unknown };
        if (typeof row?.item_key === 'string' && REVIEW_ITEM_KEY.test(row.item_key) && !row.deleted_at) {
          keys.add(row.item_key);
        }
      } catch {
        // ignore
      }
    }
  }
  const corpus = await readTextLimited(join(directory, 'corpus.json'));
  if (corpus) {
    try {
      const parsed = JSON.parse(corpus) as { entries?: Array<{ item_key?: unknown }> };
      for (const entry of parsed.entries ?? []) {
        if (typeof entry?.item_key === 'string' && REVIEW_ITEM_KEY.test(entry.item_key)) keys.add(entry.item_key);
      }
    } catch {
      // ignore
    }
  }
  return [...keys].sort();
}

async function itemAppears(directory: string, itemKey: string): Promise<boolean> {
  try {
    const project = await loadReviewProject(directory);
    if (project.scope.item_keys.includes(itemKey)) return true;
  } catch {
    // continue with files
  }
  const evidence = await readTextLimited(join(directory, 'evidence.jsonl'));
  if (evidence && itemInJsonl(evidence, itemKey)) return true;
  try {
    const stored = await readEvidence(directory);
    if (stored.cards.some((card) => isActiveEvidenceCard(card) && card.item_key === itemKey)) return true;
  } catch {
    // ignore corrupt evidence store
  }
  const corpus = await readTextLimited(join(directory, 'corpus.json'));
  return Boolean(corpus && itemInCorpus(corpus, itemKey));
}

export async function findDraftMarkdown(directory: string): Promise<ArtifactFile> {
  for (const name of PREFERRED_DRAFTS) {
    const found = await fileInfo(join(directory, name));
    if (found.exists) return found;
  }
  const names = await listDir(directory);
  const candidates: ArtifactFile[] = [];
  for (const name of names) {
    if (!name.endsWith('.md') || name.endsWith('.audit.md')) continue;
    if (name.includes('..') || name.includes('/') || name.includes('\\')) continue;
    const found = await fileInfo(join(directory, name));
    if (found.exists) candidates.push(found);
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0) || (left.name ?? '').localeCompare(right.name ?? '', 'en'));
  return candidates[0] ?? emptyFile();
}

export async function findLatestDocx(directory: string): Promise<ArtifactFile> {
  const exportsDir = join(directory, 'exports');
  const names = [...await listDir(exportsDir), ...await listDir(directory)];
  const seen = new Set<string>();
  const candidates: ArtifactFile[] = [];
  for (const name of names) {
    if (!name.toLowerCase().endsWith('.docx')) continue;
    if (name.includes('..') || name.includes('/') || name.includes('\\')) continue;
    const inExports = join(exportsDir, name);
    const inRoot = join(directory, name);
    for (const path of [inExports, inRoot]) {
      if (seen.has(path)) continue;
      seen.add(path);
      if (!insideRoot(directory, path)) continue;
      const found = await fileInfo(path);
      if (found.exists) candidates.push(found);
    }
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0) || (left.name ?? '').localeCompare(right.name ?? '', 'en'));
  return candidates[0] ?? emptyFile();
}

export async function findAuditTable(directory: string, docx: ArtifactFile): Promise<ArtifactFile> {
  if (docx.path) {
    const companion = await fileInfo(`${docx.path}.audit.md`);
    if (companion.exists) return companion;
  }
  const exportsDir = join(directory, 'exports');
  const names = await listDir(exportsDir);
  const candidates: ArtifactFile[] = [];
  for (const name of names) {
    if (!name.endsWith('.docx.audit.md')) continue;
    const found = await fileInfo(join(exportsDir, name));
    if (found.exists) candidates.push(found);
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}

export async function inspectReviewProject(directory: string, libraryDir: string): Promise<ReviewProjectArtifacts> {
  const library = parseLibraryDir(libraryDir);
  if (!library) throw new ReviewArtifactError('invalid_library', 'Library directory is invalid.');
  const slug = assertSafeSlug(basename(directory));
  const draft = await findDraftMarkdown(directory);
  const docx = await findLatestDocx(directory);
  const audit = await findAuditTable(directory, docx);
  return {
    slug,
    library_dir: libraryDir,
    library_type: library.type,
    library_id: library.id,
    directory,
    item_keys: await collectItemKeys(directory),
    draft,
    docx,
    audit,
  };
}

async function libraryDirsFor(dataDir: string, library: LibraryRef | null): Promise<string[]> {
  const reviews = join(dataDir, 'reviews');
  if (!insideRoot(dataDir, reviews)) {
    throw new ReviewArtifactError('invalid_path', 'Review directory escaped the data directory.');
  }
  const listed = await listDir(reviews);
  const names = listed.filter((name) => parseLibraryDir(name));
  if (!library) return names.sort((left, right) => left.localeCompare(right, 'en'));
  const wanted = `${library.type}-${library.id}`;
  const matched = names.filter((name) => name === wanted);
  if (library.type === 'user' && library.id === 0) {
    for (const name of names) {
      if (name.startsWith('user-') && !matched.includes(name)) matched.push(name);
    }
  }
  return matched.sort((left, right) => left.localeCompare(right, 'en'));
}

export async function listReviewArtifacts(query: ListReviewArtifactsQuery): Promise<ReviewProjectArtifacts[]> {
  if (typeof query.dataDir !== 'string' || !query.dataDir || !isAbsolute(query.dataDir)) {
    throw new ReviewArtifactError('invalid_path', 'Data directory must be an absolute path.');
  }
  const dataDir = resolve(query.dataDir);
  const itemKey = query.itemKey === undefined ? undefined : assertSafeItemKey(query.itemKey);
  const slug = query.slug === undefined ? undefined : assertSafeSlug(query.slug);
  const library = libraryFromQuery(query);
  const projects: ReviewProjectArtifacts[] = [];

  for (const libraryDir of await libraryDirsFor(dataDir, library)) {
    const parent = join(dataDir, 'reviews', libraryDir);
    if (!insideRoot(dataDir, parent)) continue;
    const slugs = slug ? [slug] : (await listDir(parent)).filter((name) => {
      try { return assertSafeSlug(name) === name; } catch { return false; }
    });
    for (const projectSlug of slugs) {
      const directory = join(parent, projectSlug);
      if (!insideRoot(dataDir, directory)) {
        throw new ReviewArtifactError('invalid_path', 'Review project path escaped the data directory.');
      }
      const info = await safeStat(directory);
      if (!info || !info.isDirectory()) continue;
      if (itemKey && !(await itemAppears(directory, itemKey))) continue;
      projects.push(await inspectReviewProject(directory, libraryDir));
    }
  }

  projects.sort((left, right) => left.slug.localeCompare(right.slug, 'en') || left.library_dir.localeCompare(right.library_dir, 'en'));
  return projects;
}

export async function resolveReviewDirectory(query: {
  dataDir: string;
  slug: string;
  libraryType?: 'user' | 'group';
  libraryId?: number;
}): Promise<{ directory: string; libraryDir: string; library: LibraryRef }> {
  const slug = assertSafeSlug(query.slug);
  const listed = await listReviewArtifacts({
    dataDir: query.dataDir,
    slug,
    libraryType: query.libraryType,
    libraryId: query.libraryId,
  });
  if (!listed.length) {
    throw new ReviewArtifactError('not_found', `Review project ${slug} was not found.`, 404);
  }
  if (listed.length > 1 && query.libraryType === undefined) {
    throw new ReviewArtifactError('ambiguous_slug', `Review slug ${slug} exists in more than one library. Pass library_type and library_id.`);
  }
  const chosen = listed[0]!;
  const library = { type: chosen.library_type, id: chosen.library_id };
  const directory = reviewDirectory(query.dataDir, library, slug);
  if (!insideRoot(query.dataDir, directory) || resolve(directory) !== resolve(chosen.directory)) {
    throw new ReviewArtifactError('invalid_path', 'Resolved review directory is outside the data directory.');
  }
  return { directory, libraryDir: chosen.library_dir, library };
}

type ExportContext = Pick<ToolContext, 'router' | 'capabilities' | 'styles'>;

export async function refreshReviewDocx(
  directory: string,
  ctx: ExportContext,
): Promise<{
  draft_path: string;
  docx_path: string;
  audit_path: string;
  citation_count: number;
  reference_count: number;
  style: string;
  locale: string;
  artifacts: ReviewProjectArtifacts;
}> {
  const draftFile = await findDraftMarkdown(directory);
  if (!draftFile.exists || !draftFile.path) {
    throw new ReviewArtifactError('draft_missing', 'No Markdown draft was found in this review project.', 404);
  }
  if (!insideRoot(directory, draftFile.path)) {
    throw new ReviewArtifactError('invalid_path', 'Draft path escaped the review project.');
  }
  const before = await readFile(draftFile.path);
  const draft = before.toString('utf8');
  if (!draft.trim()) {
    throw new ReviewArtifactError('draft_missing', 'The Markdown draft is empty.', 404);
  }
  const exported = await exportReviewDraft(directory, draft, { format: 'docx' }, ctx);
  const after = await readFile(draftFile.path);
  if (!before.equals(after)) {
    throw new ReviewArtifactError('draft_mutated', 'Refresh refused to keep a changed Markdown draft.', 500);
  }
  const libraryDir = basename(resolve(directory, '..'));
  const artifacts = await inspectReviewProject(directory, libraryDir);
  return {
    draft_path: draftFile.path,
    docx_path: exported.path,
    audit_path: exported.audit_path,
    citation_count: exported.citation_count,
    reference_count: exported.reference_count,
    style: exported.style,
    locale: exported.locale,
    artifacts,
  };
}

export function relativeArtifactPath(dataDir: string, path: string | null): string | null {
  if (!path) return null;
  const rel = relative(resolve(dataDir), resolve(path));
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  return rel;
}
