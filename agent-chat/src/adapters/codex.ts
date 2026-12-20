import { homedir } from 'node:os';
import { denyReason } from '../allowlist.js';
import { assertDedicatedCodexHome, prepareDedicatedCodexHome } from '../codex-home.js';
import { discoverCli } from '../discovery.js';
import { helperLog } from '../log.js';
import { buildTurnPrompt } from '../prompt.js';
import { parseVersion, runCli } from '../run-cli.js';
import { killProcessTree, spawnStreaming } from '../spawn.js';
import { codexEventsFromJson, firstDisallowedCodexTool } from './codex-parse.js';
import { parseJsonLine, splitJsonl } from './jsonl.js';
import type { AgentAdapter, AuthStatus, DetectResult, StartTurnOptions } from './types.js';

export interface CodexAdapterOptions {
  dataDir: string;
  pluginRoot: string;
  nodePath: string;
  overridePath?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

function isolatedEnv(base: NodeJS.ProcessEnv, codexHome: string): NodeJS.ProcessEnv {
  return {
    ...base,
    CODEX_HOME: codexHome,
  };
}

export function createCodexAdapter(options: CodexAdapterOptions): AgentAdapter {
  let activeCancel: (() => void) | null = null;
  const home = options.home ?? homedir();

  const resolvePath = () =>
    discoverCli({
      id: 'codex',
      overridePath: options.overridePath ?? options.env?.AGENT_CHAT_CODEX_PATH ?? process.env.AGENT_CHAT_CODEX_PATH,
      env: options.env ?? process.env,
      home,
    }).path;

  const ensureHome = () =>
    prepareDedicatedCodexHome({
      dataDir: options.dataDir,
      nodePath: options.nodePath,
      pluginRoot: options.pluginRoot,
      home,
    });

  return {
    id: 'codex',
    async detect(): Promise<DetectResult> {
      const path = resolvePath();
      if (!path) return { cli_found: false, path: null, version: null };
      try {
        const result = await runCli(path, ['--version'], { env: options.env ?? process.env, timeoutMs: 8_000 });
        return { cli_found: true, path, version: parseVersion(`${result.stdout}\n${result.stderr}`) };
      } catch {
        return { cli_found: true, path, version: null };
      }
    },
    async authStatus(): Promise<AuthStatus> {
      const path = resolvePath();
      if (!path) return { logged_in: false, method: null };
      try {
        const codexHome = ensureHome();
        const result = await runCli(path, ['login', 'status'], {
          env: isolatedEnv(options.env ?? process.env, codexHome),
          timeoutMs: 8_000,
        });
        return { logged_in: result.status === 0, method: result.status === 0 ? 'codex' : 'none' };
      } catch {
        return { logged_in: false, method: null };
      }
    },
    cancel() {
      activeCancel?.();
    },
    startTurn(turn: StartTurnOptions) {
      return new Promise((resolve, reject) => {
        const path = resolvePath();
        if (!path) {
          reject(Object.assign(new Error('Codex CLI is not installed'), { code: 'cli_missing' }));
          return;
        }
        let codexHome: string;
        try {
          codexHome = ensureHome();
          assertDedicatedCodexHome(codexHome, home);
        } catch (error) {
          reject(error);
          return;
        }
        const prompt = buildTurnPrompt(turn.context);
        const args = ['exec', '--json', '--sandbox', 'read-only', '--skip-git-repo-check', '-C', turn.sessionDir, prompt];
        helperLog(`starting codex turn ${turn.turnId}`);
        const child = spawnStreaming(path, args, {
          cwd: turn.sessionDir,
          env: isolatedEnv(options.env ?? process.env, codexHome),
        });
        let rest = '';
        let finalText = '';
        let settled = false;
        let sawToken = false;
        const fail = (error: Error) => {
          if (settled) return;
          settled = true;
          activeCancel = null;
          killProcessTree(child);
          reject(error);
        };
        const succeed = () => {
          if (settled) return;
          settled = true;
          activeCancel = null;
          resolve({ finalText });
        };
        activeCancel = () => fail(Object.assign(new Error('cancelled'), { code: 'cancelled' }));
        const whole = setTimeout(() => fail(Object.assign(new Error('turn timeout'), { code: 'timeout' })), turn.timeoutMs);
        const first = setTimeout(() => {
          if (!sawToken) fail(Object.assign(new Error('first token timeout'), { code: 'first_token_timeout' }));
        }, turn.firstTokenTimeoutMs);
        const handleLine = (line: string) => {
          const parsed = parseJsonLine(line);
          if (parsed == null) return;
          const events = codexEventsFromJson(parsed);
          const denied = firstDisallowedCodexTool(events);
          if (denied) {
            fail(Object.assign(new Error(denied), { code: 'allowlist' }));
            return;
          }
          for (const event of events) {
            if (event.type === 'tool') {
              const reason = denyReason(event.name, event.server);
              if (reason) {
                fail(Object.assign(new Error(reason), { code: 'allowlist' }));
                return;
              }
            }
            if (event.type === 'token') sawToken = true;
            if (event.type === 'final') finalText = event.text;
            turn.onEvent(event);
            if (event.type === 'error') {
              fail(Object.assign(new Error(event.message), { code: event.code }));
            }
          }
        };
        child.stdout?.setEncoding('utf8');
        child.stdout?.on('data', (chunk: string) => {
          const split = splitJsonl(rest + chunk);
          rest = split.rest;
          for (const line of split.lines) handleLine(line);
        });
        child.on('error', (error) => {
          clearTimeout(whole);
          clearTimeout(first);
          fail(error);
        });
        child.on('close', () => {
          clearTimeout(whole);
          clearTimeout(first);
          if (rest.trim()) handleLine(rest);
          if (settled) return;
          succeed();
        });
      });
    },
  };
}
