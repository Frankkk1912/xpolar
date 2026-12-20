import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { existsSync } from 'node:fs';
import { extname } from 'node:path';

const BATCH = /\.(?:cmd|bat)$/i;
const CMD_META = /[\s\t"&|<>^()!%]/;
const SCRIPT = /\.(?:mjs|cjs|js)$/i;

export function quoteCmdArg(arg: string): string {
  if (/[\0\r\n]/.test(arg)) throw new Error('command arguments cannot contain newlines');
  if (arg.length === 0) return '""';
  if (!CMD_META.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

export function cmdCommandLine(command: string, args: string[]): string {
  return `"${[command, ...args].map((arg) => quoteCmdArg(arg)).join(' ')}"`;
}

export interface SpawnStreamingOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  detached?: boolean;
}

function resolveSpawn(command: string, args: string[]): { command: string; args: string[]; verbatim: boolean } {
  if (SCRIPT.test(command) || (existsSync(command) && SCRIPT.test(extname(command)))) {
    return { command: process.execPath, args: [command, ...args], verbatim: false };
  }
  if (process.platform !== 'win32') {
    return { command, args, verbatim: false };
  }
  if (BATCH.test(command)) {
    return {
      command: 'cmd.exe',
      args: ['/d', '/s', '/c', cmdCommandLine(command, args)],
      verbatim: true,
    };
  }
  return { command, args, verbatim: false };
}

export function spawnStreaming(command: string, args: string[], options: SpawnStreamingOptions = {}): ChildProcess {
  const plan = resolveSpawn(command, args);
  const spawnOptions: SpawnOptions = {
    cwd: options.cwd,
    env: options.env,
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: options.detached ?? process.platform !== 'win32',
  };
  if (plan.verbatim) spawnOptions.windowsVerbatimArguments = true;
  return spawn(plan.command, plan.args, spawnOptions);
}

export function killProcessTree(child: ChildProcess, graceMs = 400): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // already exited
    }
  }
  setTimeout(() => {
    if (child.exitCode !== null || child.signalCode) return;
    try {
      process.kill(-child.pid!, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // already exited
      }
    }
  }, graceMs).unref();
}
