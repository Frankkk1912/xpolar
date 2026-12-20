import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

function loadClient() {
  const scope = vm.createContext({
    TextDecoder,
    TextEncoder,
    AbortController,
    fetch,
    URL,
  });
  vm.runInContext(source("src/data-dir.js"), scope, { filename: "data-dir.js" });
  vm.runInContext(source("src/agent-chat-client.js"), scope, { filename: "agent-chat-client.js" });
  return scope;
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(address.port);
    });
    server.on("error", reject);
  });
}

function close(server) {
  return new Promise((resolve) => {
    if (typeof server.closeAllConnections === "function") server.closeAllConnections();
    server.close(() => resolve());
  });
}

function writePairing(dataDir, record) {
  mkdirSync(join(dataDir, "agent-chat"), { recursive: true });
  writeFileSync(join(dataDir, "agent-chat", "helper.json"), JSON.stringify(record, null, 2) + "\n");
}

function sse(events) {
  return events.map((entry) => `event: ${entry.event}\ndata: ${JSON.stringify(entry.data)}\n\n`).join("");
}

async function withHelper(handler, run) {
  const server = createServer(handler);
  const port = await listen(server);
  try { return await run(port); }
  finally { await close(server); }
}

test("pairing file lives under literature-zotero-mcp on Windows, macOS, and Linux", () => {
  const { LiteratureDataDir, LiteratureAgentChatClient } = loadClient();
  const cases = [
    { platform: "win32", env: { APPDATA: "C:\\Users\\me\\AppData\\Roaming" }, home: "C:\\Users\\me",
      expected: "C:\\Users\\me\\AppData\\Roaming\\literature-zotero-mcp\\agent-chat\\helper.json" },
    { platform: "darwin", env: {}, home: "/Users/me",
      expected: "/Users/me/Library/Application Support/literature-zotero-mcp/agent-chat/helper.json" },
    { platform: "linux", env: { XDG_DATA_HOME: "/xdg" }, home: "/home/me",
      expected: "/xdg/literature-zotero-mcp/agent-chat/helper.json" },
    { platform: "linux", env: {}, home: "/home/me",
      expected: "/home/me/.local/share/literature-zotero-mcp/agent-chat/helper.json" },
  ];
  for (const entry of cases) {
    const paths = entry.platform === "win32" ? win32 : posix;
    const dataDir = LiteratureDataDir.resolve({
      env: (key) => entry.env[key] || "",
      isWin: entry.platform === "win32",
      isMac: entry.platform === "darwin",
      home: entry.home,
      join: paths.join,
    });
    assert.equal(LiteratureAgentChatClient.pairingFilePath(dataDir, paths.join), entry.expected, entry.platform);
  }
  const override = LiteratureDataDir.resolve({
    env: (key) => (key === "LITERATURE_ZOTERO_MCP_DATA_DIR" ? "/custom" : ""),
    isWin: false, isMac: false, home: "/home/me", join: posix.join,
  });
  assert.equal(LiteratureAgentChatClient.pairingFilePath(override, posix.join), "/custom/agent-chat/helper.json");
});

