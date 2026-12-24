import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expandWindowsPath, findNodeBinary, guiBinDirs, resolveGuiPath } from '../src/gui-path.js';
import { discoverCli } from '../src/discovery.js';
import { fakeClaude, installFakeBin, tempDir } from './helpers.js';

describe('GUI PATH resolution', () => {
  it('adds Homebrew, nvm, and Volta locations when the GUI PATH is short', () => {
    const home = '/Users/alice';
    const dirs = guiBinDirs({}, 'darwin', home, () => ['v22.13.0', 'v20.0.0']);
    expect(dirs).toContain('/opt/homebrew/bin');
    expect(dirs).toContain('/Users/alice/.volta/bin');
    expect(dirs).toContain('/Users/alice/.nvm/versions/node/v22.13.0/bin');
    const resolved = resolveGuiPath({
      env: { PATH: '/usr/bin:/bin' },
      platform: 'darwin',
      home,
      probeUserPath: false,
      loginPath: '/Users/alice/.nvm/versions/node/v22.13.0/bin:/opt/homebrew/bin',
      readdir: () => ['v22.13.0'],
    });
    expect(resolved.split(':')[0]).toBe('/usr/bin');
    expect(resolved).toContain('/opt/homebrew/bin');
    expect(resolved).toContain('/Users/alice/.nvm/versions/node/v22.13.0/bin');
  });

  it('finds Node and a CLI that live only in a well-known GUI-missing directory', () => {
    const home = tempDir('xpolar-gui-home-');
    const brew = join(home, 'fake-homebrew-bin');
    mkdirSync(brew, { recursive: true });
    const nodePath = installFakeBin(brew, process.platform === 'win32' ? 'node' : 'node', fakeClaude);
    installFakeBin(brew, 'claude', fakeClaude);
    const env = { PATH: process.platform === 'win32' ? 'C:\\Windows\\System32' : '/usr/bin:/bin' };
    const foundNode = findNodeBinary({
      env,
      home,
      platform: process.platform,
      probeUserPath: false,
      loginPath: brew,
    });
    expect(foundNode).toBeTruthy();
    const foundCli = discoverCli({
      id: 'claude',
      env: { PATH: `${env.PATH}${process.platform === 'win32' ? ';' : ':'}${brew}` },
      home,
      platform: process.platform,
    });
    expect(foundCli.path).toBeTruthy();
    expect(nodePath).toBeTruthy();
  });

  it('includes Windows Node install locations', () => {
    const dirs = guiBinDirs(
      { APPDATA: 'C:\\Users\\a\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local', ProgramFiles: 'C:\\Program Files' },
      'win32',
      'C:\\Users\\a',
    );
    expect(dirs.some((dir) => dir.toLowerCase().includes('nodejs'))).toBe(true);
    expect(dirs.some((dir) => dir.toLowerCase().includes('\\npm'))).toBe(true);
  });

  it('expands Windows user PATH variables such as %USERPROFILE% and %APPDATA%', () => {
    const expanded = expandWindowsPath('%USERPROFILE%\\bin;%APPDATA%\\npm;C:\\Tools', {
      USERPROFILE: 'C:\\Users\\a',
      APPDATA: 'C:\\Users\\a\\AppData\\Roaming',
    });
    expect(expanded).toBe('C:\\Users\\a\\bin;C:\\Users\\a\\AppData\\Roaming\\npm;C:\\Tools');
  });
});
