import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startHelper, type StartedHelper } from '../src/helper.js';
import { dedicatedCodexHome } from '../src/paths.js';
import { authHeaders, fakeAgent, fakeClaude, fakeCodex, fakeGemini, readSse, repoRoot, tempDir } from './helpers.js';

const helpers: StartedHelper[] = [];

afterEach(async () => {
  while (helpers.length) {
    const helper = helpers.pop();
    if (helper) await helper.close();
  }
});

async function boot(env: NodeJS.ProcessEnv = {}, timeouts?: { turn?: number; first?: number }) {
  const dataDir = tempDir('xpolar-http-');
  const helper = await startHelper({
    dataDir,
    pluginRoot: repoRoot,
    claudePath: fakeClaude,
    codexPath: fakeCodex,
    agentPath: fakeAgent,
    geminiPath: fakeGemini,
    env: { ...process.env, GEMINI_API_KEY: 'test-gemini-login', ...env, LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir },
    turnTimeoutMs: timeouts?.turn ?? 8_000,
    firstTokenTimeoutMs: timeouts?.first ?? 4_000,
  });
  helpers.push(helper);
  return helper;
}

function turnBody(agent: 'claude' | 'codex' | 'agent' | 'gemini') {
  return {
    agent,
    item_key: 'ABCD1234',
    title: 'Synthetic methods note',
    question: 'What did they find?',
    locale: 'en',
  };
}

