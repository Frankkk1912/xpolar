/*
 * In-Zotero agent chat section. Talks to the local helper over loopback SSE.
 * Answers stay in the pane: this section never writes evidence.jsonl, notes,
 * annotations, or item metadata.
 *
 * Header and sidenav labels use Fluent ids. Body copy follows Zotero.locale.
 *
 * "var" so Services.scriptloader.loadSubScript attaches the export to the
 * caller's scope; assigning to globalThis would miss the scope and crash startup.
 */
// eslint-disable-next-line no-unused-vars -- this var IS the module export
var LiteratureAgentChatPane = (function () {
  "use strict";

  const PANE_ID = "agent-chat";
  const PLUGIN_ID = "literature-metrics@frank-ai4s.local";
  const HEADER_L10N_ID = "literature-metrics-agent-chat-header";
  const SIDENAV_L10N_ID = "literature-metrics-agent-chat-sidenav";
  const HEADER_ICON = "icons/16/chat.svg";
  const SIDENAV_ICON = "icons/20/chat.svg";
  const XHTML_NS = "http://www.w3.org/1999/xhtml";
  const HEALTH_POLL_MS = 15000;

  const STRINGS = {
    en: {
      refresh: "Refresh",
      ask: "Ask",
      stop: "Stop",
      reset: "New question",
      copyHandoff: "Copy handoff",
      placeholder: "Ask about this item…",
      helperDown: "The local chat helper is not running.",
      helperStarting: "Starting local helper…",
      startHelper: "Start helper",
      retryHelper: "Retry",
      helperUnreachable: "The local chat helper did not answer. Start it again, then refresh.",
      nodeMissing: "Node.js 22.13 or newer is required to run the local chat helper. Install Node.js, then click Start helper.",
      nodeTooOld: "This Node.js is too old for the local chat helper. Install Node.js 22.13 or newer, then click Start helper.",
      helperMissing: "The local chat helper is missing from this add-on. Reinstall the Zotero add-on, then click Start helper.",
      installNode: "Install Node.js",
      unauthorized: "The helper rejected this pairing token. Restart the helper so it can write a fresh pairing file, then refresh.",
      mcpMissing: "The helper is running, but the XPOLAR Zotero tools are not ready. Finish XPOLAR setup, then refresh.",
      noCli: "No Claude Code, Codex, Grok Build, or Gemini CLI is available. Install and sign in to one of those CLIs, then refresh. This pane never asks for an API key.",
      signedOut: "A supported CLI was found, but none is signed in. Sign in with the CLI, then refresh. This pane never asks for an API key.",
      ready: "Helper ready.",
      claude: "Claude Code",
      codex: "Codex",
      agent: "Grok Build",
      gemini: "Gemini CLI",
      missingCli: "not installed",
      signedOutCli: "installed, signed out",
      readyCli: "ready",
      scopeItem: "Current item",
      scopePdf: "Current PDF",
      streaming: "Answering…",
      cancelled: "Stopped. Partial answer kept.",
      unverified: "The helper could not verify this answer. Cards are hidden.",
      emptyAnswer: "Ask a question about the selected item or the open PDF.",
      inFlight: "Wait for the current answer, or press Stop.",
      needAgent: "Choose a signed-in agent first.",
      needQuestion: "Type a question first.",
      needItem: "Select a regular item, or open a PDF that belongs to one.",
      turnFailed: "The turn failed.",
      fullText: "Full text",
      abstract: "Abstract only",
      exact: "Exact page",
      approximate: "Approximate page",
      noPage: "No page number",
      pageUnknown: "Page not recorded",
      unverifiedQuote: "Unverified quote",
      page: "p. {page} ({label})",
      pageOnly: "p. {page}",
      pageLabel: "p. {label}",
      openExact: "Open the PDF at this page.",
      openAttachment: "Open the PDF without jumping to a page.",
      abstractJump: "Abstract-only cards do not open a PDF page.",
      noAttachment: "This card has no PDF attachment.",
      readerUnavailable: "Zotero Reader could not open this attachment.",
      handoffCopied: "Handoff copied.",
      toolItem: "Reading item",
      toolFulltext: "Reading PDF text",
      toolContext: "Reading full-text context",
      toolAnnotations: "Reading annotations",
      toolReading: "Reading an existing close reading",
      toolWhoami: "Checking Zotero",
      toolSetup: "Checking setup",
      toolOther: "Using a read-only tool",
    },
    zh: {
      refresh: "刷新",
      ask: "提问",
      stop: "停止",
      reset: "新问题",
      copyHandoff: "复制交接说明",
      placeholder: "询问这篇文献…",
      helperDown: "本地对话助手没有在运行。",
      helperStarting: "正在启动本地助手…",
      startHelper: "启动助手",
      retryHelper: "重试",
      helperUnreachable: "本地对话助手没有响应。请重新启动后再刷新。",
      nodeMissing: "运行本地对话助手需要 Node.js 22.13 或更新版本。请先安装 Node.js，再点“启动助手”。",
      nodeTooOld: "当前 Node.js 版本过旧。请安装 Node.js 22.13 或更新版本，再点“启动助手”。",
      helperMissing: "这个插件里没有本地对话助手。请重新安装 Zotero 插件，再点“启动助手”。",
      installNode: "安装 Node.js",
      unauthorized: "助手拒绝了这次配对令牌。请重新启动助手以写入新的配对文件，然后再刷新。",
      mcpMissing: "助手已在运行，但 XPOLAR 的 Zotero 工具还没准备好。请先完成 XPOLAR 设置，再刷新。",
      noCli: "没有可用的 Claude Code、Codex、Grok Build 或 Gemini 命令行。请安装并登录其中一个，再刷新。这里不会要求填写 API 密钥。",
      signedOut: "已找到可用的命令行，但都还没有登录。请用命令行登录后再刷新。这里不会要求填写 API 密钥。",
      ready: "助手已就绪。",
      claude: "Claude Code",
      codex: "Codex",
      agent: "Grok Build",
      gemini: "Gemini CLI",
      missingCli: "未安装",
      signedOutCli: "已安装，未登录",
      readyCli: "可用",
      scopeItem: "当前文献",
      scopePdf: "当前 PDF",
      streaming: "正在回答…",
      cancelled: "已停止，保留未完成的回答。",
      unverified: "助手无法核验这次回答，因此不显示卡片。",
      emptyAnswer: "针对当前选中的文献或打开的 PDF 提问。",
      inFlight: "请等待当前回答结束，或按停止。",
      needAgent: "请先选择一个已登录的助手。",
      needQuestion: "请先输入问题。",
      needItem: "请先选择一篇文献，或打开属于某篇文献的 PDF。",
      turnFailed: "这次提问失败了。",
      fullText: "全文",
      abstract: "仅有摘要",
      exact: "精确",
      approximate: "近似",
      noPage: "无页码",
      pageUnknown: "页码未记录",
      unverifiedQuote: "未核验引语",
      page: "第 {page} 页（{label}）",
      pageOnly: "第 {page} 页",
      pageLabel: "第 {label} 页",
      openExact: "在这一页打开 PDF。",
      openAttachment: "打开 PDF，不跳转页码。",
      abstractJump: "仅有摘要的卡片不能跳转到 PDF 页。",
      noAttachment: "这张卡片没有 PDF 附件。",
      readerUnavailable: "无法在 Zotero 阅读器中打开这个附件。",
      handoffCopied: "已复制交接说明。",
      toolItem: "正在读取条目",
      toolFulltext: "正在读取 PDF 文本",
      toolContext: "正在读取全文上下文",
      toolAnnotations: "正在读取批注",
      toolReading: "正在读取已有精读",
      toolWhoami: "正在检查 Zotero",
      toolSetup: "正在检查设置",
      toolOther: "正在使用只读工具",
    },
  };

  const CSS = [
    ".literature-metrics-agent-chat { color: CanvasText; background: transparent; font-size: 12px; line-height: 1.45; min-width: 0; max-width: 100%; box-sizing: border-box; }",
    ".literature-metrics-agent-chat .toolbar, .literature-metrics-agent-chat .agents, .literature-metrics-agent-chat .composer, .literature-metrics-agent-chat .footer { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0 0 6px; }",
    ".literature-metrics-agent-chat .status, .literature-metrics-agent-chat .scope, .literature-metrics-agent-chat .tool, .literature-metrics-agent-chat .banner { margin: 0 0 6px; }",
    ".literature-metrics-agent-chat button, .literature-metrics-agent-chat select, .literature-metrics-agent-chat textarea { color: CanvasText; background: Canvas; border: 1px solid rgba(128, 128, 128, 0.55); border-radius: 3px; }",
    ".literature-metrics-agent-chat button { padding: 1px 8px; }",
    ".literature-metrics-agent-chat textarea { width: 100%; min-height: 56px; box-sizing: border-box; padding: 4px 6px; resize: vertical; }",
    ".literature-metrics-agent-chat .transcript { margin: 0 0 6px; }",
    ".literature-metrics-agent-chat .answer { white-space: pre-wrap; overflow-wrap: anywhere; margin: 0 0 6px; }",
    ".literature-metrics-agent-chat .card { border: 1px solid rgba(128, 128, 128, 0.45); background: Canvas; border-radius: 4px; padding: 6px 8px; margin: 0 0 6px; }",
    ".literature-metrics-agent-chat .meta { display: flex; flex-wrap: wrap; gap: 6px; }",
    ".literature-metrics-agent-chat .chip { border: 1px solid rgba(128, 128, 128, 0.45); border-radius: 3px; padding: 0 5px; }",
    ".literature-metrics-agent-chat .quote { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; color: CanvasText; }",
    ".literature-metrics-agent-chat .card.openable { cursor: pointer; }",
    ".literature-metrics-agent-chat .card.openable:hover { outline: 1px solid Highlight; }",
    ".literature-metrics-agent-chat .card.disabled { cursor: default; }",
    ".literature-metrics-agent-chat .agent-row { display: flex; gap: 6px; align-items: center; }",
    "@media (prefers-color-scheme: dark) {",
    "  .literature-metrics-agent-chat .card, .literature-metrics-agent-chat button, .literature-metrics-agent-chat select, .literature-metrics-agent-chat textarea { border-color: rgba(255, 255, 255, 0.28); }",
    "  .literature-metrics-agent-chat .chip { border-color: rgba(255, 255, 255, 0.28); }",
    "}",
  ].join("\n");

  function localeOf(zotero) {
    const value = zotero && (zotero.locale || (zotero.Prefs && typeof zotero.Prefs.get === "function" && zotero.Prefs.get("intl.locale.requested")));
    return String(value || "").toLowerCase().startsWith("zh") ? "zh" : "en";
  }

  function stringsFor(locale) {
    return STRINGS[locale] || STRINGS.en;
  }

  function fill(template, values) {
    return String(template).replace(/\{(\w+)\}/g, (match, key) => values[key] == null ? match : String(values[key]));
  }

  function element(doc, tag, className, text) {
    const node = typeof doc.createElementNS === "function"
      ? doc.createElementNS(XHTML_NS, tag)
      : doc.createElement(tag);
    if (className) {
      node.className = className;
      if (typeof node.setAttribute === "function") node.setAttribute("class", className);
    }
    if (text != null) node.textContent = text;
    return node;
  }

  function iconURI(rootURI, path) {
    const root = typeof rootURI === "string" ? rootURI : "";
    if (!root) return path;
    return (root.endsWith("/") ? root : root + "/") + path;
  }

  function replaceChildren(body, node) {
    if (typeof body.replaceChildren === "function") {
      body.replaceChildren(node);
      return;
    }
    while (body.firstChild) body.removeChild(body.firstChild);
    body.appendChild(node);
  }

  function pageText(strings, card) {
    if (card.page != null && card.pageLabel && card.pageLabel !== String(card.page)) {
      return fill(strings.page, { page: card.page, label: card.pageLabel });
    }
    if (card.page != null) return fill(strings.pageOnly, { page: card.page });
    if (card.pageLabel) return fill(strings.pageLabel, { label: card.pageLabel });
    return "";
  }

  function pageSourceLabel(strings, source) {
    if (source === "exact") return strings.exact;
    if (source === "approximate") return strings.approximate;
    if (source === "none") return strings.noPage;
    return strings.pageUnknown;
  }

  function toolLabel(strings, name) {
    const value = String(name || "");
    if (value.includes("zotero_get_fulltext")) return strings.toolFulltext;
    if (value.includes("zotero_get_item")) return strings.toolItem;
    if (value.includes("zotero_fulltext_context")) return strings.toolContext;
    if (value.includes("close_reading_annotations")) return strings.toolAnnotations;
    if (value.includes("close_reading_get")) return strings.toolReading;
    if (value.includes("zotero_whoami")) return strings.toolWhoami;
    if (value.includes("setup_status")) return strings.toolSetup;
    return strings.toolOther;
  }

  function helperProbed(health) {
    const state = health && health.state;
    return state === "ready" || state === "mcp_missing" || state === "no_cli" || state === "signed_out";
  }

  function helperBusyState(health) {
    const state = health && health.state;
    return state === "helper_starting" || state === "helper_down" || state === "unreachable"
      || state === "node_missing" || state === "node_too_old" || state === "helper_missing"
      || state === "unauthorized";
  }

  function statusText(strings, health) {
    const state = health && health.state;
    if (state === "ready") return strings.ready;
    if (state === "mcp_missing") return strings.mcpMissing;
    if (state === "no_cli") return strings.noCli;
    if (state === "signed_out") return strings.signedOut;
    if (state === "unauthorized") return strings.unauthorized;
    if (state === "unreachable") return strings.helperUnreachable;
    if (state === "helper_starting") return strings.helperStarting;
    if (state === "node_missing") return strings.nodeMissing;
    if (state === "node_too_old") return strings.nodeTooOld;
    if (state === "helper_missing") return strings.helperMissing;
    return strings.helperDown;
  }

  function agentStatus(strings, agent) {
    if (agent && agent.cli_found && agent.logged_in) return strings.readyCli;
    if (agent && agent.cli_found) return strings.signedOutCli;
    return strings.missingCli;
  }

  function emptyModel() {
    return {
      health: { state: "helper_down", reason: "missing" },
      selectedAgent: "",
      question: "",
      streamed: "",
      answer: "",
      tool: "",
      cards: [],
      busy: false,
      cancelled: false,
      unverified: false,
      error: "",
      notice: "",
      itemTitle: "",
      itemKey: "",
      attachmentKey: "",
      tabType: "library",
    };
  }

  function renderCard(doc, strings, card, handlers) {
    const plan = handlers && typeof handlers.plan === "function" ? handlers.plan : null;
    const decision = plan ? plan(card) : null;
    const openable = !!(decision && decision.action === "open" && handlers && typeof handlers.onOpen === "function");
    const block = element(doc, "article", "card" + (decision ? (openable ? " openable" : " disabled") : ""));
    if (typeof block.setAttribute === "function") {
      block.setAttribute("data-card-id", card.cardId || "");
      block.setAttribute("data-origin", "chat");
      block.setAttribute("data-ephemeral", "true");
      if (card.supportTier) block.setAttribute("data-support-tier", card.supportTier);
      if (decision && !openable) block.setAttribute("aria-disabled", "true");
      if (openable) {
        block.setAttribute("role", "button");
        block.setAttribute("tabindex", "0");
      }
    }
    if (decision) {
      const reason = decision.reason;
      block.title = openable
        ? (decision.pageIndex === null ? strings.openAttachment : strings.openExact)
        : (reason === "abstract-only" ? strings.abstractJump
          : reason === "unavailable" ? strings.readerUnavailable
          : strings.noAttachment);
    }
    if (openable) {
      const activate = () => handlers.onOpen(card, decision);
      block.addEventListener("click", activate);
      block.addEventListener("keydown", (event) => {
        if (!event || (event.key !== "Enter" && event.key !== " ")) return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        return activate();
      });
    }
    const meta = element(doc, "div", "meta");
    const cardTier = card.supportTier === "abstract" ? strings.abstract : (card.supportTier === "full_text" ? strings.fullText : "");
    if (cardTier) meta.appendChild(element(doc, "span", "chip tier", cardTier));
    meta.appendChild(element(doc, "span", "chip verify", pageSourceLabel(strings, card.pageSource)));
    if (!card.quoteVerified) meta.appendChild(element(doc, "span", "chip unverified", strings.unverifiedQuote));
    block.appendChild(meta);
    const page = pageText(strings, card);
    if (page) block.appendChild(element(doc, "p", "page", page));
    if (card.claim) block.appendChild(element(doc, "p", "claim", card.claim));
    block.appendChild(element(doc, "blockquote", "quote", card.quote || ""));
    return block;
  }

  function render(doc, model, locale, handlers) {
    const strings = stringsFor(locale);
    const safe = model || emptyModel();
    const root = element(doc, "div", "literature-metrics-agent-chat");
    root.appendChild(element(doc, "style", "", CSS));

    const toolbar = element(doc, "div", "toolbar");
    const refresh = element(doc, "button", "refresh", strings.refresh);
    if (typeof refresh.setAttribute === "function") refresh.setAttribute("type", "button");
    refresh.addEventListener("click", () => handlers && handlers.onRefresh && handlers.onRefresh());
    toolbar.appendChild(refresh);
    const down = helperBusyState(safe.health) && safe.health.state !== "helper_starting" && safe.health.state !== "unauthorized";
    if (down) {
      const start = element(doc, "button", "start-helper", strings.startHelper);
      if (typeof start.setAttribute === "function") start.setAttribute("type", "button");
      start.addEventListener("click", () => handlers && handlers.onStartHelper && handlers.onStartHelper());
      toolbar.appendChild(start);
    }
    if (safe.health && (safe.health.state === "node_missing" || safe.health.state === "node_too_old")) {
      const install = element(doc, "button", "install-node", strings.installNode);
      if (typeof install.setAttribute === "function") install.setAttribute("type", "button");
      install.addEventListener("click", () => handlers && handlers.onInstallNode && handlers.onInstallNode());
      toolbar.appendChild(install);
    }
    root.appendChild(toolbar);

    root.appendChild(element(doc, "p", "status", statusText(strings, safe.health)));
    const scopeBits = [safe.tabType === "reader" && safe.attachmentKey ? strings.scopePdf : strings.scopeItem];
    if (safe.itemTitle) scopeBits.push(safe.itemTitle);
    if (safe.itemKey) scopeBits.push(safe.itemKey);
    root.appendChild(element(doc, "p", "scope", scopeBits.join(" · ")));

    const agents = element(doc, "div", "agents");
    const probed = helperProbed(safe.health);
    const healthAgents = probed
      ? ((safe.health && safe.health.health && safe.health.health.agents)
        || (safe.health && safe.health.agents)
        || [])
      : [];
    for (const agent of healthAgents) {
      const ready = !!(agent.cli_found && agent.logged_in);
      const row = element(doc, "label", "agent-row");
      const input = element(doc, "input", "agent");
      if (typeof input.setAttribute === "function") {
        input.setAttribute("type", "radio");
        input.setAttribute("name", "literature-metrics-agent-chat-agent");
        input.setAttribute("value", agent.id);
        if (!ready || safe.busy) input.setAttribute("disabled", "disabled");
        if (safe.selectedAgent === agent.id) input.setAttribute("checked", "checked");
      }
      input.disabled = !ready || !!safe.busy;
      input.checked = safe.selectedAgent === agent.id;
      input.addEventListener("change", () => {
        if (ready && handlers && handlers.onSelectAgent) handlers.onSelectAgent(agent.id);
      });
      row.appendChild(input);
      const label = agent.id === "codex" ? strings.codex
        : agent.id === "agent" ? strings.agent
        : agent.id === "gemini" ? strings.gemini
        : strings.claude;
      row.appendChild(element(doc, "span", "agent-name", label + " · " + agentStatus(strings, agent)));
      agents.appendChild(row);
    }
    root.appendChild(agents);

    const transcript = element(doc, "div", "transcript");
    if (safe.tool) transcript.appendChild(element(doc, "p", "tool", safe.tool));
    const visibleAnswer = safe.answer || safe.streamed;
    if (visibleAnswer) transcript.appendChild(element(doc, "div", "answer", visibleAnswer));
    else if (!safe.busy) transcript.appendChild(element(doc, "p", "status empty", strings.emptyAnswer));
    if (safe.busy) transcript.appendChild(element(doc, "p", "status busy", strings.streaming));
    if (safe.cancelled) transcript.appendChild(element(doc, "p", "banner cancelled", strings.cancelled));
    if (safe.unverified) transcript.appendChild(element(doc, "p", "banner unverified", strings.unverified));
    if (safe.error) transcript.appendChild(element(doc, "p", "banner error", safe.error));
    if (safe.notice) transcript.appendChild(element(doc, "p", "banner notice", safe.notice));
    for (const card of safe.cards || []) transcript.appendChild(renderCard(doc, strings, card, handlers));
    root.appendChild(transcript);

    const composer = element(doc, "div", "composer");
    const box = element(doc, "textarea", "question", "");
    box.value = safe.question || "";
    if (typeof box.setAttribute === "function") {
      box.setAttribute("placeholder", strings.placeholder);
      if (safe.busy) box.setAttribute("disabled", "disabled");
    }
    box.disabled = !!safe.busy;
    box.addEventListener("input", () => handlers && handlers.onQuestion && handlers.onQuestion(box.value));
    composer.appendChild(box);
    root.appendChild(composer);

    const footer = element(doc, "div", "footer");
    const ask = element(doc, "button", "ask", strings.ask);
    const stop = element(doc, "button", "stop", strings.stop);
    const reset = element(doc, "button", "reset", strings.reset);
    const handoff = element(doc, "button", "handoff", strings.copyHandoff);
    for (const button of [ask, stop, reset, handoff]) {
      if (typeof button.setAttribute === "function") button.setAttribute("type", "button");
    }
    ask.disabled = !!safe.busy;
    stop.disabled = !safe.busy;
    ask.addEventListener("click", () => handlers && handlers.onAsk && handlers.onAsk());
    stop.addEventListener("click", () => handlers && handlers.onStop && handlers.onStop());
    reset.addEventListener("click", () => handlers && handlers.onReset && handlers.onReset());
    handoff.addEventListener("click", () => handlers && handlers.onHandoff && handlers.onHandoff());
    footer.appendChild(ask);
    footer.appendChild(stop);
    footer.appendChild(reset);
    footer.appendChild(handoff);
    root.appendChild(footer);
    return root;
  }

  function itemTitle(item) {
    try {
      if (item && typeof item.getField === "function") return String(item.getField("title") || "");
    }
    catch { /* title is optional */ }
    return item && typeof item.title === "string" ? item.title : "";
  }

  function isPdf(attachment) {
    if (!attachment) return false;
    if (typeof attachment.isPDFAttachment === "function") return attachment.isPDFAttachment();
    return attachment.attachmentContentType === "application/pdf";
  }

  function libraryFor(Zotero, item) {
    const libraryID = item && item.libraryID;
    const library = Zotero && Zotero.Libraries && typeof Zotero.Libraries.get === "function" ? Zotero.Libraries.get(libraryID) : null;
    const isGroup = !!(library && (
      (typeof library.isGroup === "function" && library.isGroup())
      || library.libraryType === "group"
    ));
    if (!isGroup) return { type: "user", id: 0 };
    let groupID = library && Number.isInteger(library.groupID) ? library.groupID : null;
    if (groupID == null && Zotero && Zotero.Groups && typeof Zotero.Groups.getByLibraryID === "function") {
      const group = Zotero.Groups.getByLibraryID(libraryID);
      if (group && Number.isInteger(group.id)) groupID = group.id;
    }
    return { type: "group", id: Number.isInteger(groupID) ? groupID : libraryID };
  }

  function isRegularItem(item) {
    return !!(item && typeof item.isRegularItem === "function" && item.isRegularItem());
  }

  function isAttachmentItem(item) {
    if (!item) return false;
    if (typeof item.isAttachment === "function") return !!item.isAttachment();
    if (typeof item.isPDFAttachment === "function" && item.isPDFAttachment()) return true;
    return item.itemType === "attachment" || item.attachmentContentType != null;
  }

  function itemById(Zotero, id) {
    if (!Number.isInteger(id) || !Zotero || !Zotero.Items || typeof Zotero.Items.get !== "function") return null;
    try { return Zotero.Items.get(id) || null; }
    catch { return null; }
  }

  function parentOf(Zotero, item) {
    if (!item) return null;
    if (item.parentItem && typeof item.parentItem === "object") return item.parentItem;
    const parentID = Number.isInteger(item.parentItemID) ? item.parentItemID
      : (Number.isInteger(item.parentID) ? item.parentID : null);
    return parentID ? itemById(Zotero, parentID) : null;
  }

  function regularItemFor(Zotero, item) {
    if (isRegularItem(item)) return item;
    const parent = parentOf(Zotero, item);
    return isRegularItem(parent) ? parent : null;
  }

  function openReaderAttachment(Zotero) {
    try {
      const win = Zotero && typeof Zotero.getMainWindow === "function" ? Zotero.getMainWindow() : null;
      const tabs = (win && win.Zotero_Tabs) || null;
      const tabID = tabs && tabs.selectedID;
      const reader = tabID && Zotero.Reader && typeof Zotero.Reader.getByTabID === "function"
        ? Zotero.Reader.getByTabID(tabID)
        : null;
      const attachmentID = reader && (reader.itemID || (reader._item && reader._item.id));
      return itemById(Zotero, attachmentID);
    }
    catch { return null; }
  }

  function firstPdfAttachment(Zotero, item) {
    try {
      const ids = item && typeof item.getAttachments === "function" ? item.getAttachments() : [];
      for (const id of ids || []) {
        const attachment = itemById(Zotero, id);
        if (isPdf(attachment) && typeof attachment.key === "string") return attachment;
      }
    }
    catch { /* no PDF */ }
    return null;
  }

  /**
   * Zotero 7 ItemPaneManager hooks:
   * - library tabs pass the selected item, which may be a child PDF attachment
   * - reader tabs usually pass the parent regular item (`tabType === "reader"`),
   *   and pass the attachment itself when the PDF has no parent
   * Chat always talks about the regular item, plus the open PDF when one exists.
   */
  function resolveChatScope(Zotero, item, tabType) {
    const readerTab = tabType === "reader";
    const readerAttachment = readerTab ? openReaderAttachment(Zotero) : null;
    const passedPdf = isPdf(item) ? item : null;
    const regular = regularItemFor(Zotero, item)
      || regularItemFor(Zotero, readerAttachment)
      || regularItemFor(Zotero, passedPdf);
    const pdf = (isPdf(readerAttachment) && readerAttachment)
      || passedPdf
      || ((readerTab && regular) ? firstPdfAttachment(Zotero, regular) : null);
    return {
      item: regular,
      attachment: pdf && isPdf(pdf) ? pdf : null,
      tabType: tabType || "library",
      enabled: !!regular || readerTab || isAttachmentItem(item),
    };
  }

  function findByClass(node, className) {
    if (!node) return null;
    const names = String(node.className || "").split(/\s+/);
    if (names.includes(className)) return node;
    for (const child of node.children || []) {
      const found = findByClass(child, className);
      if (found) return found;
    }
    return null;
  }

  function paneRoot(body) {
    if (!body) return null;
    if (body.children && body.children[0]) return body.children[0];
    return body.firstChild || null;
  }

  function captureComposer(state) {
    const box = findByClass(paneRoot(state.body), "question");
    if (!box) return null;
    const active = state.doc && state.doc.activeElement;
    return {
      value: typeof box.value === "string" ? box.value : "",
      focused: active === box || box.focused === true,
      start: Number.isInteger(box.selectionStart) ? box.selectionStart : null,
      end: Number.isInteger(box.selectionEnd) ? box.selectionEnd : null,
    };
  }

  function restoreComposer(state, snap) {
    if (!snap) return;
    const box = findByClass(paneRoot(state.body), "question");
    if (!box) return;
    if (typeof snap.value === "string") box.value = snap.value;
    if (snap.focused && typeof box.focus === "function") box.focus();
    if (snap.start != null && snap.end != null) {
      try {
        if (typeof box.setSelectionRange === "function") box.setSelectionRange(snap.start, snap.end);
        else {
          box.selectionStart = snap.start;
          box.selectionEnd = snap.end;
        }
      }
      catch { /* selection restore is best-effort */ }
    }
  }

  function healthFingerprint(state) {
    const health = (state && state.health) || {};
    const agents = ((health.health && health.health.agents) || health.agents || []).map((agent) => [
      agent.id,
      !!agent.cli_found,
      !!agent.logged_in,
    ]);
    return JSON.stringify({
      state: health.state || "",
      reason: health.reason || "",
      selected: (state && state.selectedAgent) || "",
      agents,
    });
  }

  function handoffText(model, locale) {
    const zh = locale === "zh";
    const lines = [
      zh
        ? "请在已安装 XPOLAR 插件的 Claude Code、Codex、Grok Build 或 Gemini CLI 中继续：精读、保存证据卡、起草和 review_export（Word 用 docx）。"
        : "Continue in Claude Code, Codex, Grok Build, or Gemini CLI with the installed XPOLAR plugin for close reading, review_evidence_add, drafting, and review_export (docx for Word).",
      (zh ? "条目：" : "Item: ") + (model.itemKey || ""),
      (zh ? "问题：" : "Question: ") + (model.question || ""),
      (zh ? "助手：" : "Agent: ") + (
        model.selectedAgent === "codex" ? "Codex"
          : model.selectedAgent === "agent" ? "Grok Build"
            : model.selectedAgent === "gemini" ? "Gemini CLI"
              : "Claude Code"
      ),
    ];
    for (const card of model.cards || []) {
      lines.push((card.cardId || "CHAT") + ": " + (card.quote || ""));
    }
    return lines.join("\n");
  }

  function register(deps) {
    const Zotero = deps && deps.Zotero;
    const log = deps && typeof deps.log === "function" ? deps.log : function () {};
    const manager = Zotero && Zotero.ItemPaneManager;
    if (!manager || typeof manager.registerSection !== "function") {
      log("Item pane sections are not available in this Zotero; agent chat stays hidden.");
      return { available: false, reason: "missing-api", unregister() {} };
    }
    const states = new WeakMap();
    function stateFor(body) {
      let state = states.get(body);
      if (!state) {
        state = {
          ...emptyModel(),
          item: null,
          passedItem: null,
          doc: null,
          body: null,
          timer: null,
          painting: false,
          painted: false,
          generation: 0,
        };
        states.set(body, state);
      }
      return state;
    }

    function paint(state, options) {
      if (!state.body || !state.doc) return;
      const preserveComposer = !options || options.preserveComposer !== false;
      const snap = preserveComposer ? captureComposer(state) : null;
      if (snap && typeof snap.value === "string") state.question = snap.value;
      try {
        replaceChildren(state.body, render(state.doc, state, localeOf(Zotero), {
          onRefresh: () => refreshHealth(state, { refresh: true, autoStart: true }),
          onStartHelper: () => startHelper(state),
          onInstallNode: () => openNodeDownload(),
          onSelectAgent: (id) => { state.selectedAgent = id; paint(state); },
          onQuestion: (value) => { state.question = value; },
          onAsk: () => ask(state),
          onStop: () => stop(state),
          onReset: () => resetTurn(state),
          onHandoff: () => copyHandoff(state),
          plan: typeof deps.plan === "function" ? deps.plan : null,
          onOpen: typeof deps.openCard === "function" ? (card) => deps.openCard(card, state.item) : null,
        }));
        restoreComposer(state, snap);
        state.painted = true;
      }
      catch (error) {
        log(error && error.message ? error.message : error);
      }
    }

    function applyLaunchFailure(state, result) {
      const reason = result && result.reason;
      if (reason === "node_missing") state.health = { state: "node_missing", reason };
      else if (reason === "node_too_old") state.health = { state: "node_too_old", reason };
      else if (reason === "helper_missing") state.health = { state: "helper_missing", reason };
      else state.health = { state: "helper_down", reason: reason || "start_failed" };
    }

    async function startHelper(state) {
      if (!deps.launcher || typeof deps.launcher.ensureStarted !== "function") {
        state.health = { state: "helper_down", reason: "missing" };
        paint(state);
        return state.health;
      }
      state.health = { state: "helper_starting", reason: "starting" };
      paint(state);
      let result;
      try { result = await deps.launcher.ensureStarted({ force: true }); }
      catch { result = { ok: false, reason: "start_failed" }; }
      if (!result || !result.ok) {
        applyLaunchFailure(state, result);
        paint(state);
        return state.health;
      }
      return refreshHealth(state, { refresh: true });
    }

    function openNodeDownload() {
      const url = (deps.launcher && deps.launcher.NODE_DOWNLOAD_URL)
        || "https://nodejs.org/en/download";
      try {
        if (Zotero && typeof Zotero.launchURL === "function") Zotero.launchURL(url);
      }
      catch { /* opening the download page is best-effort */ }
    }

    async function refreshHealth(state, options) {
      const background = !!(options && options.background);
      const refresh = !!(options && options.refresh);
      const autoStart = !!(options && options.autoStart);
      const before = healthFingerprint(state);
      if (!deps.client || typeof deps.client.health !== "function") {
        state.health = { state: "helper_down", reason: "missing" };
        paint(state);
        return state.health;
      }
      try { state.health = await deps.client.health(refresh ? { refresh: true } : undefined); }
      catch { state.health = { state: "unreachable", reason: "network" }; }
      const down = state.health && (state.health.state === "helper_down" || state.health.state === "unreachable");
      if (down && autoStart && deps.launcher && typeof deps.launcher.ensureStarted === "function") {
        state.health = { state: "helper_starting", reason: "starting" };
        if (!(background && state.painted && !state.busy && healthFingerprint(state) === before)) paint(state);
        let result;
        try { result = await deps.launcher.ensureStarted(); }
        catch { result = { ok: false, reason: "start_failed" }; }
        if (result && result.ok) {
          try { state.health = await deps.client.health(refresh ? { refresh: true } : undefined); }
          catch { state.health = { state: "unreachable", reason: "network" }; }
        }
        else applyLaunchFailure(state, result);
      }
      const ready = (state.health.ready || []).map((agent) => agent.id);
      if (!ready.includes(state.selectedAgent)) state.selectedAgent = ready[0] || "";
      if (background && state.painted && !state.busy && healthFingerprint(state) === before) {
        return state.health;
      }
      paint(state);
      return state.health;
    }

    function applyScope(state, item, tabType) {
      if (item !== undefined) state.passedItem = item || null;
      const scope = resolveChatScope(Zotero, state.passedItem, tabType || state.tabType);
      state.item = scope.item;
      state.tabType = scope.tabType;
      state.itemKey = scope.item && typeof scope.item.key === "string" ? scope.item.key : "";
      state.itemTitle = itemTitle(scope.item);
      state.attachmentKey = scope.attachment && typeof scope.attachment.key === "string" ? scope.attachment.key : "";
      return scope;
    }

    async function stop(state) {
      state.generation += 1;
      if (deps.client && typeof deps.client.cancel === "function") {
        try { await deps.client.cancel(); }
        catch (error) { log(error && error.message ? error.message : error); }
      }
      state.busy = false;
      state.cancelled = true;
      paint(state);
    }

    function resetTurn(state) {
      state.question = "";
      state.streamed = "";
      state.answer = "";
      state.tool = "";
      state.cards = [];
      state.cancelled = false;
      state.unverified = false;
      state.error = "";
      state.notice = "";
      paint(state, { preserveComposer: false });
    }

    async function copyHandoff(state) {
      const text = handoffText(state, localeOf(Zotero));
      try {
        if (deps.copyText) await deps.copyText(text);
        else if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        }
        state.notice = stringsFor(localeOf(Zotero)).handoffCopied;
      }
      catch {
        state.notice = text;
      }
      paint(state);
    }

    async function ask(state) {
      const strings = stringsFor(localeOf(Zotero));
      if (state.busy || (deps.client && deps.client.inFlight && deps.client.inFlight())) {
        state.error = strings.inFlight;
        paint(state);
        return;
      }
      if (!state.selectedAgent) {
        state.error = strings.needAgent;
        paint(state);
        return;
      }
      const question = String(state.question || "").trim();
      if (!question) {
        state.error = strings.needQuestion;
        paint(state);
        return;
      }
      applyScope(state, state.passedItem, state.tabType);
      if (!state.itemKey) {
        state.error = strings.needItem;
        paint(state);
        return;
      }
      const generation = ++state.generation;
      state.busy = true;
      state.cancelled = false;
      state.unverified = false;
      state.error = "";
      state.notice = "";
      state.streamed = "";
      state.answer = "";
      state.tool = "";
      state.cards = [];
      paint(state);
      const library = libraryFor(Zotero, state.item);
      try {
        const result = await deps.client.startTurn({
          agent: state.selectedAgent,
          item_key: state.itemKey,
          title: state.itemTitle,
          library_type: library.type,
          library_id: library.id,
          attachment_key: state.attachmentKey || undefined,
          question,
          locale: localeOf(Zotero),
        }, {
          onStatus: (data) => {
            if (generation !== state.generation) return;
            if (data && data.message) state.tool = String(data.message);
            paint(state);
          },
          onToken: (data) => {
            if (generation !== state.generation) return;
            state.streamed += data && typeof data.text === "string" ? data.text : "";
            paint(state);
          },
          onTool: (data) => {
            if (generation !== state.generation) return;
            state.tool = toolLabel(strings, data && data.name);
            paint(state);
          },
          onCard: (card) => {
            if (generation !== state.generation) return;
            if (card && card.itemKey === state.itemKey) state.cards.push(card);
            paint(state);
          },
          onError: (data) => {
            if (generation !== state.generation) return;
            state.error = (data && (data.message || data.code)) || strings.turnFailed;
            paint(state);
          },
        });
        if (generation !== state.generation) return;
        if (result && result.cancelled) {
          state.cancelled = true;
        }
        else if (result) {
          state.unverified = !!result.unverified;
          state.answer = result.answer_markdown || state.streamed;
          if (!result.unverified && Array.isArray(result.cards) && result.cards.length) state.cards = result.cards;
          if (result.unverified) state.cards = [];
          if (result.error && !state.error) state.error = String(result.error);
        }
      }
      catch (error) {
        if (generation !== state.generation) return;
        state.error = error && error.message ? error.message : strings.turnFailed;
      }
      finally {
        if (generation === state.generation) {
          state.busy = false;
          paint(state);
        }
      }
    }

    async function teardown(state) {
      state.generation += 1;
      if (state.busy && deps.client && typeof deps.client.cancel === "function") {
        try { await deps.client.cancel(); }
        catch { /* teardown must not throw */ }
      }
      state.busy = false;
    }

    let registeredID = false;
    try {
      registeredID = manager.registerSection({
        paneID: PANE_ID,
        pluginID: PLUGIN_ID,
        header: { l10nID: HEADER_L10N_ID, icon: iconURI(deps.rootURI, HEADER_ICON) },
        sidenav: { l10nID: SIDENAV_L10N_ID, icon: iconURI(deps.rootURI, SIDENAV_ICON) },
        onInit(props) {
          const state = stateFor(props.body);
          state.body = props.body;
          state.doc = props.doc;
          applyScope(state, props.item, props.tabType);
          if (state.timer != null || !deps.schedule) return;
          state.timer = deps.schedule(() => {
            if (state.busy) return;
            return refreshHealth(state, { background: true, autoStart: true });
          }, HEALTH_POLL_MS);
        },
        onDestroy(props) {
          const state = states.get(props.body);
          if (state) {
            if (state.timer != null && deps.cancel) deps.cancel(state.timer);
            teardown(state);
          }
          states.delete(props.body);
        },
        onItemChange(props) {
          const scope = resolveChatScope(Zotero, props.item, props.tabType);
          if (typeof props.setEnabled === "function") props.setEnabled(scope.enabled);
          const state = stateFor(props.body);
          const nextKey = scope.item && typeof scope.item.key === "string" ? scope.item.key : "";
          if (state.itemKey && nextKey !== state.itemKey) {
            teardown(state);
            resetTurn(state);
          }
          applyScope(state, props.item, props.tabType);
          state.doc = props.doc || state.doc;
          state.body = props.body;
          return scope.enabled;
        },
        onRender(props) {
          const state = stateFor(props.body);
          state.body = props.body;
          state.doc = props.doc;
          applyScope(state, props.item !== undefined ? props.item : state.passedItem, props.tabType || state.tabType);
          paint(state);
        },
        onAsyncRender(props) {
          const state = stateFor(props.body);
          state.body = props.body;
          state.doc = props.doc;
          applyScope(state, props.item !== undefined ? props.item : state.passedItem, props.tabType || state.tabType);
          return refreshHealth(state, { autoStart: true });
        },
      });
    }
    catch (error) {
      log("Could not register the agent chat section: " + (error && error.message ? error.message : error));
      return { available: false, reason: "register-threw", unregister() {} };
    }
    if (!registeredID) {
      log("This Zotero rejected the agent chat section.");
      return { available: false, reason: "register-rejected", unregister() {} };
    }
    return {
      available: true,
      registeredID,
      unregister() {
        try {
          if (typeof manager.unregisterSection === "function") manager.unregisterSection(registeredID);
        }
        catch (error) {
          log("Could not unregister the agent chat section: " + (error && error.message ? error.message : error));
        }
      },
    };
  }

  return Object.freeze({
    register,
    render,
    stringsFor,
    localeOf,
    emptyModel,
    handoffText,
    resolveChatScope,
    helperProbed,
    CSS,
    PANE_ID,
    PLUGIN_ID,
    HEADER_L10N_ID,
    SIDENAV_L10N_ID,
    HEADER_ICON,
    SIDENAV_ICON,
    HEALTH_POLL_MS,
  });
})();