test("pairing parser accepts the helper file and helper URLs stay on 127.0.0.1", () => {
  const { LiteratureAgentChatClient } = loadClient();
  const parsed = LiteratureAgentChatClient.parsePairing(JSON.stringify({
    port: 43210, token: "abc123", pid: 9, helper_version: "0.11.0",
  }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.pairing.port, 43210);
  assert.equal(LiteratureAgentChatClient.helperUrl(43210, "/v1/health"), "http://127.0.0.1:43210/v1/health");
  assert.equal(LiteratureAgentChatClient.parsePairing("{").ok, false);
  assert.equal(LiteratureAgentChatClient.parsePairing(JSON.stringify({ port: 0, token: "x" })).ok, false);
  assert.equal(LiteratureAgentChatClient.normalizeAgentId("claude-code"), "claude");
  assert.equal(LiteratureAgentChatClient.normalizeAgentId("Codex"), "codex");
  assert.equal(LiteratureAgentChatClient.normalizeAgentId("grok-build"), "agent");
  assert.equal(LiteratureAgentChatClient.normalizeAgentId("gemini-cli"), "gemini");
  assert.equal(LiteratureAgentChatClient.LOOPBACK_HOST, "127.0.0.1");
});

test("SSE parser reassembles split chunks, CRLF, and JSON payloads", () => {
  const { LiteratureAgentChatClient } = loadClient();
  const events = [];
  const parser = LiteratureAgentChatClient.createSseParser((entry) => events.push(entry));
  parser.push("event: status\r\ndata: {\"turn_id\":\"t1\",\"state\":\"started\"}\r\n");
  parser.push("\r\nevent: token\ndata: {\"text\":\"Hel");
  parser.push("lo\"}\n\nevent: card\ndata: {\"card_id\":\"CHAT-1\"}\n\n");
  parser.push("event: done\ndata: {\"unverified\":false}\n\n");
  parser.end();
  assert.deepEqual(events.map((entry) => entry.event), ["status", "token", "card", "done"]);
  assert.equal(events[0].data.turn_id, "t1");
  assert.equal(events[1].data.text, "Hello");
});

test("health checks distinguish a missing helper, no CLI, signed-out CLIs, and a ready helper", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  const missing = LiteratureAgentChatClient.create({
    readPairing: async () => null,
    fetch,
  });
  assert.equal((await missing.health()).state, "helper_down");

  await withHelper((req, res) => {
    assert.equal(req.headers.authorization, "Bearer secret-token");
    assert.equal(req.socket.localAddress.includes("127.0.0.1") || req.socket.localAddress === "::ffff:127.0.0.1", true);
    const agents = req.url === "/v1/health" ? JSON.parse(req.headers["x-test-agents"] || "[]") : [];
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ helper_version: "0.11.0", mcp_ready: true, agents }));
  }, async (port) => {
    const make = (agents) => LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "secret-token" }),
      fetch: (url, init) => {
        assert.match(String(url), /^http:\/\/127\.0\.0\.1:/);
        return fetch(url, { ...init, headers: { ...init.headers, "x-test-agents": JSON.stringify(agents) } });
      },
    });
    // The mock ignores x-test-agents; drive classifyHealth directly for agent matrices
    // and hit the live helper for token + loopback.
    const live = make([]);
    const health = await live.health();
    assert.equal(health.state, "no_cli");
    assert.equal(JSON.stringify(health).includes("secret-token"), false);
  });

  const none = LiteratureAgentChatClient.classifyHealth({
    state: "ok",
    health: LiteratureAgentChatClient.publicHealth({
      mcp_ready: true,
      agents: [
        { id: "claude", cli_found: false, logged_in: false },
        { id: "codex", cli_found: false, logged_in: false },
      ],
    }),
  });
  assert.equal(none.state, "no_cli");
  const signedOut = LiteratureAgentChatClient.classifyHealth({
    state: "ok",
    health: LiteratureAgentChatClient.publicHealth({
      mcp_ready: true,
      agents: [
        { id: "claude", cli_found: true, logged_in: false },
        { id: "codex", cli_found: true, logged_in: false },
      ],
    }),
  });
  assert.equal(signedOut.state, "signed_out");
  const ready = LiteratureAgentChatClient.classifyHealth({
    state: "ok",
    health: LiteratureAgentChatClient.publicHealth({
      mcp_ready: true,
      agents: [
        { id: "claude", cli_found: true, logged_in: true, version: "2.1.200" },
        { id: "codex", cli_found: false, logged_in: false },
      ],
    }),
  });
  assert.equal(ready.state, "ready");
  assert.equal(ready.ready.map((agent) => agent.id).join(","), "claude");
  const mcp = LiteratureAgentChatClient.classifyHealth({
    state: "ok",
    health: LiteratureAgentChatClient.publicHealth({ mcp_ready: false, agents: [{ id: "claude", cli_found: true, logged_in: true }] }),
  });
  assert.equal(mcp.state, "mcp_missing");
});

test("health uses the pairing file and reports unauthorized without leaking the token", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  await withHelper((req, res) => {
    if (req.headers.authorization !== "Bearer good-token") {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      helper_version: "0.11.0",
      mcp_ready: true,
      agents: [{ id: "claude", cli_found: true, logged_in: true, version: "2.1", path: "/bin/claude" }],
    }));
  }, async (port) => {
    const stale = LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "bad-token" }),
      fetch,
    });
    const denied = await stale.health();
    assert.equal(denied.state, "unauthorized");
    assert.equal(JSON.stringify(denied).includes("bad-token"), false);

    const client = LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "good-token" }),
      fetch,
    });
    const health = await client.health();
    assert.equal(health.state, "ready");
    assert.equal(health.health.agents[0].cli_found, true);
    assert.equal(JSON.stringify(health).includes("good-token"), false);
    assert.equal(JSON.stringify(health).includes("/bin/claude"), false);
  });
});

