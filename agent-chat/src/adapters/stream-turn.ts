import type { ChildProcess } from 'node:child_process';
import { killProcessTree, spawnStreaming } from '../spawn.js';
import { parseJsonLine, splitJsonl } from './jsonl.js';
import type { AdapterEvent, StartTurnOptions } from './types.js';

export function runStreamingTurn(options: {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  turn: StartTurnOptions;
  eventsFromJson: (value: unknown) => AdapterEvent[];
  firstDisallowed: (events: AdapterEvent[]) => string | null;
  setCancel: (cancel: (() => void) | null) => void;
}): Promise<{ finalText: string; structured?: unknown }> {
  return new Promise((resolve, reject) => {
    const child: ChildProcess = spawnStreaming(options.command, options.args, {
      cwd: options.cwd,
      env: options.env,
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
      options.setCancel(null);
      killProcessTree(child);
      reject(error);
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      options.setCancel(null);
      resolve({ finalText, structured });
    };
    options.setCancel(() => fail(Object.assign(new Error('cancelled'), { code: 'cancelled' })));
    const whole = setTimeout(
      () => fail(Object.assign(new Error('turn timeout'), { code: 'timeout' })),
      options.turn.timeoutMs,
    );
    const first = setTimeout(() => {
      if (!sawToken) fail(Object.assign(new Error('first token timeout'), { code: 'first_token_timeout' }));
    }, options.turn.firstTokenTimeoutMs);
    const handleLine = (line: string) => {
      const parsed = parseJsonLine(line);
      if (parsed == null) return;
      const events = options.eventsFromJson(parsed);
      const denied = options.firstDisallowed(events);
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
        options.turn.onEvent(event);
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
}
