import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lstat, readdir, readFile, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve, sep } from 'node:path';

export const REVIEW_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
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

export class ReviewRequestError extends Error {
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
  if (typeof raw !== 'string' || !raw) throw new ReviewRequestError('invalid_slug', 'Review slug is required.');
  if (raw.includes('..') || raw.includes('/') || raw.includes('\\') || isAbsolute(raw) || raw.includes('\0')) {
    throw new ReviewRequestError('invalid_slug', 'Review slug is not a safe project name.');
  }
  if (raw.length > 100 || !REVIEW_SLUG.test(raw)) {
    throw new ReviewRequestError('invalid_slug', 'Review slug must be lowercase letters, digits, and hyphens.');
  }
  return raw;
}

export function assertSafeItemKey(raw: unknown): string {
  if (typeof raw !== 'string' || !REVIEW_ITEM_KEY.test(raw)) {
    throw new ReviewRequestError('invalid_item_key', 'Item key must be 1–16 uppercase letters or digits.');
  }
  return raw;
}

function parseLibraryDir(name: string): { type: 'user' | 'group'; id: number } | null {
  const match = REVIEW_LIBRARY_DIR.exec(name);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isInteger(id) || id < 0) return null;
  if (match[1] === 'group' && id < 1) return null;
  return { type: match[1] as 'user' | 'group', id };
}

async function safeStat(path: string) {
  try {
    const link = await lstat(path);
    if (link.isSymbolicLink()) throw new ReviewRequestError('symlink', 'Refusing to follow a symbolic link.');
    return await stat(path);
  } catch (error) {
    if (error instanceof ReviewRequestError) throw error;
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function fileInfo(path: string): Promise<ArtifactFile> {
  const info = await safeStat(path);
  if (!info || !info.isFile()) return emptyFile();
  return { exists: true, path, name: basename(path), mtime_ms: info.mtimeMs, size: info.size };
}

async function readTextLimited(path: string): Promise<string | null> {
  const info = await safeStat(path);
  if (!info || !info.isFile() || info.size > MAX_TEXT_BYTES) return null;
  return readFile(path, 'utf8');
}

async function listDir(path: string): Promise<string[]> {
  const info = await safeStat(path);
  if (!info || !info.isDirectory()) return [];
  return readdir(path);
}

function itemInJsonl(text: string, itemKey: string): boolean {
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line) as { item_key?: unknown; deleted_at?: unknown };
      if (row?.item_key === itemKey && !row.deleted_at) return true;
    } catch { /* skip */ }
  }
  return false;
}

async function collectItemKeys(directory: string): Promise<string[]> {
  const keys = new Set<string>();
  const projectRaw = await readTextLimited(join(directory, 'project.json'));
  if (projectRaw) {
    try {
      const project = JSON.parse(projectRaw) as { scope?: { item_keys?: unknown } };
      for (const key of Array.isArray(project.scope?.item_keys) ? project.scope.item_keys : []) {
        if (typeof key === 'string' && REVIEW_ITEM_KEY.test(key)) keys.add(key);
      }
    } catch { /* skip */ }
  }
  const evidence = await readTextLimited(join(directory, 'evidence.jsonl'));
  if (evidence) {
    for (const line of evidence.split('\n')) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line) as { item_key?: unknown; deleted_at?: unknown };
        if (typeof row?.item_key === 'string' && REVIEW_ITEM_KEY.test(row.item_key) && !row.deleted_at) keys.add(row.item_key);
      } catch { /* skip */ }
    }
  }
  const corpus = await readTextLimited(join(directory, 'corpus.json'));
  if (corpus) {
    try {
      const parsed = JSON.parse(corpus) as { entries?: Array<{ item_key?: unknown }> };
      for (const entry of parsed.entries ?? []) {
        if (typeof entry?.item_key === 'string' && REVIEW_ITEM_KEY.test(entry.item_key)) keys.add(entry.item_key);
      }
    } catch { /* skip */ }
  }
  return [...keys].sort();
}

async function itemAppears(directory: string, itemKey: string): Promise<boolean> {
  const keys = await collectItemKeys(directory);
  if (keys.includes(itemKey)) return true;
  const evidence = await readTextLimited(join(directory, 'evidence.jsonl'));
  return Boolean(evidence && itemInJsonl(evidence, itemKey));
}

