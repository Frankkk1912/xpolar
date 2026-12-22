import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

export function hashHelperSource(contents: string | Buffer): string {
  return createHash('sha256').update(contents).digest('hex');
}

/** Hash the helper script Node was asked to run, so an updated bundle is visible. */
export function helperBuildIdFromArgv(argv: string[] = process.argv, cwd = process.cwd()): string {
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) continue;
    const path = resolve(cwd, arg);
    try {
      if (existsSync(path) && statSync(path).isFile()) return hashHelperSource(readFileSync(path));
    } catch {
      // try the next argument
    }
  }
  return '';
}

export function helperBuildIdForEntry(entry: string): string {
  try {
    return hashHelperSource(readFileSync(entry));
  } catch {
    return helperBuildIdFromArgv();
  }
}
