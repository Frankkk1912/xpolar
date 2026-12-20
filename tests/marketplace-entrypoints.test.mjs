// Marketplace / Grok / Cursor plugin installs copy the git tree with no npm
// build. Both MCP servers must launch the committed self-contained bundles.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const readJson = (file) => JSON.parse(read(file));

const BUNDLES = {
  'ai4s-literature-zotero': 'runtime/bundle/index.mjs',
  'ai4s-literature-fulltext': 'fulltext-runtime/bundle/index.mjs',
};

function assertNoDist(file) {
  const text = read(file);
  assert.equal(text.includes('runtime/dist/index.js'), false, `${file} still launches runtime/dist/index.js`);
  assert.equal(text.includes('fulltext-runtime/dist/index.js'), false, `${file} still launches fulltext-runtime/dist/index.js`);
  assert.equal(text.includes('/dist/index.js'), false, `${file} still launches a dist/index.js MCP entry`);
}

test('committed marketplace bundles exist', () => {
  for (const path of Object.values(BUNDLES)) {
    assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), true, `missing ${path}`);
  }
});

test('Grok and Cursor manifests discover mcp.json, which launches the committed bundles', () => {
  const cursor = readJson('.cursor-plugin/plugin.json');
  const agent = readJson('plugin.json');
  assert.equal(cursor.mcpServers, './mcp.json');
  assert.equal(agent.mcpServers, './mcp.json');
  assertNoDist('.cursor-plugin/plugin.json');
  assertNoDist('plugin.json');
  assertNoDist('mcp.json');
  const mcp = readJson('mcp.json').mcpServers;
  for (const [name, bundle] of Object.entries(BUNDLES)) {
    assert.ok(mcp[name], `mcp.json is missing ${name}`);
    assert.ok(mcp[name].args.includes(bundle), `mcp.json ${name} must launch ${bundle}`);
  }
});

test('Codex .mcp.json and CodeBuddy plugin MCP configs launch the same bundles', () => {
  assertNoDist('.mcp.json');
  assertNoDist('.codebuddy-plugin/plugin.json');
  const project = readJson('.mcp.json').mcpServers;
  const buddy = readJson('.codebuddy-plugin/plugin.json').mcpServers;
  for (const [name, bundle] of Object.entries(BUNDLES)) {
    assert.deepEqual(project[name].args, [`./${bundle}`]);
    assert.equal(buddy[name].args[0].endsWith(`/${bundle}`), true);
  }
});

test('release packaging copies Cursor/Grok manifests and the plugin MCP launcher', () => {
  const pack = read('scripts/package-release.mjs');
  assert.match(pack, /\.cursor-plugin/);
  assert.match(pack, /'mcp\.json'/);
  assert.match(pack, /'plugin\.json'/);
  assert.match(pack, /launch-plugin-mcp\.mjs/);
  assert.match(pack, /copyTree\(join\(repoRoot, 'assets'\)/);
  assert.equal(readJson('.cursor-plugin/plugin.json').logo, 'assets/logo.svg');
  assert.equal(existsSync(new URL('../assets/logo.svg', import.meta.url)), true);
});

test('package-release treats --version as an archive name, not a tagged release', () => {
  const pack = read('scripts/package-release.mjs');
  assert.doesNotMatch(pack, /taggedRelease = Boolean\(args\.version\)/);
  assert.match(pack, /args\.allowPublishedFeed && !taggedRelease/);
  assert.match(pack, /GITHUB_REF \|\| ''\)\.startsWith\('refs\/tags\/v'\)/);
});
