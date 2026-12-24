import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AgentAdapter } from './adapters/types.js';
import { validateChatAnswer, validateChatAnswerText } from './answer-schema.js';
import { createHealthCache, HEALTH_CACHE_TTL_MS } from './health.js';
import { helperLog } from './log.js';
import { extractBearer, tokensEqual } from './pairing.js';
import { sessionsDir } from './paths.js';
import { parseTurnRequest } from './turn-request.js';
import type { AgentId } from './discovery.js';
import {
  assertSafeItemKey,
  assertSafeSlug,
  createSlugLock,
  listReviewArtifacts,
  refreshReviewViaRuntime,
  ReviewRequestError,
  type RefreshReviewFn,
} from './reviews.js';

const MAX_BODY = 64 * 1024;

export interface HelperServerOptions {
  dataDir: string;
  token: string;
  pluginRoot: string | null;
  adapters: Record<AgentId, AgentAdapter>;
  turnTimeoutMs: number;
  firstTokenTimeoutMs: number;
  nodePath?: string;
  refreshReview?: RefreshReviewFn;
  healthCacheTtlMs?: number;
  helperBuild?: string;
  requestShutdown?: () => void;
}

interface ActiveTurn {
  id: string;
  adapter: AgentAdapter;
  abort: AbortController;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = `${JSON.stringify(body)}\n`;
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function writeSse(res: ServerResponse, event: string, data: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function isLoopback(req: IncomingMessage): boolean {
  const addr = req.socket.remoteAddress ?? '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function hostAllowed(req: IncomingMessage): boolean {
  const host = (req.headers.host ?? '').split(':')[0]?.toLowerCase();
  return host === '127.0.0.1' || host === 'localhost';
}

/** Zotero's privileged add-on requests send a chrome:// Origin. Web pages stay blocked. */
export function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const value = origin.trim().toLowerCase();
  if (!value || value === 'null') return true;
  return value.startsWith('chrome://') || value.startsWith('resource://') || value.startsWith('moz-extension://');
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > MAX_BODY) throw Object.assign(new Error('request too large'), { status: 413 });
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function authorized(req: IncomingMessage, token: string): boolean {
  const bearer = extractBearer(typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  const headerToken = typeof req.headers['x-xpolar-helper-token'] === 'string' ? req.headers['x-xpolar-helper-token'] : null;
  const provided = bearer ?? headerToken;
  return Boolean(provided && tokensEqual(provided, token));
}

export function createHelperServer(options: HelperServerOptions): Server {
  let active: ActiveTurn | null = null;
  const healthCache = createHealthCache(options.healthCacheTtlMs ?? HEALTH_CACHE_TTL_MS);

  const cancelActive = (id?: string) => {
    if (!active) return false;
    if (id && active.id !== id) return false;
    active.adapter.cancel();
    active.abort.abort();
    return true;
  };

  const withSlugLock = createSlugLock();
  const refreshReview = options.refreshReview ?? refreshReviewViaRuntime;

  const server = createServer(async (req, res) => {
    try {
      if (!isLoopback(req) || !hostAllowed(req)) {
        sendJson(res, 403, { error: 'loopback_only' });
        return;
      }
      if (!originAllowed(typeof req.headers.origin === 'string' ? req.headers.origin : undefined)) {
        sendJson(res, 403, { error: 'origin_rejected' });
        return;
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'cache-control': 'no-store' });
        res.end();
        return;
      }
      if (!authorized(req, options.token)) {
        sendJson(res, 401, { error: 'unauthorized' });
        return;
      }

      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/v1/health') {
        const refresh = url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true';
        const health = await healthCache.get(
          [options.adapters.claude, options.adapters.codex, options.adapters.agent, options.adapters.gemini],
          options.pluginRoot,
          { refresh },
        );
        sendJson(res, 200, { ...health, helper_build: options.helperBuild ?? '' });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/v1/shutdown') {
        sendJson(res, 200, { ok: true });
        options.requestShutdown?.();
        return;
      }

      if (req.method === 'GET' && url.pathname === '/v1/reviews') {
        try {
          const itemKeyRaw = url.searchParams.get('item_key');
          const slugRaw = url.searchParams.get('slug');
          const libraryTypeRaw = url.searchParams.get('library_type');
          const libraryIdRaw = url.searchParams.get('library_id');
          if (!itemKeyRaw && !slugRaw) {
            sendJson(res, 400, { error: 'invalid_query', message: 'Pass item_key or slug.' });
            return;
          }
          const itemKey = itemKeyRaw ? assertSafeItemKey(itemKeyRaw) : undefined;
          const slug = slugRaw ? assertSafeSlug(slugRaw) : undefined;
          const libraryType = libraryTypeRaw === 'user' || libraryTypeRaw === 'group' ? libraryTypeRaw : undefined;
          if (libraryTypeRaw && !libraryType) {
            sendJson(res, 400, { error: 'invalid_library', message: 'library_type must be user or group.' });
            return;
          }
          const libraryId = libraryIdRaw == null || libraryIdRaw === '' ? undefined : Number(libraryIdRaw);
          const projects = await listReviewArtifacts({
            dataDir: options.dataDir,
            itemKey,
            slug,
            libraryType,
            libraryId,
          });
          sendJson(res, 200, { ok: true, projects });
        } catch (error) {
          if (error instanceof ReviewRequestError) {
            sendJson(res, error.status, { error: error.code, message: error.message });
            return;
          }
          throw error;
        }
        return;
      }

      if (req.method === 'POST' && url.pathname === '/v1/reviews/refresh') {
        let body: unknown;
        try {
          body = JSON.parse(await readBody(req));
        } catch (error) {
          const status = (error as { status?: number }).status ?? 400;
          sendJson(res, status, { error: 'invalid_json' });
          return;
        }
        try {
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new ReviewRequestError('invalid_json', 'Refresh body must be an object.');
          }
          const payload = body as Record<string, unknown>;
          if (typeof payload.path === 'string' || typeof payload.directory === 'string' || typeof payload.draft_path === 'string') {
            throw new ReviewRequestError('invalid_path', 'Refresh accepts a review slug, not a filesystem path.');
          }
          const slug = assertSafeSlug(payload.slug);
          const libraryType = payload.library_type === 'user' || payload.library_type === 'group'
            ? payload.library_type
            : undefined;
          if (payload.library_type !== undefined && !libraryType) {
            throw new ReviewRequestError('invalid_library', 'library_type must be user or group.');
          }
          const libraryId = payload.library_id === undefined ? undefined : payload.library_id;
          if (libraryId !== undefined && (!Number.isInteger(libraryId) || (libraryId as number) < 0)) {
            throw new ReviewRequestError('invalid_library', 'library_id is invalid.');
          }
          const lockKey = `${libraryType ?? 'any'}-${libraryId ?? 'any'}:${slug}`;
          const result = await withSlugLock(lockKey, () => refreshReview({
            dataDir: options.dataDir,
            pluginRoot: options.pluginRoot,
            slug,
            libraryType,
            libraryId: libraryId as number | undefined,
          }));
          sendJson(res, 200, result);
        } catch (error) {
          if (error instanceof ReviewRequestError) {
            sendJson(res, error.status, { error: error.code, message: error.message });
            return;
          }
          sendJson(res, 500, {
            error: 'refresh_failed',
            message: error instanceof Error ? error.message : String(error),
          });
        }
        return;
      }

      if (req.method === 'POST' && url.pathname === '/v1/turns') {
        if (active) {
          sendJson(res, 409, { error: 'turn_in_flight', turn_id: active.id });
          return;
        }
        if (!options.pluginRoot) {
          sendJson(res, 503, { error: 'mcp_bundle_missing' });
          return;
        }
        let body: unknown;
        try {
          body = JSON.parse(await readBody(req));
        } catch (error) {
          const status = (error as { status?: number }).status ?? 400;
          sendJson(res, status, { error: 'invalid_json' });
          return;
        }
        const parsed = parseTurnRequest(body);
        if (!parsed.ok) {
          sendJson(res, 400, { error: parsed.error });
          return;
        }
        const adapter = options.adapters[parsed.context.agent];
        const detected = await adapter.detect();
        if (!detected.cli_found) {
          sendJson(res, 409, { error: 'cli_missing', agent: parsed.context.agent });
          return;
        }
        const auth = await adapter.authStatus();
        if (!auth.logged_in) {
          sendJson(res, 409, { error: 'signed_out', agent: parsed.context.agent });
          return;
        }

        const turnId = randomUUID();
        const sessionDir = join(sessionsDir(options.dataDir), turnId);
        mkdirSync(sessionDir, { recursive: true, mode: 0o700 });
        const abort = new AbortController();
        active = { id: turnId, adapter, abort };

        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        writeSse(res, 'status', { turn_id: turnId, agent: parsed.context.agent, state: 'started' });

        const onClose = () => {
          if (!res.writableEnded && active?.id === turnId) cancelActive(turnId);
        };
        res.on('close', onClose);

        try {
          const result = await adapter.startTurn({
            turnId,
            context: parsed.context,
            sessionDir,
            pluginRoot: options.pluginRoot,
            nodePath: options.nodePath ?? process.execPath,
            timeoutMs: options.turnTimeoutMs,
            firstTokenTimeoutMs: options.firstTokenTimeoutMs,
            onEvent: (event) => {
              if (event.type === 'token') writeSse(res, 'token', { text: event.text });
              else if (event.type === 'tool') writeSse(res, 'tool', { name: event.name, server: event.server ?? null });
              else if (event.type === 'status') writeSse(res, 'status', { message: event.message });
            },
          });
          const validated = result.structured
            ? validateChatAnswer(result.structured, parsed.context.item_key)
            : validateChatAnswerText(result.finalText, parsed.context.item_key);
          if (validated.ok) {
            for (const card of validated.answer.cards) writeSse(res, 'card', card);
            writeSse(res, 'done', {
              turn_id: turnId,
              unverified: false,
              answer: validated.answer,
              dropped_cards: validated.dropped_cards,
            });
          } else {
            writeSse(res, 'done', {
              turn_id: turnId,
              unverified: true,
              answer_markdown: validated.raw,
              cards: [],
              reason: validated.reason,
            });
          }
        } catch (error) {
          const code = (error as { code?: string }).code ?? 'cli_error';
          writeSse(res, 'error', { turn_id: turnId, code, message: error instanceof Error ? error.message : String(error) });
          writeSse(res, 'done', { turn_id: turnId, cancelled: code === 'cancelled', error: code });
        } finally {
          res.off('close', onClose);
          if (active?.id === turnId) active = null;
          res.end();
        }
        return;
      }

      const cancelMatch = /^\/v1\/turns\/([^/]+)(?:\/cancel)?$/.exec(url.pathname);
      if (cancelMatch && ((req.method === 'DELETE' && !url.pathname.endsWith('/cancel')) || (req.method === 'POST' && url.pathname.endsWith('/cancel')))) {
        const id = decodeURIComponent(cancelMatch[1] ?? '');
        if (!cancelActive(id)) {
          sendJson(res, 404, { error: 'turn_not_found' });
          return;
        }
        sendJson(res, 200, { cancelled: true, turn_id: id });
        return;
      }

      sendJson(res, 404, { error: 'not_found' });
    } catch (error) {
      helperLog(`request failed: ${error instanceof Error ? error.message : String(error)}`, [options.token]);
      if (!res.headersSent) sendJson(res, 500, { error: 'internal' });
      else res.end();
    }
  });

  server.on('close', () => {
    cancelActive();
  });

  return server;
}

export function listenLoopback(server: Server, port = 0): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('helper did not bind a TCP port'));
        return;
      }
      resolve(address.port);
    });
  });
}
