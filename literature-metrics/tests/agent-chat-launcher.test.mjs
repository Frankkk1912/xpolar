import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

function load() {
  const scope = vm.createContext({ setTimeout, clearTimeout });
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
    health: async () => (running
      ? {
        state: "ready",
        health: {
          helper_version: LiteratureAgentChatLauncher.HELPER_VERSION,
          helper_build: LiteratureAgentChatLauncher.sha256Hex("export default 1;\n"),
        },
      }
      : { state: "helper_down" }),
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
  const bundled = "export default 1;\n";
  let spawned = 0;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async () => true,
    readBundledHelper: async () => bundled,
    health: async () => ({
      state: "ready",
      health: {
        helper_version: LiteratureAgentChatLauncher.HELPER_VERSION,
        helper_build: LiteratureAgentChatLauncher.sha256Hex(bundled),
      },
    }),
    spawnHelper: async () => { spawned += 1; },
  });
  const result = await launcher.ensureStarted();
  assert.equal(result.ok, true);
  assert.equal(result.alreadyRunning, true);
  assert.equal(spawned, 0);
});

test("ensureStarted replaces a healthy helper whose build does not match the bundled helper", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const bundled = "export default 2;\n";
  let stopped = 0;
  let spawned = 0;
  let runningBuild = "old-build";
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async (path) => path === "/usr/local/bin/node" || path.endsWith("index.mjs"),
    findNode: async () => "/usr/local/bin/node",
    readBundledHelper: async () => bundled,
    writeHelper: async () => {},
    stopHelper: async () => { stopped += 1; runningBuild = ""; },
    spawnHelper: async () => {
      spawned += 1;
      runningBuild = LiteratureAgentChatLauncher.sha256Hex(bundled);
    },
    health: async () => (runningBuild
      ? {
        state: "ready",
        health: { helper_version: "0.14.1", helper_build: runningBuild },
      }
      : { state: "helper_down" }),
  });
  const result = await launcher.ensureStarted({ timeoutMs: 1000 });
  assert.equal(result.ok, true);
  assert.equal(result.alreadyRunning, false);
  assert.equal(stopped, 1);
  assert.equal(spawned, 1);
});

test("Node version gate rejects 22.12 and accepts 22.13", () => {
  const { LiteratureAgentChatLauncher } = load();
  assert.equal(LiteratureAgentChatLauncher.nodeVersionOk(LiteratureAgentChatLauncher.parseNodeVersion("v22.12.0")), false);
  assert.equal(LiteratureAgentChatLauncher.nodeVersionOk(LiteratureAgentChatLauncher.parseNodeVersion("v22.13.0")), true);
});

test("helper sha256 matches Node crypto for the bundled source", async () => {
  const { createHash } = await import("node:crypto");
  const { LiteratureAgentChatLauncher } = load();
  const sourceText = "export const helper = '更新';\n";
  assert.equal(
    LiteratureAgentChatLauncher.sha256Hex(sourceText),
    createHash("sha256").update(sourceText, "utf8").digest("hex"),
  );
});

test("ensureStarted skips an older Node and uses a later candidate", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const versions = {
    "/usr/bin/node": "v20.11.0",
    "/Users/alice/.nvm/versions/node/v22.14.0/bin/node": "v22.14.0",
  };
  let spawned = null;
  let running = false;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    home: "/Users/alice",
    isWin: false,
    env: (key) => (key === "PATH" ? "/usr/bin:/bin" : ""),
    join: (...parts) => parts.join("/").replace(/\/+/g, "/"),
    listDir: () => ["v20.11.0", "v22.14.0"],
    exists: async (path) => path in versions || path.endsWith("index.mjs"),
    nodeVersion: async (path) => versions[path] || "",
    readBundledHelper: async () => "export default 1;\n",
    writeHelper: async () => {},
    spawnHelper: async (plan) => { spawned = plan; running = true; },
    health: async () => (running
      ? {
        state: "ready",
        health: {
          helper_version: LiteratureAgentChatLauncher.HELPER_VERSION,
          helper_build: LiteratureAgentChatLauncher.sha256Hex("export default 1;\n"),
        },
      }
      : { state: "helper_down" }),
  });
  const result = await launcher.ensureStarted({ timeoutMs: 1000 });
  assert.equal(result.ok, true);
  assert.equal(spawned.nodePath, "/Users/alice/.nvm/versions/node/v22.14.0/bin/node");
});

test("ensureStarted waits for the old helper lock and retries the start", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const bundled = "export default 3;\n";
  const build = LiteratureAgentChatLauncher.sha256Hex(bundled);
  let lockHeld = true;
  let runningBuild = "old-build";
  let spawned = 0;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async (path) => path === "/usr/local/bin/node" || (lockHeld && path.endsWith("helper.lock")) || path.endsWith("index.mjs"),
    findNode: async () => "/usr/local/bin/node",
    readBundledHelper: async () => bundled,
    writeHelper: async () => {},
    stopHelper: async () => { runningBuild = ""; },
    // Health can drop before the old process releases helper.lock.
    helperReleased: async () => !runningBuild,
    spawnHelper: async () => {
      spawned += 1;
      if (lockHeld) return;
      runningBuild = build;
    },
    health: async () => (runningBuild
      ? { state: "ready", health: { helper_version: "0.14.1", helper_build: runningBuild } }
      : { state: "helper_down" }),
  });
  setTimeout(() => { lockHeld = false; }, 250);
  const result = await launcher.ensureStarted({ timeoutMs: 400 });
  assert.equal(result.ok, true);
  assert.equal(spawned >= 2, true);
  assert.equal(runningBuild, build);
});

