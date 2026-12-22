import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

function load() {
  const scope = vm.createContext({});
  vm.runInContext(source("src/data-dir.js"), scope, { filename: "data-dir.js" });
  vm.runInContext(source("src/agent-chat-launcher.js"), scope, { filename: "agent-chat-launcher.js" });
  return scope;
}

test("candidate Node paths include GUI-missing Homebrew, nvm, and Windows locations", () => {
  const { LiteratureAgentChatLauncher } = load();
  const mac = LiteratureAgentChatLauncher.candidateNodePaths({
    isWin: false,
    home: "/Users/alice",
    env: (key) => (key === "PATH" ? "/usr/bin:/bin" : ""),
    join: (...parts) => parts.join("/").replace(/\/+/g, "/"),
    listDir: () => ["v22.14.0"],
  });
  assert.equal(mac.includes("/opt/homebrew/bin/node"), true);
  assert.equal(mac.includes("/Users/alice/.volta/bin/node"), true);
  assert.equal(mac.includes("/Users/alice/.nvm/versions/node/v22.14.0/bin/node"), true);

  const win = LiteratureAgentChatLauncher.candidateNodePaths({
    isWin: true,
    home: "C:\\Users\\a",
    env: (key) => ({ PATH: "C:\\Windows\\System32", ProgramFiles: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" }[key] || ""),
    join: (...parts) => parts.join("\\"),
  });
  assert.equal(win.some((path) => path.toLowerCase().includes("nodejs\\node.exe")), true);
});

test("ensureStarted reports a missing Node.js without claiming CLIs are absent", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/tmp/data",
    join: (...parts) => parts.join("/"),
    exists: async () => false,
    health: async () => ({ state: "helper_down", reason: "missing" }),
    findNode: async () => null,
  });
  const result = await launcher.ensureStarted();
  assert.equal(result.ok, false);
  assert.equal(result.reason, "node_missing");
  assert.match(result.actionUrl, /nodejs\.org/);
});

test("ensureStarted copies the bundled helper, spawns it hidden, and waits for health", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const files = new Map();
  let spawned = null;
  let running = false;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async (path) => files.has(path) || path === "/usr/local/bin/node",
    findNode: async () => "/usr/local/bin/node",
    readBundledHelper: async () => "export default 1;\n",
    writeHelper: async (path, contents) => { files.set(path, contents); },
    spawnHelper: async (plan) => { spawned = plan; running = true; },
    health: async () => (running ? { state: "ready" } : { state: "helper_down" }),
  });
  const result = await launcher.ensureStarted({ timeoutMs: 1000 });
  assert.equal(result.ok, true);
  assert.equal(spawned.hidden, true);
  assert.equal(spawned.nodePath, "/usr/local/bin/node");
  assert.equal(spawned.helperPath, "/data/agent-chat/helper/index.mjs");
  assert.equal(files.get("/data/agent-chat/helper/index.mjs"), "export default 1;\n");
});

test("ensureStarted is a no-op when the helper is already healthy", async () => {
  const { LiteratureAgentChatLauncher } = load();
  let spawned = 0;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async () => true,
    health: async () => ({ state: "ready" }),
    spawnHelper: async () => { spawned += 1; },
  });
  const result = await launcher.ensureStarted();
  assert.equal(result.ok, true);
  assert.equal(result.alreadyRunning, true);
  assert.equal(spawned, 0);
});

test("Node version gate rejects 22.12 and accepts 22.13", () => {
  const { LiteratureAgentChatLauncher } = load();
  assert.equal(LiteratureAgentChatLauncher.nodeVersionOk(LiteratureAgentChatLauncher.parseNodeVersion("v22.12.0")), false);
  assert.equal(LiteratureAgentChatLauncher.nodeVersionOk(LiteratureAgentChatLauncher.parseNodeVersion("v22.13.0")), true);
});