test("explicit health refresh asks the helper to bypass its CLI probe cache", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  const seen = [];
  await withHelper((req, res) => {
    seen.push(req.url);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      helper_version: "0.12.0",
      mcp_ready: true,
      agents: [{ id: "claude", cli_found: true, logged_in: true, version: "2.1", path: "/bin/claude" }],
    }));
  }, async (port) => {
    const client = LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "good-token" }),
      fetch,
    });
    await client.health();
    await client.health({ refresh: true });
    assert.deepEqual(seen, ["/v1/health", "/v1/health?refresh=1"]);
  });
});

test("POST /v1/turns streams tokens and cards, and a second turn is rejected while one is in flight", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  let seenBody = null;
  await withHelper(async (req, res) => {
    if (req.method === "POST" && req.url === "/v1/turns") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      seenBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8" });
      res.write(sse([{ event: "status", data: { turn_id: "turn-1", agent: "claude", state: "started" } }]));
      res.write(sse([{ event: "token", data: { text: "The paper " } }]));
      await held;
      res.write(sse([
        { event: "token", data: { text: "reports a measured effect." } },
        { event: "tool", data: { name: "mcp__ai4s-literature-zotero__zotero_get_fulltext", server: "ai4s-literature-zotero" } },
        { event: "card", data: {
          card_id: "CHAT-1", item_key: "ABCD1234", attachment_key: "PDFKEY01",
          quote: "verbatim sentence from the PDF", claim: "short restatement",
          page: 3, page_label: "1187", page_source: "exact", support_tier: "full_text",
        } },
        { event: "done", data: {
          turn_id: "turn-1", unverified: false,
          answer: {
            schema_version: "1.0",
            answer_markdown: "The paper reports a measured effect.",
            cards: [{
              card_id: "CHAT-1", item_key: "ABCD1234", attachment_key: "PDFKEY01",
              quote: "verbatim sentence from the PDF", page: 3, page_label: "1187",
              page_source: "exact", support_tier: "full_text",
            }],
          },
        } },
      ]));
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  }, async (port) => {
    const client = LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "turn-token" }),
      fetch,
      AbortController,
    });
    const tokens = [];
    const first = client.startTurn({
      agent: "claude-code",
      item_key: "ABCD1234",
      question: "What did they find?",
      locale: "en",
      attachment_key: "PDFKEY01",
    }, { onToken: (data) => tokens.push(data.text) });
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(client.inFlight(), true);
    await assert.rejects(() => client.startTurn({
      agent: "codex", item_key: "ABCD1234", question: "Again?",
    }), (error) => error.code === "turn_in_flight");
    release();
    const result = await first;
    assert.equal(client.inFlight(), false);
    assert.equal(seenBody.agent, "claude");
    assert.equal(seenBody.item_key, "ABCD1234");
    assert.equal(seenBody.attachment_key, "PDFKEY01");
    assert.equal(tokens.join(""), "The paper reports a measured effect.");
    assert.equal(result.answer_markdown, "The paper reports a measured effect.");
    assert.equal(result.cards.length, 1);
    assert.equal(result.cards[0].cardId, "CHAT-1");
    assert.equal(result.cards[0].page, 3);
    assert.equal(result.cards[0].ephemeral, true);
  });
});