describe('loopback helper HTTP/SSE', () => {
  it('reports per-agent health without tokens', async () => {
    const helper = await boot({ FAKE_AUTH: 'in' });
    const denied = await fetch(`http://127.0.0.1:${helper.port}/v1/health`);
    expect(denied.status).toBe(401);
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, { headers: authHeaders(helper.token) });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      mcp_ready: boolean;
      agents: Array<{ id: string; cli_found: boolean; logged_in: boolean; version: string | null; path: string | null }>;
    };
    expect(body.mcp_ready).toBe(true);
    expect(body.agents.map((agent) => agent.id)).toEqual(['claude', 'codex', 'agent', 'gemini']);
    expect(body.agents.every((agent) => agent.cli_found && agent.logged_in && agent.path && agent.version)).toBe(true);
    expect(JSON.stringify(body)).not.toContain(helper.token);
  });

  it('allows a Zotero chrome Origin and still rejects a web Origin', async () => {
    const helper = await boot({ FAKE_AUTH: 'in' });
    const allowed = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, {
      headers: { ...authHeaders(helper.token), origin: 'chrome://zotero' },
    });
    expect(allowed.status).toBe(200);
    const blocked = await fetch(`http://127.0.0.1:${helper.port}/v1/health`, {
      headers: { ...authHeaders(helper.token), origin: 'https://example.invalid' },
    });
    expect(blocked.status).toBe(403);
    expect(await blocked.json()).toEqual({ error: 'origin_rejected' });
  });

  it('streams a Claude turn and a Codex turn as structured answers', async () => {
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'ok' });
    for (const agent of ['claude', 'codex', 'agent', 'gemini'] as const) {
      const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
        method: 'POST',
        headers: authHeaders(helper.token),
        body: JSON.stringify(turnBody(agent)),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toMatch(/text\/event-stream/);
      const events = await readSse(response);
      expect(events.some((event) => event.event === 'token')).toBe(true);
      expect(events.some((event) => event.event === 'tool')).toBe(true);
      expect(events.some((event) => event.event === 'card')).toBe(true);
      const done = events.find((event) => event.event === 'done')?.data as { unverified: boolean; answer: { cards: unknown[] } };
      expect(done.unverified).toBe(false);
      expect(done.answer.cards).toHaveLength(1);
    }
  });

  it('rejects a second in-flight turn and supports cancel', async () => {
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'hang' }, { turn: 10_000, first: 8_000 });
    const first = fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('claude')),
    });
    const started = await first;
    expect(started.status).toBe(200);
    const reader = started.body?.getReader();
    const chunk = await reader?.read();
    const text = new TextDecoder().decode(chunk?.value);
    const turnId = /"turn_id":"([^"]+)"/.exec(text)?.[1];
    expect(turnId).toBeTruthy();
    const busy = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('codex')),
    });
    expect(busy.status).toBe(409);
    const cancelled = await fetch(`http://127.0.0.1:${helper.port}/v1/turns/${turnId}`, {
      method: 'DELETE',
      headers: authHeaders(helper.token),
    });
    expect(cancelled.status).toBe(200);
    await reader?.cancel();
  });

  it('times out a hung CLI', async () => {
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'hang' }, { turn: 400, first: 400 });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('codex')),
    });
    const events = await readSse(response);
    expect(events.some((event) => event.event === 'error')).toBe(true);
    const error = events.find((event) => event.event === 'error')?.data as { code: string };
    expect(['timeout', 'first_token_timeout']).toContain(error.code);
  });

  it('cancels the turn when a CLI emits a tool outside the allowlist', async () => {
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'disallowed' });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('claude')),
    });
    const events = await readSse(response);
    const error = events.find((event) => event.event === 'error')?.data as { code: string };
    expect(error.code).toBe('allowlist');
  });

  it('returns unverified prose when the final message fails schema validation', async () => {
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'invalid' });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('codex')),
    });
    const events = await readSse(response);
    const done = events.find((event) => event.event === 'done')?.data as { unverified: boolean; cards: unknown[] };
    expect(done.unverified).toBe(true);
    expect(done.cards).toEqual([]);
  });

  it('spawns Claude with strict MCP config, empty built-in tools, and the read-only allowlist', async () => {
    const argvLog = join(tempDir('xpolar-claude-argv-'), 'claude.jsonl');
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'ok', FAKE_ARGV_LOG: argvLog });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('claude')),
    });
    await readSse(response);
    const lines = readFileSync(argvLog, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { argv: string[] });
    const turn = lines.find((line) => line.argv.includes('-p'));
    expect(turn?.argv).toContain('--strict-mcp-config');
    expect(turn?.argv).toContain('--output-format');
    expect(turn?.argv).toContain('stream-json');
    const toolsAt = turn?.argv.indexOf('--tools') ?? -1;
    expect(turn?.argv[toolsAt + 1]).toBe('');
    expect(turn?.argv).toContain('mcp__ai4s-literature-zotero__zotero_get_fulltext');
    expect(turn?.argv).toContain('WebFetch');
    expect(turn?.argv.join(' ')).not.toContain('ai4s-literature-fulltext');
  });

  it('rejects Claude and Codex web tools', async () => {
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'web' });
    for (const agent of ['claude', 'codex', 'agent', 'gemini'] as const) {
      const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
        method: 'POST',
        headers: authHeaders(helper.token),
        body: JSON.stringify(turnBody(agent)),
      });
      const events = await readSse(response);
      const error = events.find((event) => event.event === 'error')?.data as { code: string };
      expect(error.code).toBe('allowlist');
    }
  });

  it('runs Codex with a dedicated CODEX_HOME and never the default home', async () => {
    const argvLog = join(tempDir('xpolar-argv-'), 'codex.jsonl');
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'ok', FAKE_ARGV_LOG: argvLog });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('codex')),
    });
    await readSse(response);
    const lines = readFileSync(argvLog, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { argv: string[]; codexHome: string | null });
    const exec = lines.find((line) => line.argv[0] === 'exec');
    expect(exec?.argv).toContain('--json');
    expect(exec?.argv).toContain('read-only');
    expect(exec?.codexHome).toBe(dedicatedCodexHome(helper.dataDir));
    expect(exec?.codexHome?.includes('.codex')).toBe(false);
  });

  it('runs the agent CLI with a dedicated GROK_HOME and never ~/.grok', async () => {
    const argvLog = join(tempDir('xpolar-agent-argv-'), 'agent.jsonl');
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'ok', FAKE_ARGV_LOG: argvLog });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('agent')),
    });
    await readSse(response);
    const lines = readFileSync(argvLog, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { argv: string[]; grokHome: string | null });
    const turn = lines.find((line) => line.argv.includes('-p'));
    expect(turn?.argv).toContain('streaming-json');
    expect(turn?.argv).toContain('--json-schema');
    expect(turn?.grokHome).toBe(join(helper.dataDir, 'agent-chat', 'grok-home'));
    expect(turn?.grokHome?.endsWith(`${join('.grok')}`)).toBe(false);
  });

  it('runs Gemini with GEMINI_CLI_HOME under the data dir and never ~/.gemini', async () => {
    const argvLog = join(tempDir('xpolar-gemini-argv-'), 'gemini.jsonl');
    const helper = await boot({ FAKE_AUTH: 'in', FAKE_MODE: 'ok', FAKE_ARGV_LOG: argvLog });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('gemini')),
    });
    await readSse(response);
    const lines = readFileSync(argvLog, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { argv: string[]; geminiHome: string | null });
    const turn = lines.find((line) => line.argv.includes('-p'));
    expect(turn?.argv).toContain('stream-json');
    expect(turn?.argv).toContain('--allowed-mcp-server-names');
    expect(turn?.geminiHome).toBe(join(helper.dataDir, 'agent-chat', 'gemini-home'));
    expect(turn?.geminiHome?.includes(`${join('.gemini')}`)).toBe(false);
  });

  it('does not fall through to the other CLI when the selected agent is signed out', async () => {
    const helper = await boot({ FAKE_AUTH: 'out' });
    const response = await fetch(`http://127.0.0.1:${helper.port}/v1/turns`, {
      method: 'POST',
      headers: authHeaders(helper.token),
      body: JSON.stringify(turnBody('claude')),
    });
    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe('signed_out');
  });
});
