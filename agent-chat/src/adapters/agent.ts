import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANSWER_JSON_SCHEMA } from '../answer-schema.js';
import { assertDedicatedCursorConfigDir, prepareDedicatedCursorConfig } from '../cursor-home.js';
import { discoverCli } from '../discovery.js';
import { assertDedicatedGrokHome, prepareDedicatedGrokHome } from '../grok-home.js';
import { helperLog } from '../log.js';
import { buildTurnPrompt } from '../prompt.js';
import { parseVersion, runCli } from '../run-cli.js';
import { cursorEventsFromJson, firstDisallowedAgentTool, grokEventsFromJson } from './agent-parse.js';
import { runStreamingTurn } from './stream-turn.js';
import type { AgentAdapter, AuthStatus, DetectResult } from './types.js';
import { homedir } from 'node:os';

export type AgentFlavor = 'grok' | 'cursor';

export interface AgentCliAdapterOptions {
  dataDir: string;
  pluginRoot: string;
  nodePath: string;
  overridePath?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
}

export function flavorFromHelp(help: string): AgentFlavor {
  const text = help.toLowerCase();
  if (text.includes('streaming-json') || text.includes('--single')) return 'grok';
  if (text.includes('stream-json') || text.includes('--print')) return 'cursor';
  return 'grok';
}

export function grokDisallowedTools(): string {
  return [
    'web_search',
    'web_fetch',
    'run_terminal_cmd',
    'search_replace',
    'write',
    'read_file',
    'grep',
    'list_dir',
    'Agent',
  ].join(',');
}

export function buildGrokTurnArgs(options: { prompt: string; sessionDir: string; schemaJson: string }): string[] {
  return [
    '--no-auto-update',
    '-p',
    options.prompt,
    '--output-format',
    'streaming-json',
    '--json-schema',
    options.schemaJson,
    '--tools',
    '',
    '--disallowed-tools',
    grokDisallowedTools(),
    '--always-approve',
    '--sandbox',
    'workspace',
    '--cwd',
    options.sessionDir,
  ];
}

export function buildCursorTurnArgs(options: { prompt: string; sessionDir: string }): string[] {
  return [
    '-p',
    '--output-format',
    'stream-json',
    '--stream-partial-output',
    '--approve-mcps',
    '--trust',
    '--workspace',
    options.sessionDir,
    options.prompt,
  ];
}

export function parseWhoami(stdout: string): AuthStatus {
  try {
    const parsed = JSON.parse(stdout) as { isAuthenticated?: boolean; authenticated?: boolean; loggedIn?: boolean };
    const loggedIn = parsed.isAuthenticated === true || parsed.authenticated === true || parsed.loggedIn === true;
    return { logged_in: loggedIn, method: loggedIn ? 'login' : 'none' };
  } catch {
    const signedOut = /not\s+(?:logged|authenticated|signed)|signed out|logged out|unauthenticated/i.test(stdout);
    const loggedIn = !signedOut && /logged in|authenticated|signed in/i.test(stdout);
    return { logged_in: loggedIn, method: loggedIn ? 'login' : 'none' };
  }
}

export function createAgentCliAdapter(options: AgentCliAdapterOptions): AgentAdapter {
  let activeCancel: (() => void) | null = null;
  let flavorCache: { path: string; flavor: AgentFlavor } | null = null;
  const home = options.home ?? homedir();
  const env = () => options.env ?? process.env;

  const resolvePath = () =>
    discoverCli({
      id: 'agent',
      overridePath: options.overridePath ?? env().AGENT_CHAT_AGENT_PATH ?? process.env.AGENT_CHAT_AGENT_PATH,
      env: env(),
      home,
    }).path;

  const detectFlavor = async (path: string): Promise<AgentFlavor> => {
    if (flavorCache?.path === path) return flavorCache.flavor;
    try {
      const result = await runCli(path, ['--help'], { env: env(), timeoutMs: 8_000 });
      const flavor = flavorFromHelp(`${result.stdout}\n${result.stderr}`);
      flavorCache = { path, flavor };
      return flavor;
    } catch {
      flavorCache = { path, flavor: 'grok' };
      return 'grok';
    }
  };

  const prepareHome = (flavor: AgentFlavor): { grokHome?: string; cursorConfig?: string } => {
    if (flavor === 'cursor') {
      const cursorConfig = prepareDedicatedCursorConfig({
        dataDir: options.dataDir,
        nodePath: options.nodePath,
        pluginRoot: options.pluginRoot,
        home,
      });
      assertDedicatedCursorConfigDir(cursorConfig, home);
      return { cursorConfig };
    }
    const grokHome = prepareDedicatedGrokHome({
      dataDir: options.dataDir,
      nodePath: options.nodePath,
      pluginRoot: options.pluginRoot,
      home,
    });
    assertDedicatedGrokHome(grokHome, home);
    return { grokHome };
  };

  const isolatedEnv = (flavor: AgentFlavor, homes: { grokHome?: string; cursorConfig?: string }): NodeJS.ProcessEnv => {
    const next = { ...env() };
    if (flavor === 'cursor' && homes.cursorConfig) {
      next.CURSOR_CONFIG_DIR = homes.cursorConfig;
    }
    if (flavor === 'grok' && homes.grokHome) {
      next.GROK_HOME = homes.grokHome;
    }
    return next;
  };

  return {
    id: 'agent',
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
        const flavor = await detectFlavor(path);
        const homes = prepareHome(flavor);
        const args = flavor === 'cursor' ? ['status', '--format', 'json'] : ['whoami', '--format', 'json'];
        const result = await runCli(path, args, { env: isolatedEnv(flavor, homes), timeoutMs: 8_000 });
        const parsed = parseWhoami(result.stdout);
        if (parsed.logged_in) return parsed;
        if (flavor === 'grok' && env().XAI_API_KEY?.trim()) return { logged_in: true, method: 'api_key' };
        if (flavor === 'cursor' && env().CURSOR_API_KEY?.trim()) return { logged_in: true, method: 'api_key' };
        return parsed;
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
          throw Object.assign(new Error('Grok Build / Cursor Agent CLI is not installed'), { code: 'cli_missing' });
        }
        const flavor = await detectFlavor(path);
        const homes = prepareHome(flavor);
        const schemaJson = JSON.stringify(ANSWER_JSON_SCHEMA);
        writeFileSync(join(turn.sessionDir, 'answer-schema.json'), `${schemaJson}\n`, 'utf8');
        const prompt = buildTurnPrompt(turn.context);
        const args =
          flavor === 'cursor'
            ? buildCursorTurnArgs({ prompt, sessionDir: turn.sessionDir })
            : buildGrokTurnArgs({ prompt, sessionDir: turn.sessionDir, schemaJson });
        helperLog(`starting ${flavor} agent turn ${turn.turnId}`);
        return runStreamingTurn({
          command: path,
          args,
          cwd: turn.sessionDir,
          env: isolatedEnv(flavor, homes),
          turn,
          eventsFromJson: flavor === 'cursor' ? cursorEventsFromJson : grokEventsFromJson,
          firstDisallowed: firstDisallowedAgentTool,
          setCancel: (cancel) => {
            activeCancel = cancel;
          },
        });
      })();
    },
  };
}
