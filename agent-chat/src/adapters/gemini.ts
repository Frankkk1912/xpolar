import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANSWER_JSON_SCHEMA } from '../answer-schema.js';
import { discoverCli } from '../discovery.js';
import { assertDedicatedGeminiHome, geminiHasLoginMaterial, prepareDedicatedGeminiHome } from '../gemini-home.js';
import { helperLog } from '../log.js';
import { buildTurnPrompt } from '../prompt.js';
import { parseVersion, runCli } from '../run-cli.js';
import { firstDisallowedGeminiTool, geminiEventsFromJson } from './gemini-parse.js';
import { runStreamingTurn } from './stream-turn.js';
import type { AgentAdapter, AuthStatus, DetectResult } from './types.js';
import { MCP_SERVER_ID } from '../version.js';

export interface GeminiAdapterOptions {
  dataDir: string;
  pluginRoot: string;
  nodePath: string;
  overridePath?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

export function buildGeminiTurnArgs(prompt: string): string[] {
  return [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    '--allowed-mcp-server-names',
    MCP_SERVER_ID,
    '--approval-mode',
    'yolo',
    '--skip-trust',
  ];
}

export function createGeminiAdapter(options: GeminiAdapterOptions): AgentAdapter {
  let activeCancel: (() => void) | null = null;
  const home = options.home ?? homedir();
  const env = () => options.env ?? process.env;

  const resolvePath = () =>
    discoverCli({
      id: 'gemini',
      overridePath: options.overridePath ?? env().AGENT_CHAT_GEMINI_PATH ?? process.env.AGENT_CHAT_GEMINI_PATH,
      env: env(),
      home,
    }).path;

  const ensureHome = () =>
    prepareDedicatedGeminiHome({
      dataDir: options.dataDir,
      nodePath: options.nodePath,
      pluginRoot: options.pluginRoot,
      home,
    });

  const isolatedEnv = (geminiHome: string): NodeJS.ProcessEnv => ({
    ...env(),
    GEMINI_CLI_HOME: geminiHome,
  });

  return {
    id: 'gemini',
    async detect(): Promise<DetectResult> {
      const path = resolvePath();
      if (!path) return { cli_found: false, path: null, version: null };
      try {
        const result = await runCli(path, ['--version'], { env: env(), timeoutMs: 8_000 });
        return { cli_found: true, path, version: parseVersion(`${result.stdout}\n${result.stderr}`) };
      } catch {
        return { cli_found: true, path, version: null };
      }
    },
    async authStatus(): Promise<AuthStatus> {
      const path = resolvePath();
      if (!path) return { logged_in: false, method: null };
      try {
        const geminiHome = ensureHome();
        assertDedicatedGeminiHome(geminiHome, home);
        const loggedIn = geminiHasLoginMaterial(geminiHome, isolatedEnv(geminiHome));
        return { logged_in: loggedIn, method: loggedIn ? 'gemini' : 'none' };
      } catch {
        return { logged_in: false, method: null };
      }
    },
    cancel() {
      activeCancel?.();
    },
    startTurn(turn) {
      return (async () => {
        const path = resolvePath();
        if (!path) {
          throw Object.assign(new Error('Gemini CLI is not installed'), { code: 'cli_missing' });
        }
        const geminiHome = ensureHome();
        assertDedicatedGeminiHome(geminiHome, home);
        writeFileSync(join(turn.sessionDir, 'answer-schema.json'), `${JSON.stringify(ANSWER_JSON_SCHEMA)}\n`, 'utf8');
        const prompt = buildTurnPrompt(turn.context);
        helperLog(`starting gemini turn ${turn.turnId}`);
        let assembled = '';
        const result = await runStreamingTurn({
          command: path,
          args: buildGeminiTurnArgs(prompt),
          cwd: turn.sessionDir,
          env: isolatedEnv(geminiHome),
          turn: {
            ...turn,
            onEvent: (event) => {
              if (event.type === 'token') assembled += event.text;
              turn.onEvent(event);
            },
          },
          eventsFromJson: geminiEventsFromJson,
          firstDisallowed: firstDisallowedGeminiTool,
          setCancel: (cancel) => {
            activeCancel = cancel;
          },
        });
        const finalText = assembled || (result.finalText.startsWith('{') ? result.finalText : assembled);
        return { finalText, structured: result.structured };
      })();
    },
  };
}