test("ensureStarted does not treat a leftover old helper as a successful start", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const bundled = "export default 4;\n";
  let killed = 0;
  let runningBuild = "old-build";
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async (path) => path === "/usr/local/bin/node" || path.endsWith("index.mjs"),
    findNode: async () => "/usr/local/bin/node",
    readBundledHelper: async () => bundled,
    writeHelper: async () => {},
    stopHelper: async () => {},
    killHelper: async () => { killed += 1; runningBuild = ""; },
    helperReleased: async () => !runningBuild,
    spawnHelper: async () => {
      if (!runningBuild) runningBuild = LiteratureAgentChatLauncher.sha256Hex(bundled);
    },
    health: async () => (runningBuild
      ? { state: "ready", health: { helper_version: "0.14.1", helper_build: runningBuild } }
      : { state: "helper_down" }),
  });
  const result = await launcher.ensureStarted({ timeoutMs: 500 });
  assert.equal(killed, 1);
  assert.equal(result.ok, true);
  assert.equal(result.health.health.helper_build, LiteratureAgentChatLauncher.sha256Hex(bundled));
});

test("a lock whose pid is dead does not block helper replacement", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const bundled = "export default 5;\n";
  const build = LiteratureAgentChatLauncher.sha256Hex(bundled);
  let spawned = 0;
  let running = false;
  let oldUp = true;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async (path) => path === "/usr/local/bin/node" || path.endsWith("helper.lock") || path.endsWith("index.mjs"),
    readLock: async () => JSON.stringify({ pid: 999999999 }),
    pidAlive: async () => false,
    findNode: async () => "/usr/local/bin/node",
    readBundledHelper: async () => bundled,
    writeHelper: async () => {},
    stopHelper: async () => { oldUp = false; },
    spawnHelper: async () => { spawned += 1; running = true; },
    health: async () => {
      if (running) return { state: "ready", health: { helper_version: "0.14.1", helper_build: build } };
      if (oldUp) return { state: "ready", health: { helper_version: "0.14.1", helper_build: "old-build" } };
      return { state: "helper_down" };
    },
  });
  const result = await launcher.ensureStarted({ timeoutMs: 500 });
  assert.equal(result.ok, true);
  assert.equal(spawned, 1);
});

test("a lock whose pid is alive is still treated as held", async () => {
  const { LiteratureAgentChatLauncher } = load();
  const bundled = "export default 6;\n";
  let spawned = 0;
  let oldUp = true;
  const launcher = LiteratureAgentChatLauncher.create({
    dataDir: "/data",
    join: (...parts) => parts.join("/"),
    exists: async (path) => path.endsWith("helper.lock") || path === "/usr/local/bin/node",
    readLock: async () => JSON.stringify({ pid: 4242 }),
    pidAlive: async (pid) => pid === 4242,
    releaseTimeoutMs: 200,
    findNode: async () => "/usr/local/bin/node",
    readBundledHelper: async () => bundled,
    writeHelper: async () => {},
    health: async () => (oldUp
      ? { state: "ready", health: { helper_version: "0.14.1", helper_build: "old-build" } }
      : { state: "helper_down" }),
    stopHelper: async () => { oldUp = false; },
    spawnHelper: async () => { spawned += 1; },
  });
  const result = await launcher.ensureStarted({ timeoutMs: 200 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "replace_failed");
  assert.equal(spawned, 0);
});

test("launcher escalates a stuck POSIX helper stop to SIGKILL", () => {
  const launcher = source("src/agent-chat-launcher.js");
  assert.match(launcher, /\["-KILL", String\(pid\)\]/);
  assert.match(source("src/agent-chat-launcher.js"), /pidAlive/);
});

test("a failed pid probe is not treated as a dead helper", () => {
  const { LiteratureAgentChatLauncher } = load();
  assert.equal(LiteratureAgentChatLauncher.pidAliveFromProbe({ failed: true }), true);
  assert.equal(LiteratureAgentChatLauncher.pidAliveFromProbe({ platform: "posix", exitCode: 1, failed: false }), false);
  assert.equal(LiteratureAgentChatLauncher.pidAliveFromProbe({ platform: "posix", exitCode: 0, failed: false }), true);
});

test("Windows pid checks use the full tasklist output", () => {
  const { LiteratureAgentChatLauncher } = load();
  assert.equal(LiteratureAgentChatLauncher.pidAliveFromProbe({
    platform: "win32",
    pid: 4242,
    stdout: "\"node.exe\",\"4242\",\"Console\",\"1\",\"12,000 K\"\r\n",
    failed: false,
  }), true);
  assert.equal(LiteratureAgentChatLauncher.pidAliveFromProbe({
    platform: "win32",
    pid: 4242,
    stdout: "INFO: No tasks are running which match the specified criteria.\r\n",
    failed: false,
  }), false);
  const launcher = source("src/agent-chat-launcher.js");
  assert.match(launcher, /await proc\.wait\(\);\s*const stdout = await readStdout\(proc\);/);
  assert.match(launcher, /probeWithNsIProcess\("\/bin\/kill"/);
});

test("launcher reads the packaged helper with the injected fetch fallback", () => {
  const launcher = source("src/agent-chat-launcher.js");
  const bootstrap = source("bootstrap.js");
  assert.match(launcher, /input\.fetch/);
  assert.match(launcher, /getMainWindow/);
  assert.match(bootstrap, /LiteratureAgentChatLauncher\.createDesktop\(\{[\s\S]*fetch: resolveFetch\(\)/);
});