test("cancel aborts the in-flight SSE turn and asks the helper to stop", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  let cancelled = null;
  await withHelper(async (req, res) => {
    if (req.method === "POST" && req.url === "/v1/turns") {
      res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8" });
      res.write(sse([{ event: "status", data: { turn_id: "turn-hang", state: "started" } }]));
      const timer = setInterval(() => {
        if (!res.writableEnded) res.write(sse([{ event: "token", data: { text: "." } }]));
      }, 30);
      req.on("close", () => {
        clearInterval(timer);
        if (!res.writableEnded) res.end();
      });
      return;
    }
    if (req.method === "POST" && req.url === "/v1/turns/turn-hang/cancel") {
      cancelled = "turn-hang";
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ cancelled: true, turn_id: "turn-hang" }));
      return;
    }
    res.writeHead(404);
    res.end();
  }, async (port) => {
    const client = LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "turn-token" }),
      fetch,
      AbortController,
    });
    const pending = client.startTurn({ agent: "codex", item_key: "ABCD1234", question: "Wait" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const stopped = await client.cancel();
    assert.equal(stopped.cancelled, true);
    const result = await pending;
    assert.equal(result.cancelled, true);
    assert.equal(client.inFlight(), false);
    assert.equal(cancelled, "turn-hang");
  });
});

test("ephemeral cards keep CHAT ids, drop saved EC ids, and never write evidence.jsonl", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  const dataDir = mkdtempSync(join(tmpdir(), "agent-chat-ephemeral-"));
  const evidence = join(dataDir, "reviews", "user-0", "alpha", "evidence.jsonl");
  mkdirSync(join(dataDir, "reviews", "user-0", "alpha"), { recursive: true });
  writeFileSync(evidence, "{\"card_id\":\"EC-ABCD1234-0001\"}\n");
  const before = readFileSync(evidence, "utf8");
  writePairing(dataDir, { port: 9, token: "unused" });

  const kept = LiteratureAgentChatClient.toPaneCard({
    card_id: "CHAT-1", item_key: "ABCD1234", attachment_key: "PDFKEY01",
    quote: "Quoted.", page: 2, page_source: "exact", support_tier: "full_text",
  }, "ABCD1234");
  assert.equal(kept.cardId, "CHAT-1");
  assert.equal(kept.origin, "chat");
  assert.equal(LiteratureAgentChatClient.toPaneCard({
    card_id: "EC-ABCD1234-0001", item_key: "ABCD1234", quote: "Saved.", page_source: "none",
  }, "ABCD1234"), null);
  assert.equal(LiteratureAgentChatClient.toPaneCard({
    card_id: "CHAT-2", item_key: "OTHERKEY", quote: "Nope.", page_source: "none",
  }, "ABCD1234"), null);

  const clientSource = source("src/agent-chat-client.js") + source("src/agent-chat-pane.js");
  assert.equal(/IOUtils\.write|writeUTF8|writeFile|saveTx\(/.test(clientSource), false);
  assert.equal(/\bitem\.save\b|\bnote\.save\b/.test(clientSource), false);
  assert.equal(readFileSync(evidence, "utf8"), before);
  assert.equal(existsSync(join(dataDir, "agent-chat", "helper.json")), true);
});

test("createDesktop reads the pairing file from the resolved data directory", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  const dataDir = mkdtempSync(join(tmpdir(), "agent-chat-desktop-"));
  writePairing(dataDir, { port: 34567, token: "desktop-token", pid: 1, helper_version: "0.11.0" });
  const files = new Map([[join(dataDir, "agent-chat", "helper.json"), readFileSync(join(dataDir, "agent-chat", "helper.json"), "utf8")]]);
  const client = LiteratureAgentChatClient.createDesktop({
    Zotero: { isWin: false, isMac: false },
    Services: {
      env: { get: (key) => (key === "LITERATURE_ZOTERO_MCP_DATA_DIR" ? dataDir : "") },
      dirsvc: { get: () => ({ path: "/home/me" }) },
    },
    Components: {
      interfaces: { nsIFile: {} },
      classes: { "@mozilla.org/file/local;1": { createInstance: () => ({ initWithPath() {}, isSymlink: () => false }) } },
    },
    IOUtils: {
      async exists(path) { return files.has(path) || existsSync(path); },
      async stat(path) { return { type: "regular", size: (files.get(path) || readFileSync(path, "utf8")).length }; },
      async readUTF8(path) { return files.get(path) || readFileSync(path, "utf8"); },
    },
    PathUtils: { join },
    fetch,
    AbortController,
  });
  const found = await client.discover();
  assert.equal(found.ok, true);
  assert.equal(found.pairing.port, 34567);
});

