import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverCli, rebuildPath, wellKnownBinDirs } from '../src/discovery.js';
import { fakeAgent, fakeClaude, fakeCodex, fakeGemini, installFakeBin, tempDir } from './helpers.js';

describe('CLI discovery', () => {
  it('finds claude and codex on PATH', () => {
    const root = tempDir('xpolar-discover-path-');
    const bin = join(root, 'bin');
    installFakeBin(bin, 'claude', fakeClaude);
    installFakeBin(bin, 'codex', fakeCodex);
    const env = { PATH: bin };
    expect(discoverCli({ id: 'claude', env, home: root, platform: process.platform }).path).toBeTruthy();
    expect(discoverCli({ id: 'codex', env, home: root, platform: process.platform }).path).toBeTruthy();
  });

  it('finds the agent and gemini CLIs, including grok as an agent alias', () => {
    const root = tempDir('xpolar-discover-agent-');
    const bin = join(root, 'bin');
    installFakeBin(bin, 'gemini', fakeGemini);
    installFakeBin(bin, 'grok', fakeAgent);
    const env = { PATH: bin };
    expect(discoverCli({ id: 'gemini', env, home: root, platform: process.platform }).path).toBeTruthy();
    expect(discoverCli({ id: 'agent', env, home: root, platform: process.platform }).path).toBeTruthy();
    const agentBin = tempDir('xpolar-discover-agent-name-');
    const named = join(agentBin, 'bin');
    const installed = installFakeBin(named, 'agent', fakeAgent);
    expect(discoverCli({ id: 'agent', env: { PATH: named }, home: agentBin, platform: process.platform }).path).toBe(installed);
  });

  it('finds a CLI in a well-known user bin dir when PATH is empty', () => {
    const home = tempDir('xpolar-discover-home-');
    const localBin = join(home, '.local', 'bin');
    mkdirSync(localBin, { recursive: true });
    const installed = installFakeBin(localBin, 'claude', fakeClaude);
    const found = discoverCli({
      id: 'claude',
      env: { PATH: '' },
      home,
      platform: process.platform === 'win32' ? 'linux' : process.platform,
    });
    if (process.platform === 'win32') {
      const winHome = tempDir('xpolar-discover-win-');
      const npmDir = join(winHome, 'AppData', 'Roaming', 'npm');
      mkdirSync(npmDir, { recursive: true });
      installFakeBin(npmDir, 'codex', fakeCodex);
      const winFound = discoverCli({
        id: 'codex',
        env: { PATH: '', APPDATA: join(winHome, 'AppData', 'Roaming'), LOCALAPPDATA: join(winHome, 'AppData', 'Local') },
        home: winHome,
        platform: 'win32',
      });
      expect(winFound.path).toBeTruthy();
    } else {
      expect(found.path).toBe(installed);
    }
  });

  it('prefers an explicit override path', () => {
    const found = discoverCli({ id: 'claude', overridePath: fakeClaude, env: { PATH: '' } });
    expect(found.path).toBe(fakeClaude);
  });

  it('rebuilds PATH with well-known locations without dropping the current PATH', () => {
    const rebuilt = rebuildPath({ PATH: '/custom/bin' }, 'linux', '/home/alice');
    expect(rebuilt.split(':')[0]).toBe('/custom/bin');
    expect(wellKnownBinDirs({}, 'darwin', '/Users/alice')).toContain('/opt/homebrew/bin');
    expect(wellKnownBinDirs({ APPDATA: 'C:\\Users\\a\\AppData\\Roaming' }, 'win32', 'C:\\Users\\a').some((dir) => dir.includes('npm'))).toBe(
      true,
    );
  });
});
