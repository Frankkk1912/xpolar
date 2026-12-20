import { spawnStreaming } from './spawn.js';

export interface CliCapture {
  status: number | null;
  stdout: string;
  stderr: string;
}

export function runCli(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {},
): Promise<CliCapture> {
  return new Promise((resolve, reject) => {
    const child = spawnStreaming(command, args, {
      cwd: options.cwd,
      env: options.env,
      detached: false,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
    }, options.timeoutMs ?? 15_000);
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

export function parseVersion(output: string): string | null {
  const match = output.match(/(\d+\.\d+(?:\.\d+)?(?:[-+][A-Za-z0-9.]+)?)/);
  return match?.[1] ?? (output.trim() || null);
}
