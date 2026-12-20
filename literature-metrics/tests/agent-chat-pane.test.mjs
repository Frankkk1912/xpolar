import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

function load() {
  const scope = vm.createContext({});
  vm.runInContext(source("src/evidence-reader.js"), scope, { filename: "evidence-reader.js" });
  vm.runInContext(source("src/agent-chat-pane.js"), scope, { filename: "agent-chat-pane.js" });
  return scope;
}

function createElement(tag) {
  const node = {
    tag,
    className: "",
    textContent: "",
    title: "",
    value: "",
    disabled: false,
    checked: false,
    children: [],
    attributes: {},
    listeners: {},
    parent: null,
    setAttribute(name, value) { this.attributes[name] = String(value); },
    appendChild(child) { this.children.push(child); child.parent = this; return child; },
    replaceChildren(...kids) { this.children = []; for (const child of kids) this.appendChild(child); },
    addEventListener(type, listener) { this.listeners[type] = listener; },
    async click() { return this.listeners.click?.({ preventDefault() {} }); },
  };
  return node;
}

function walkAll(node, selector, found = []) {
  const match = selector.startsWith(".")
    ? node.className.split(/\s+/).includes(selector.slice(1))
    : node.tag === selector;
  if (match) found.push(node);
  for (const child of node.children || []) walkAll(child, selector, found);
  return found;
}

function createDocument() {
  return { createElement, getElementById() { return null; } };
}

function text(node, selector) {
  return walkAll(node, selector).map((entry) => entry.textContent);
}

function flatText(node) {
  return (node.textContent || "") + (node.children || []).map(flatText).join("");
}

function readyHealth() {
  return {
    state: "ready",
    health: {
      mcp_ready: true,
      agents: [
        { id: "claude", cli_found: true, logged_in: true },
        { id: "codex", cli_found: true, logged_in: false },
      ],
    },
    ready: [{ id: "claude", cli_found: true, logged_in: true }],
  };
}

test("status copy covers helper-down, missing CLI, and never offers an API key field", () => {
  const { LiteratureAgentChatPane } = load();
  const doc = createDocument();
  const down = LiteratureAgentChatPane.render(doc, {
    ...LiteratureAgentChatPane.emptyModel(),
    health: { state: "helper_down", reason: "missing" },
  }, "en", {});
  assert.match(flatText(down), /helper is not running/);
  assert.match(flatText(down), /literature-zotero-mcp/);
  assert.equal(walkAll(down, "input").some((node) => node.attributes.type === "password"), false);
  assert.doesNotMatch(flatText(down), /API key/);

  const noCli = LiteratureAgentChatPane.render(doc, {
    ...LiteratureAgentChatPane.emptyModel(),
    health: { state: "no_cli", health: { agents: [
      { id: "claude", cli_found: false, logged_in: false },
      { id: "codex", cli_found: false, logged_in: false },
    ] } },
  }, "zh", {});
  assert.match(flatText(noCli), /没有可用的 Claude Code 或 Codex/);
  assert.match(flatText(noCli), /不会要求填写 API 密钥/);
  assert.match(LiteratureAgentChatPane.CSS, /CanvasText/);
});

test("renders streamed answers and ephemeral cards in the evidence-card style", async () => {
  const { LiteratureAgentChatPane, LiteratureEvidenceReader } = load();
  const calls = { opens: [] };
  const reader = LiteratureEvidenceReader.createDesktop({
    Zotero: {
      Items: { getByLibraryAndKey: () => ({ id: 11, isPDFAttachment: () => true }) },
      Reader: { open(...args) { calls.opens.push(args); return Promise.resolve(); } },
    },
  });
  const doc = createDocument();
  const root = LiteratureAgentChatPane.render(doc, {
    ...LiteratureAgentChatPane.emptyModel(),
    health: readyHealth(),
    selectedAgent: "claude",
    itemKey: "ABCD1234",
    itemTitle: "Measured effect",
    streamed: "The paper reports",
    answer: "The paper reports a measured effect.",
    cards: [{
      cardId: "CHAT-1",
      itemKey: "ABCD1234",
      quote: "verbatim sentence from the PDF",
      claim: "short restatement",
      page: 3,
      pageLabel: "1187",
      pageSource: "exact",
      supportTier: "full_text",
      attachmentKey: "PDFKEY01",
      quoteVerified: false,
      origin: "chat",
      ephemeral: true,
    }],
  }, "en", {
    plan: (card) => reader.plan(card),
    onOpen: (card) => reader.open(card, { libraryID: 1, key: "ABCD1234" }),
  });
  assert.match(flatText(root), /Claude Code · ready/);
  assert.match(flatText(root), /Codex · installed, signed out/);
  assert.equal(text(root, ".answer")[0], "The paper reports a measured effect.");
  assert.equal(text(root, ".quote")[0], "verbatim sentence from the PDF");
  assert.equal(text(root, ".page")[0], "p. 3 (1187)");
  assert.match(text(root, ".verify")[0], /Exact page/);
  assert.equal(text(root, ".unverified")[0], "Unverified quote");
  const card = walkAll(root, ".card")[0];
  assert.equal(card.attributes["data-ephemeral"], "true");
  assert.equal(card.attributes["data-origin"], "chat");
  await card.click();
  assert.equal(JSON.stringify(calls.opens), JSON.stringify([[11, { pageIndex: 2 }]]));
});

