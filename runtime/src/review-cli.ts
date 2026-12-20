import { loadConfig } from './config.js';
import {
  listReviewArtifacts,
  refreshReviewDocx,
  resolveReviewDirectory,
  ReviewArtifactError,
} from './features/review/artifacts.js';
import { loadStartupEnvFiles } from './lib/env-files.js';
import { applyTlsTrust } from './lib/tls.js';
import { createLogger } from './lib/logger.js';
import { buildContext } from './server.js';

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const next = argv[i + 1];
  return next && !next.startsWith('--') ? next : '';
}

function writeJson(body: unknown, status = 0): never {
  process.stdout.write(`${JSON.stringify(body)}\n`);
  process.exit(status);
}

function fail(error: unknown): never {
  if (error instanceof ReviewArtifactError) {
    writeJson({ ok: false, error: error.code, message: error.message }, error.status >= 500 ? 1 : 2);
  }
  writeJson({
    ok: false,
    error: 'refresh_failed',
    message: error instanceof Error ? error.message : String(error),
  }, 1);
}

export function isReviewCli(argv = process.argv): boolean {
  return argv.includes('--review-artifacts') || argv.includes('--review-refresh');
}

export async function runReviewCli(argv = process.argv): Promise<void> {
  try {
    loadStartupEnvFiles();
    const config = loadConfig(process.env);
    const dataDir = flag(argv, 'data-dir') || config.dataDir;
    const itemKey = flag(argv, 'item-key') || undefined;
    const slug = flag(argv, 'slug') || undefined;
    const libraryTypeRaw = flag(argv, 'library-type') || undefined;
    const libraryIdRaw = flag(argv, 'library-id');
    const libraryType = libraryTypeRaw === 'user' || libraryTypeRaw === 'group' ? libraryTypeRaw : undefined;
    if (libraryTypeRaw && !libraryType) {
      throw new ReviewArtifactError('invalid_library', 'library-type must be user or group.');
    }
    const libraryId = libraryIdRaw === undefined || libraryIdRaw === ''
      ? undefined
      : Number(libraryIdRaw);
    if (libraryId !== undefined && (!Number.isInteger(libraryId) || libraryId < 0)) {
      throw new ReviewArtifactError('invalid_library', 'library-id must be a non-negative integer.');
    }

    if (argv.includes('--review-artifacts')) {
      const projects = await listReviewArtifacts({
        dataDir,
        itemKey,
        slug,
        libraryType,
        libraryId,
      });
      writeJson({ ok: true, projects });
    }

    if (!slug) throw new ReviewArtifactError('invalid_slug', 'Refresh requires --slug.');
    const logger = createLogger(config.logLevel, config.logFormat);
    applyTlsTrust({ env: process.env, logger });
    const ctx = await buildContext({ ...config, dataDir });
    const resolved = await resolveReviewDirectory({
      dataDir,
      slug,
      libraryType,
      libraryId,
    });
    const result = await refreshReviewDocx(resolved.directory, ctx);
    writeJson({
      ok: true,
      slug: resolved.libraryDir ? result.artifacts.slug : slug,
      library_dir: resolved.libraryDir,
      draft_path: result.draft_path,
      docx_path: result.docx_path,
      audit_path: result.audit_path,
      citation_count: result.citation_count,
      reference_count: result.reference_count,
      style: result.style,
      locale: result.locale,
      artifacts: result.artifacts,
      summary: `Re-exported ${result.citation_count} citation(s) to ${result.docx_path}.`,
    });
  } catch (error) {
    fail(error);
  }
}

function isDirectEntry(): boolean {
  return /(?:^|[\\/])review-cli\.(?:ts|js|mjs)$/.test(process.argv[1] ?? '');
}

// `tsx src/review-cli.ts` must run the same CLI as `node bundle/index.mjs`.
if (isDirectEntry() && isReviewCli()) {
  void runReviewCli();
}