test("lists review artifacts and refreshes Word through authenticated helper endpoints", async () => {
  const { LiteratureAgentChatClient } = loadClient();
  const calls = [];
  await withHelper((req, res) => {
    calls.push({ url: req.url, method: req.method, auth: req.headers.authorization });
    if (req.url.startsWith("/v1/reviews?") && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, projects: [{ slug: "alpha-review" }, { slug: "beta-review" }] }));
      return;
    }
    if (req.url === "/v1/reviews/refresh" && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, summary: "Re-exported 1 citation(s)." }));
      return;
    }
    res.writeHead(404);
    res.end();
  }, async (port) => {
    const client = LiteratureAgentChatClient.create({
      readPairing: async () => JSON.stringify({ port, token: "secret-token" }),
      fetch,
    });
    const listed = await client.listReviews({ item_key: "ABCD1234" });
    assert.deepEqual(listed.projects.map((project) => project.slug), ["alpha-review", "beta-review"]);
    const refreshed = await client.refreshReview({ slug: "alpha-review", library_type: "user", library_id: 0 });
    assert.equal(refreshed.ok, true);
    assert.equal(calls.every((call) => call.auth === "Bearer secret-token"), true);
  });

  const offline = LiteratureAgentChatClient.create({
    readPairing: async () => null,
    fetch,
  });
  await assert.rejects(() => offline.refreshReview({ slug: "alpha-review" }), (error) => error.code === "helper_down");

  const dropped = LiteratureAgentChatClient.create({
    readPairing: async () => JSON.stringify({ port: 9, token: "secret-token" }),
    fetch: async () => {
      throw new TypeError("NetworkError when attempting to fetch resource.");
    },
  });
  await assert.rejects(() => dropped.refreshReview({ slug: "alpha-review" }), (error) => {
    assert.equal(error.code, "unreachable");
    assert.equal(String(error.message).includes("NetworkError"), false);
    return true;
  });
  await assert.rejects(() => dropped.listReviews({ item_key: "ABCD1234" }), (error) => error.code === "unreachable");
});

test("the add-on client can health-check and stream a turn against the real helper", async (t) => {
  const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const helperRoot = join(repo, "agent-chat");
  const tsx = join(helperRoot, "node_modules", "tsx", "dist", "cli.mjs");
  if (!existsSync(tsx)) {
    t.skip("agent-chat dependencies are not installed");
    return;
  }
  const dataDir = mkdtempSync(join(tmpdir(), "agent-chat-live-"));
  const fakeClaude = join(helperRoot, "tests", "fixtures", "fake-claude.mjs");
  const fakeCodex = join(helperRoot, "tests", "fixtures", "fake-codex.mjs");
  const child = spawn(process.execPath, [tsx, "src/index.ts"], {
    cwd: helperRoot,
    env: {
      ...process.env,
      LITERATURE_ZOTERO_MCP_DATA_DIR: dataDir,
      AGENT_CHAT_CLAUDE_PATH: fakeClaude,
      AGENT_CHAT_CODEX_PATH: fakeCodex,
      FAKE_AUTH: "in",
      FAKE_MODE: "ok",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  t.after(() => { child.kill("SIGTERM"); });
  const pairingPath = join(dataDir, "agent-chat", "helper.json");
  const started = Date.now();
  while (!existsSync(pairingPath) && Date.now() - started < 8000) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(existsSync(pairingPath), true, "helper wrote the pairing file");
  const { LiteratureAgentChatClient } = loadClient();
  const client = LiteratureAgentChatClient.create({
    readPairing: async () => readFileSync(pairingPath, "utf8"),
    fetch,
    AbortController,
  });
  const health = await client.health();
  assert.equal(health.state, "ready");
  assert.equal(JSON.stringify(health).includes(JSON.parse(readFileSync(pairingPath, "utf8")).token), false);
  const tokens = [];
  const result = await client.startTurn({
    agent: "claude",
    item_key: "ABCD1234",
    question: "What did they find?",
    locale: "en",
  }, { onToken: (data) => tokens.push(data.text) });
  assert.equal(result.cancelled, false);
  assert.equal(result.unverified, false);
  assert.match(result.answer_markdown, /measured effect/);
  assert.equal(result.cards[0].cardId, "CHAT-1");
  assert.equal(result.cards[0].page, 3);
  assert.equal(tokens.join("").length > 0, true);
  const evidenceDir = join(dataDir, "reviews");
  assert.equal(existsSync(evidenceDir), false);
});
