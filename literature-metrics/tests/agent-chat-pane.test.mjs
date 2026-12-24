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
    focus() { this.focused = true; },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; },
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
  return { createElement, activeElement: null, getElementById() { return null; } };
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
  assert.match(flatText(down), /Start helper/);
  assert.doesNotMatch(flatText(down), /not installed/);
  assert.doesNotMatch(flatText(down), /Claude Code ·/);
  assert.equal(walkAll(down, "input").some((node) => node.attributes.type === "password"), false);
  assert.doesNotMatch(flatText(down), /API key/);

  const starting = LiteratureAgentChatPane.render(doc, {
    ...LiteratureAgentChatPane.emptyModel(),
    health: { state: "helper_starting", reason: "starting" },
  }, "en", {});
  assert.match(flatText(starting), /Starting local helper/);
  assert.doesNotMatch(flatText(starting), /not installed/);
  assert.equal(walkAll(starting, ".start-helper").length, 0);

  const missingNode = LiteratureAgentChatPane.render(doc, {
    ...LiteratureAgentChatPane.emptyModel(),
    health: { state: "node_missing", reason: "node_missing" },
  }, "en", {});
  assert.match(flatText(missingNode), /Node\.js 22\.13/);
  assert.match(flatText(missingNode), /Install Node\.js/);
  assert.doesNotMatch(flatText(missingNode), /npm ci|npx tsx|git checkout/);

  const noCli = LiteratureAgentChatPane.render(doc, {
    ...LiteratureAgentChatPane.emptyModel(),
    health: { state: "no_cli", health: { agents: [
      { id: "claude", cli_found: false, logged_in: false },
      { id: "codex", cli_found: false, logged_in: false },
      { id: "agent", cli_found: false, logged_in: false },
      { id: "gemini", cli_found: false, logged_in: false },
    ] } },
  }, "zh", {});
  assert.match(flatText(noCli), /没有可用的 Claude Code、Codex、Grok Build 或 Gemini/);
  assert.match(flatText(noCli), /不会要求填写 API 密钥/);
  assert.match(flatText(noCli), /未安装/);
  assert.match(LiteratureAgentChatPane.CSS, /CanvasText/);
});