test("registers a library and reader section, streams one turn, and aborts on item switch", async () => {
  const { LiteratureAgentChatPane } = load();
  let section;
  const unregistered = [];
  let tick;
  const started = [];
  let cancelCount = 0;
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  const client = {
    inFlight: () => started.length > cancelCount && !release.done,
    async health() { return readyHealth(); },
    async cancel() { cancelCount += 1; release(); return { cancelled: true }; },
    async startTurn(input, handlers) {
      started.push(input);
      handlers.onStatus({ turn_id: "t1", state: "started" });
      handlers.onToken({ text: "Hello" });
      await hold;
      if (cancelCount) return { cancelled: true, cards: [] };
      handlers.onCard({
        cardId: "CHAT-1", itemKey: input.item_key, quote: "Quoted.", page: 1,
        pageSource: "exact", supportTier: "full_text", attachmentKey: "PDFKEY01",
      });
      return {
        cancelled: false,
        unverified: false,
        answer_markdown: "Hello from the helper.",
        cards: [{
          cardId: "CHAT-1", itemKey: input.item_key, quote: "Quoted.", page: 1,
          pageSource: "exact", supportTier: "full_text", attachmentKey: "PDFKEY01",
        }],
      };
    },
  };
  const writes = [];
  const item = {
    key: "ABCD1234",
    libraryID: 1,
    isRegularItem: () => true,
    getField: () => "Measured effect",
    save: () => writes.push("save"),
    saveTx: () => writes.push("saveTx"),
  };
  const other = { ...item, key: "EFGH5678", getField: () => "Other paper" };
  const registration = LiteratureAgentChatPane.register({
    Zotero: {
      locale: "en-US",
      Libraries: { get: () => ({ libraryType: "user" }) },
      ItemPaneManager: {
        registerSection(options) { section = options; return "literature-metrics-agent-chat"; },
        unregisterSection(id) { unregistered.push(id); },
      },
    },
    rootURI: "jar:fake.xpi!/",
    client,
    schedule(task, ms) { assert.equal(ms, LiteratureAgentChatPane.HEALTH_POLL_MS); tick = task; return 4; },
    cancel(id) { assert.equal(id, 4); tick = null; },
    plan: () => ({ action: "open", pageIndex: 0 }),
    openCard: async () => ({ action: "opened" }),
  });
  assert.equal(registration.available, true);
  assert.equal(section.paneID, "agent-chat");
  assert.equal(section.pluginID, "literature-metrics@frank-ai4s.local");
  assert.equal(section.header.l10nID, LiteratureAgentChatPane.HEADER_L10N_ID);
  assert.equal(section.header.icon, "jar:fake.xpi!/icons/16/chat.svg");

  const doc = createDocument();
  const body = createElement("section");
  let enabled = null;
  const note = { key: "NOTE1234", isRegularItem: () => false };
  assert.equal(section.onItemChange({ body, doc, item: note, tabType: "library", setEnabled: (value) => { enabled = value; } }), false);
  assert.equal(enabled, false);
  assert.equal(section.onItemChange({ body, doc, item, tabType: "reader", setEnabled: (value) => { enabled = value; } }), true);
  section.onInit({ body, doc, item, tabType: "reader" });
  section.onRender({ body, doc, item, tabType: "reader" });
  await section.onAsyncRender({ body, doc, item, tabType: "reader" });
  assert.match(flatText(body), /Helper ready/);
  assert.match(flatText(body), /ABCD1234/);

  const question = walkAll(body, ".question")[0];
  question.value = "What did they find?";
  question.listeners.input();
  const pending = walkAll(body, ".ask")[0].click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(started.length, 1);
  assert.equal(started[0].item_key, "ABCD1234");
  assert.equal(started[0].agent, "claude");
  assert.match(flatText(body), /Hello/);
  await walkAll(body, ".ask")[0].click();
  assert.equal(started.length, 1);

  section.onItemChange({ body, doc, item: other, tabType: "library", setEnabled() {} });
  await pending;
  assert.equal(cancelCount, 1);
  assert.equal(writes.length, 0);
  section.onDestroy({ body });
  assert.equal(tick, null);
  registration.unregister();
  assert.deepEqual(unregistered, [registration.registeredID]);
});

test("Ask stays blocked until a signed-in agent is selected, and Stop cancels the turn", async () => {
  const { LiteratureAgentChatPane } = load();
  let section;
  let cancelled = 0;
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  const client = {
    inFlight: () => false,
    async health() {
      return {
        state: "signed_out",
        health: { agents: [
          { id: "claude", cli_found: true, logged_in: false },
          { id: "codex", cli_found: true, logged_in: false },
        ] },
        ready: [],
      };
    },
    async cancel() { cancelled += 1; release(); return { cancelled: true }; },
    async startTurn() { await hold; return { cancelled: true, cards: [] }; },
  };
  LiteratureAgentChatPane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    client,
    schedule() { return 1; },
    cancel() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true, getField: () => "Paper" };
  section.onInit({ body, doc, item, tabType: "library" });
  await section.onAsyncRender({ body, doc, item, tabType: "library" });
  const question = walkAll(body, ".question")[0];
  question.value = "Question";
  question.listeners.input();
  await walkAll(body, ".ask")[0].click();
  assert.match(flatText(body), /Choose a signed-in agent first/);

  client.health = async () => readyHealth();
  await walkAll(body, ".refresh")[0].click();
  question.value = "Question";
  if (walkAll(body, ".question")[0].listeners.input) walkAll(body, ".question")[0].listeners.input();
  const pending = walkAll(body, ".ask")[0].click();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await walkAll(body, ".stop")[0].click();
  await pending;
  assert.equal(cancelled, 1);
  assert.match(flatText(body), /Stopped/);
});

test("a missing ItemPaneManager hides chat without throwing", () => {
  const { LiteratureAgentChatPane } = load();
  const logs = [];
  const missing = LiteratureAgentChatPane.register({ Zotero: {}, log: (message) => logs.push(String(message)) });
  assert.equal(missing.available, false);
  assert.equal(missing.reason, "missing-api");
  assert.match(logs.join("\n"), /not available/);
});
