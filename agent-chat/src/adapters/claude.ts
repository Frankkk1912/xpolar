import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANSWER_JSON_SCHEMA } from '../answer-schema.js';
import { claudeAllowedToolNames, claudeDisallowedToolNames } from '../allowlist.js';
import { discoverCli } from '../discovery.js';
import { helperLog } from '../log.js';
import { writeSessionMcpConfig } from '../mcp-session.js';
import { buildTurnPrompt } from '../prompt.js';
import { parseVersion, runCli } from '../run-cli.js';
import { killProcessTree, spawnStreaming } from '../spawn.js';
import { claudeEventsFromJson, firstDisallowedClaudeTool } from './claude-parse.js';
import { parseJsonLine, splitJsonl } from './jsonl.js';
import type { AgentAdapter, AuthStatus, DetectResult, StartTurnOptions } from './types.js';

export interface ClaudeAdapterOptions {
  overridePath?: string;
  env?: NodeJS.ProcessEnv;
}

function parseClaudeAuth(stdout: string, status: number | null): AuthStatus {
  try {
    const parsed = JSON.parse(stdout) as { loggedIn?: boolean; authMethod?: string };
    const method = typeof parsed.authMethod === 'string' ? parsed.authMethod : null;
    const loggedIn = parsed.loggedIn === true || (status === 0 && method !== null && method !== 'none');
    return { logged_in: Boolean(loggedIn) && method !== 'none', method };
  } catch {
    return { logged_in: status === 0, method: status === 0 ? 'unknown' : 'none' };
  }
}

export function createClaudeAdapter(options: ClaudeAdapterOptions = {}): AgentAdapter {
  let activeCancel: (() => void) | null = null;

  const resolvePath = () =>
    discoverCli({
      id: 'claude',
      overridePath: options.overridePath ?? options.env?.AGENT_CHAT_CLAUDE_PATH ?? process.env.AGENT_CHAT_CLAUDE_PATH,
      env: options.env ?? process.env,
    }).path;

  return {
    id: 'claude',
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
        const result = await runCli(path, ['auth', 'status'], { env: options.env ?? process.env, timeoutMs: 8_000 });
        return parseClaudeAuth(result.stdout, result.status);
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
          reject(Object.assign(new Error('Claude Code is not installed'), { code: 'cli_missing' }));
          return;
        }
        const mcpPath = writeSessionMcpConfig(turn.sessionDir, { nodePath: turn.nodePath, pluginRoot: turn.pluginRoot });
        const schemaPath = join(turn.sessionDir, 'answer-schema.json');
        writeFileSync(schemaPath, `${JSON.stringify(ANSWER_JSON_SCHEMA)}\n`, 'utf8');
        const prompt = buildTurnPrompt(turn.context);
        const args = [
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--include-partial-messages',
          '--strict-mcp-config',
          '--mcp-config',
          mcpPath,
          '--tools',
          '',
          '--permission-mode',
          'dontAsk',
          '--allowedTools',
          ...claudeAllowedToolNames(),
          '--disallowedTools',
          ...claudeDisallowedToolNames(),
          '--json-schema',
          JSON.stringify(ANSWER_JSON_SCHEMA),
          prompt,
        ];
        helperLog(`starting claude turn ${turn.turnId}`);
        const child = spawnStreaming(path, args, {
          cwd: turn.sessionDir,
          env: { ...(options.env ?? process.env) },
        });
        let stdout = '';
        let rest = '';
        let finalText = '';
        let structured: unknown;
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
          resolve({ finalText, structured });
        };
        activeCancel = () => fail(Object.assign(new Error('cancelled'), { code: 'cancelled' }));
        const whole = setTimeout(() => fail(Object.assign(new Error('turn timeout'), { code: 'timeout' })), turn.timeoutMs);
        const first = setTimeout(() => {
          if (!sawToken) fail(Object.assign(new Error('first token timeout'), { code: 'first_token_timeout' }));
        }, turn.firstTokenTimeoutMs);
        const handleLine = (line: string) => {
          const parsed = parseJsonLine(line);
          if (parsed == null) return;
          const events = claudeEventsFromJson(parsed);
          const denied = firstDisallowedClaudeTool(events);
          if (denied) {
            fail(Object.assign(new Error(denied), { code: 'allowlist' }));
            return;
          }
          for (const event of events) {
            if (event.type === 'token') sawToken = true;
            if (event.type === 'final') {
              finalText = event.text;
              structured = event.structured;
            }
            turn.onEvent(event);
            if (event.type === 'error') {
              fail(Object.assign(new Error(event.message), { code: event.code }));
            }
          }
        };
        child.stdout?.setEncoding('utf8');
        child.stdout?.on('data', (chunk: string) => {
          stdout += chunk;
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
          if (!finalText && stdout.trim()) finalText = stdout.trim();
          succeed();
        });
      });
    },
  };
}