test("Start helper asks the launcher to start, then shows probed CLI rows", async () => {
  const { LiteratureAgentChatPane } = load();
  let section;
  let starts = 0;
  let healthState = { state: "helper_down", reason: "missing" };
  LiteratureAgentChatPane.register({
    Zotero: {
      locale: "en-US",
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    client: {
      inFlight: () => false,
      async health() { return healthState; },
    },
    launcher: {
      async ensureStarted() {
        starts += 1;
        healthState = {
          state: "ready",
          health: { agents: [
            { id: "claude", cli_found: true, logged_in: true },
            { id: "codex", cli_found: false, logged_in: false },
            { id: "agent", cli_found: false, logged_in: false },
            { id: "gemini", cli_found: false, logged_in: false },
          ] },
          ready: [{ id: "claude", cli_found: true, logged_in: true }],
        };
        return { ok: true };
      },
    },
    schedule() { return 1; },
    cancel() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  const item = { key: "ABCD1234", isRegularItem: () => true, getField: () => "Paper" };
  section.onInit({ body, doc, item, tabType: "library" });
  section.onRender({ body, doc, item, tabType: "library" });
  await section.onAsyncRender({ body, doc, item, tabType: "library" });
  assert.equal(starts, 1);
  assert.match(flatText(body), /Helper ready/);
  assert.match(flatText(body), /Claude Code · ready/);
  assert.match(flatText(body), /Codex · not installed/);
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

function parentPaper() {
  return {
    id: 11,
    key: "9JJ9I46G",
    libraryID: 1,
    isRegularItem: () => true,
    isAttachment: () => false,
    getField: () => "EMPA-VISION Trial",
    getAttachments: () => [22],
  };
}

function childPdf(parent) {
  return {
    id: 22,
    key: "PDFKEY01",
    libraryID: 1,
    parentItemID: parent.id,
    parentItem: parent,
    isRegularItem: () => false,
    isAttachment: () => true,
    isPDFAttachment: () => true,
    attachmentContentType: "application/pdf",
  };
}

function readerZotero(parent, pdf) {
  const items = new Map([[parent.id, parent], [pdf.id, pdf]]);
  return {
    locale: "en-US",
    Libraries: { get: () => ({ libraryType: "user" }) },
    Items: { get: (id) => items.get(id) || null },
    getMainWindow: () => ({ Zotero_Tabs: { selectedID: "reader-tab" } }),
    Reader: { getByTabID: (tabID) => (tabID === "reader-tab" ? { itemID: pdf.id } : null) },
    ItemPaneManager: {
      registerSection(options) { readerZotero.section = options; return "pane"; },
    },
  };
}

test("PDF Reader attachment resolves the parent item, Current PDF scope, and attachment key", async () => {
  const { LiteratureAgentChatPane } = load();
  const parent = parentPaper();
  const pdf = childPdf(parent);
  const Zotero = readerZotero(parent, pdf);
  const started = [];
  LiteratureAgentChatPane.register({
    Zotero,
    client: {
      inFlight: () => false,
      async health() { return readyHealth(); },
      async startTurn(input) {
        started.push(input);
        return { cancelled: false, unverified: false, answer_markdown: "Primary endpoint.", cards: [] };
      },
    },
    schedule() { return 1; },
    cancel() {},
  });
  const section = Zotero.ItemPaneManager.registerSection && readerZotero.section;
  const doc = createDocument();
  const body = createElement("section");
  let enabled = null;
  assert.equal(section.onItemChange({
    body, doc, item: pdf, tabType: "reader", setEnabled: (value) => { enabled = value; },
  }), true);
  assert.equal(enabled, true);
  section.onInit({ body, doc, item: pdf, tabType: "reader" });
  section.onRender({ body, doc, item: pdf, tabType: "reader" });
  await section.onAsyncRender({ body, doc, item: pdf, tabType: "reader" });
  const scope = text(body, ".scope")[0];
  assert.match(scope, /Current PDF/);
  assert.match(scope, /EMPA-VISION Trial/);
  assert.match(scope, /9JJ9I46G/);
  const question = walkAll(body, ".question")[0];
  question.value = "What is the primary endpoint of EMPA-VISION?";
  question.listeners.input();
  await walkAll(body, ".ask")[0].click();
  assert.equal(started.length, 1);
  assert.equal(started[0].item_key, "9JJ9I46G");
  assert.equal(started[0].attachment_key, "PDFKEY01");
  assert.equal(started[0].title, "EMPA-VISION Trial");
});

test("reader parent item still binds Current PDF from the open attachment", async () => {
  const { LiteratureAgentChatPane } = load();
  const parent = parentPaper();
  const pdf = childPdf(parent);
  const Zotero = readerZotero(parent, pdf);
  LiteratureAgentChatPane.register({
    Zotero,
    client: { inFlight: () => false, async health() { return readyHealth(); }, async startTurn() { return { cards: [] }; } },
    schedule() { return 1; },
    cancel() {},
  });
  const section = readerZotero.section;
  const doc = createDocument();
  const body = createElement("section");
  section.onItemChange({ body, doc, item: parent, tabType: "reader", setEnabled() {} });
  section.onInit({ body, doc, item: parent, tabType: "reader" });
  section.onRender({ body, doc, item: parent, tabType: "reader" });
  await section.onAsyncRender({ body, doc, item: parent, tabType: "reader" });
  assert.match(text(body, ".scope")[0], /Current PDF · EMPA-VISION Trial · 9JJ9I46G/);
});

test("Ask reports a visible error when no regular item can be bound", async () => {
  const { LiteratureAgentChatPane } = load();
  let section;
  const started = [];
  const orphan = {
    id: 33,
    key: "ORPHAN01",
    libraryID: 1,
    isRegularItem: () => false,
    isAttachment: () => true,
    isPDFAttachment: () => true,
    attachmentContentType: "application/pdf",
  };
  LiteratureAgentChatPane.register({
    Zotero: {
      locale: "en-US",
      Libraries: { get: () => ({ libraryType: "user" }) },
      Items: { get: (id) => (id === 33 ? orphan : null) },
      getMainWindow: () => ({ Zotero_Tabs: { selectedID: "reader-tab" } }),
      Reader: { getByTabID: () => ({ itemID: 33 }) },
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    client: {
      inFlight: () => false,
      async health() { return readyHealth(); },
      async startTurn(input) { started.push(input); return { cards: [] }; },
    },
    schedule() { return 1; },
    cancel() {},
  });
  const doc = createDocument();
  const body = createElement("section");
  let enabled = null;
  assert.equal(section.onItemChange({
    body, doc, item: orphan, tabType: "reader", setEnabled: (value) => { enabled = value; },
  }), true);
  assert.equal(enabled, true);
  section.onInit({ body, doc, item: orphan, tabType: "reader" });
  section.onRender({ body, doc, item: orphan, tabType: "reader" });
  await section.onAsyncRender({ body, doc, item: orphan, tabType: "reader" });
  const question = walkAll(body, ".question")[0];
  question.value = "What is the primary endpoint?";
  question.listeners.input();
  await walkAll(body, ".ask")[0].click();
  assert.equal(started.length, 0);
  assert.match(flatText(body), /Select a regular item, or open a PDF that belongs to one/);
});

test("background health polls leave the composer node, text, and selection alone", async () => {
  const { LiteratureAgentChatPane } = load();
  let section;
  let tick;
  let healthCalls = 0;
  const item = parentPaper();
  LiteratureAgentChatPane.register({
    Zotero: {
      locale: "en-US",
      Libraries: { get: () => ({ libraryType: "user" }) },
      ItemPaneManager: { registerSection(options) { section = options; return "pane"; } },
    },
    client: {
      inFlight: () => false,
      async health() { healthCalls += 1; return readyHealth(); },
    },
    schedule(task, ms) {
      assert.equal(ms, LiteratureAgentChatPane.HEALTH_POLL_MS);
      tick = task;
      return 7;
    },
    cancel() { tick = null; },
  });
  assert.equal(LiteratureAgentChatPane.HEALTH_POLL_MS >= 15000, true);
  const doc = createDocument();
  const body = createElement("section");
  section.onInit({ body, doc, item, tabType: "library" });
  section.onItemChange({ body, doc, item, tabType: "library", setEnabled() {} });
  section.onRender({ body, doc, item, tabType: "library" });
  await section.onAsyncRender({ body, doc, item, tabType: "library" });
  const box = walkAll(body, ".question")[0];
  const radio = walkAll(body, "input").find((node) => node.attributes.value === "claude");
  box.value = "Keep this draft";
  box.listeners.input();
  box.selectionStart = 5;
  box.selectionEnd = 9;
  box.focus();
  doc.activeElement = box;
  const beforeCalls = healthCalls;
  await tick();
  assert.equal(healthCalls, beforeCalls + 1);
  assert.equal(walkAll(body, ".question")[0], box);
  assert.equal(box.value, "Keep this draft");
  assert.equal(box.selectionStart, 5);
  assert.equal(box.selectionEnd, 9);
  assert.equal(box.focused, true);
  assert.equal(walkAll(body, "input").find((node) => node.attributes.value === "claude"), radio);
  await walkAll(body, ".reset")[0].click();
  assert.equal(walkAll(body, ".question")[0].value, "");
});
