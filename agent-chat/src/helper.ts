import { unlinkSync } from 'node:fs';
import type { Server } from 'node:http';
import { createAgentCliAdapter } from './adapters/agent.js';
import { createClaudeAdapter } from './adapters/claude.js';
import { createCodexAdapter } from './adapters/codex.js';
import { createGeminiAdapter } from './adapters/gemini.js';
import { ensurePrivateDir } from './fs-private.js';
import { applyGuiPath } from './gui-path.js';
import { helperBuildIdFromArgv } from './helper-build.js';
import { createHelperServer, listenLoopback } from './http-server.js';
import { acquireInstanceLock, helperHealthOk } from './instance-lock.js';
import { helperLog } from './log.js';
import { createPairingToken, readPairingFile, writePairingFile } from './pairing.js';
import { agentChatDir, defaultDataDir, pairingFilePath } from './paths.js';
import { discoverPluginRoot } from './plugin-root.js';
import { readHelperSettings } from './settings.js';
import type { RefreshReviewFn } from './reviews.js';
import { HELPER_VERSION } from './version.js';

export interface StartedHelper {
  port: number;
  token: string;
  dataDir: string;
  server: Server;
  alreadyRunning?: boolean;
  close: () => Promise<void>;
}

export interface StartHelperOptions {
  dataDir?: string;
  pluginRoot?: string | null;
  env?: NodeJS.ProcessEnv;
  turnTimeoutMs?: number;
  firstTokenTimeoutMs?: number;
  claudePath?: string;
  codexPath?: string;
  agentPath?: string;
  geminiPath?: string;
  refreshReview?: RefreshReviewFn;
  healthCacheTtlMs?: number;
}

export async function startHelper(options: StartHelperOptions = {}): Promise<StartedHelper> {
  const env = options.env ?? process.env;
  applyGuiPath(env, { probeUserPath: env.AGENT_CHAT_SKIP_LOGIN_PATH !== '1' });
  const dataDir = options.dataDir ?? defaultDataDir(env);
  ensurePrivateDir(agentChatDir(dataDir));
  const helperBuild = helperBuildIdFromArgv();
  if (await helperHealthOk(dataDir)) {
    const pairing = readPairingFile(dataDir);
    const sameBuild = !!helperBuild && pairing?.helper_build === helperBuild && pairing.helper_version === HELPER_VERSION;
    if (sameBuild) {
      helperLog('helper already running; leaving the existing instance in place');
      return {
        port: 0,
        token: '',
        dataDir,
        server: null as unknown as Server,
        alreadyRunning: true,
        close: async () => {},
      };
    }
    helperLog('running helper does not match this bundle; refusing to reuse it');
    throw Object.assign(new Error('A different helper build is already running.'), { code: 'helper_stale' });
  }
  const lock = acquireInstanceLock(dataDir);
  if (!lock.acquired) {
    if (await helperHealthOk(dataDir)) {
      const pairing = readPairingFile(dataDir);
      const sameBuild = !!helperBuild && pairing?.helper_build === helperBuild && pairing.helper_version === HELPER_VERSION;
      if (!sameBuild) {
        throw Object.assign(new Error('A different helper build is already running.'), { code: 'helper_stale' });
      }
      return {
        port: 0,
        token: '',
        dataDir,
        server: null as unknown as Server,
        alreadyRunning: true,
        close: async () => {},
      };
    }
    throw Object.assign(new Error('Another helper instance holds the lock.'), { code: 'helper_locked' });
  }
  const settings = readHelperSettings(dataDir);
  const pluginRoot = options.pluginRoot === undefined ? discoverPluginRoot(env) : options.pluginRoot;
  const token = createPairingToken();
  const adapters = {
    claude: createClaudeAdapter({
      overridePath: options.claudePath ?? settings.claude_path ?? env.AGENT_CHAT_CLAUDE_PATH,
      env,
    }),
    codex: createCodexAdapter({
      dataDir,
      pluginRoot: pluginRoot ?? '',
      nodePath: process.execPath,
      overridePath: options.codexPath ?? settings.codex_path ?? env.AGENT_CHAT_CODEX_PATH,
      env,
    }),
    agent: createAgentCliAdapter({
      dataDir,
      pluginRoot: pluginRoot ?? '',
      nodePath: process.execPath,
      overridePath: options.agentPath ?? settings.agent_path ?? env.AGENT_CHAT_AGENT_PATH,
      env,
    }),
    gemini: createGeminiAdapter({
      dataDir,
      pluginRoot: pluginRoot ?? '',
      nodePath: process.execPath,
      overridePath: options.geminiPath ?? settings.gemini_path ?? env.AGENT_CHAT_GEMINI_PATH,
      env,
    }),
  };
  const server = createHelperServer({
    dataDir,
    token,
    pluginRoot,
    adapters,
    turnTimeoutMs: options.turnTimeoutMs ?? Number(env.AGENT_CHAT_TURN_TIMEOUT_MS ?? 180_000),
    firstTokenTimeoutMs: options.firstTokenTimeoutMs ?? Number(env.AGENT_CHAT_FIRST_TOKEN_TIMEOUT_MS ?? 60_000),
    refreshReview: options.refreshReview,
    healthCacheTtlMs: options.healthCacheTtlMs ?? Number(env.AGENT_CHAT_HEALTH_TTL_MS ?? 15_000),
    helperBuild,
    requestShutdown: () => {
      void closeHelper().finally(() => {
        process.exit(0);
      });
    },
  });
  const port = await listenLoopback(server);
  writePairingFile(dataDir, {
    port,
    token,
    pid: process.pid,
    helper_version: HELPER_VERSION,
    helper_build: helperBuild,
  });
  helperLog(`listening on 127.0.0.1:${port}`, [token]);
  let closing: Promise<void> | null = null;
  const closeHelper = () => {
    if (closing) return closing;
    closing = new Promise((resolve, reject) => {
      adapters.claude.cancel();
      adapters.codex.cancel();
      adapters.agent.cancel();
      adapters.gemini.cancel();
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        lock.release();
        try {
          unlinkSync(pairingFilePath(dataDir));
        } catch {
          // pairing file may already be gone
        }
        if (error) reject(error);
        else resolve();
      };
      server.close((error) => finish(error ?? undefined));
      // server.close waits for open connections. Do not hold the lock forever.
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      setTimeout(() => finish(), 1500).unref();
    });
    return closing;
  };
  return {
    port,
    token,
    dataDir,
    server,
    close: closeHelper,
  };
}