async function findDraft(directory: string): Promise<ArtifactFile> {
  for (const name of PREFERRED_DRAFTS) {
    const found = await fileInfo(join(directory, name));
    if (found.exists) return found;
  }
  const candidates: ArtifactFile[] = [];
  for (const name of await listDir(directory)) {
    if (!name.endsWith('.md') || name.endsWith('.audit.md')) continue;
    const found = await fileInfo(join(directory, name));
    if (found.exists) candidates.push(found);
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}

async function findDocx(directory: string): Promise<ArtifactFile> {
  const exportsDir = join(directory, 'exports');
  const candidates: ArtifactFile[] = [];
  for (const dir of [exportsDir, directory]) {
    for (const name of await listDir(dir)) {
      if (!name.toLowerCase().endsWith('.docx')) continue;
      const path = join(dir, name);
      if (!insideRoot(directory, path)) continue;
      const found = await fileInfo(path);
      if (found.exists) candidates.push(found);
    }
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}

async function findAudit(directory: string, docx: ArtifactFile): Promise<ArtifactFile> {
  if (docx.path) {
    const companion = await fileInfo(`${docx.path}.audit.md`);
    if (companion.exists) return companion;
  }
  const candidates: ArtifactFile[] = [];
  for (const name of await listDir(join(directory, 'exports'))) {
    if (!name.endsWith('.docx.audit.md')) continue;
    const found = await fileInfo(join(directory, 'exports', name));
    if (found.exists) candidates.push(found);
  }
  candidates.sort((left, right) => (right.mtime_ms ?? 0) - (left.mtime_ms ?? 0));
  return candidates[0] ?? emptyFile();
}

async function inspectProject(directory: string, libraryDir: string): Promise<ReviewProjectArtifacts> {
  const library = parseLibraryDir(libraryDir);
  if (!library) throw new ReviewRequestError('invalid_library', 'Library directory is invalid.');
  const slug = assertSafeSlug(basename(directory));
  const draft = await findDraft(directory);
  const docx = await findDocx(directory);
  return {
    slug,
    library_dir: libraryDir,
    library_type: library.type,
    library_id: library.id,
    directory,
    item_keys: await collectItemKeys(directory),
    draft,
    docx,
    audit: await findAudit(directory, docx),
  };
}

export async function listReviewArtifacts(query: {
  dataDir: string;
  itemKey?: string;
  slug?: string;
  libraryType?: 'user' | 'group';
  libraryId?: number;
}): Promise<ReviewProjectArtifacts[]> {
  if (!query.dataDir || !isAbsolute(query.dataDir)) {
    throw new ReviewRequestError('invalid_path', 'Data directory must be an absolute path.');
  }
  const dataDir = resolve(query.dataDir);
  const itemKey = query.itemKey === undefined ? undefined : assertSafeItemKey(query.itemKey);
  const slug = query.slug === undefined ? undefined : assertSafeSlug(query.slug);
  if (query.libraryType && query.libraryType !== 'user' && query.libraryType !== 'group') {
    throw new ReviewRequestError('invalid_library', 'Library type must be user or group.');
  }
  if (query.libraryId !== undefined && (!Number.isInteger(query.libraryId) || query.libraryId < 0)) {
    throw new ReviewRequestError('invalid_library', 'Library id is invalid.');
  }

  const reviews = join(dataDir, 'reviews');
  const libraryDirs = (await listDir(reviews)).filter((name) => parseLibraryDir(name));
  const wanted = query.libraryType
    ? `${query.libraryType}-${query.libraryId ?? (query.libraryType === 'user' ? 0 : '')}`
    : null;
  const projects: ReviewProjectArtifacts[] = [];
  for (const libraryDir of libraryDirs) {
    if (wanted && libraryDir !== wanted && !(query.libraryType === 'user' && (query.libraryId === undefined || query.libraryId === 0) && libraryDir.startsWith('user-'))) {
      continue;
    }
    const parent = join(reviews, libraryDir);
    if (!insideRoot(dataDir, parent)) continue;
    const slugs = slug ? [slug] : (await listDir(parent)).flatMap((name) => {
      try { return [assertSafeSlug(name)]; } catch { return []; }
    });
    for (const projectSlug of slugs) {
      const directory = join(parent, projectSlug);
      if (!insideRoot(dataDir, directory)) {
        throw new ReviewRequestError('invalid_path', 'Review project path escaped the data directory.');
      }
      const info = await safeStat(directory);
      if (!info || !info.isDirectory()) continue;
      if (itemKey && !(await itemAppears(directory, itemKey))) continue;
      projects.push(await inspectProject(directory, libraryDir));
    }
  }
  projects.sort((left, right) => left.slug.localeCompare(right.slug, 'en') || left.library_dir.localeCompare(right.library_dir, 'en'));
  return projects;
}

export interface RefreshReviewResult {
  ok: true;
  slug: string;
  library_dir: string;
  draft_path: string;
  docx_path: string;
  audit_path: string;
  citation_count: number;
  reference_count: number;
  style: string;
  locale: string;
  artifacts: ReviewProjectArtifacts;
  summary: string;
}

export type RefreshReviewFn = (input: {
  dataDir: string;
  pluginRoot: string | null;
  slug: string;
  libraryType?: 'user' | 'group';
  libraryId?: number;
}) => Promise<RefreshReviewResult>;

function runtimeCli(pluginRoot: string): { command: string; args: string[]; cwd: string } | null {
  const tsx = join(pluginRoot, 'runtime', 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const source = join(pluginRoot, 'runtime', 'src', 'review-cli.ts');
  if (existsSync(tsx) && existsSync(source)) {
    return { command: process.execPath, args: [tsx, source], cwd: join(pluginRoot, 'runtime') };
  }
  const bundle = join(pluginRoot, 'runtime', 'bundle', 'index.mjs');
  if (existsSync(bundle)) {
    return { command: process.execPath, args: [bundle], cwd: pluginRoot };
  }
  return null;
}

export const refreshReviewViaRuntime: RefreshReviewFn = async (input) => {
  if (!input.pluginRoot) {
    throw new ReviewRequestError('runtime_missing', 'XPOLAR runtime is not available for Word export.', 503);
  }
  const cli = runtimeCli(input.pluginRoot);
  if (!cli) {
    throw new ReviewRequestError('runtime_missing', 'XPOLAR runtime is not available for Word export.', 503);
  }
  const args = [
    ...cli.args,
    '--review-refresh',
    '--data-dir', input.dataDir,
    '--slug', input.slug,
  ];
  if (input.libraryType) args.push('--library-type', input.libraryType);
  if (input.libraryId !== undefined) args.push('--library-id', String(input.libraryId));

  const child = spawn(cli.command, args, {
    cwd: cli.cwd,
    env: { ...process.env, LITERATURE_ZOTERO_MCP_DATA_DIR: input.dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on('data', (chunk) => stdout.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  child.stderr.on('data', (chunk) => stderr.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
  const code: number = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (status) => resolve(status ?? 1));
  });
  const text = Buffer.concat(stdout).toString('utf8').trim();
  let parsed: Record<string, unknown> | null = null;
  try { parsed = text ? JSON.parse(text.split('\n').at(-1) ?? '') as Record<string, unknown> : null; }
  catch { parsed = null; }
  if (!parsed || parsed.ok !== true) {
    const message = typeof parsed?.message === 'string'
      ? parsed.message
      : (Buffer.concat(stderr).toString('utf8').trim() || 'Word refresh failed.');
    const errorCode = typeof parsed?.error === 'string' ? parsed.error : 'refresh_failed';
    throw new ReviewRequestError(errorCode, message, code === 2 ? 400 : 500);
  }
  return parsed as unknown as RefreshReviewResult;
};

export function createSlugLock() {
  const tails = new Map<string, Promise<void>>();
  return async function withSlugLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = tails.get(key) ?? Promise.resolve();
    let release: () => void = () => {};
    const current = new Promise<void>((resolve) => { release = resolve; });
    const chained = previous.then(() => current);
    tails.set(key, chained);
    await previous;
    try {
      return await work();
    } finally {
      release();
      if (tails.get(key) === chained) tails.delete(key);
    }
  };
}
