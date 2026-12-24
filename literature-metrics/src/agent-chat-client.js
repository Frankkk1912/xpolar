/*
 * Loopback client for the local XPOLAR agent-chat helper.
 *
 * Reads <dataDir>/agent-chat/helper.json, talks only to 127.0.0.1 with the
 * pairing token, and never logs or returns that token to the UI. Chat cards
 * stay in memory: this module has no write API for evidence.jsonl or Zotero.
 *
 * "var" so Services.scriptloader.loadSubScript attaches the export to the
 * caller's scope; assigning to globalThis would miss the scope and crash startup.
 */
// eslint-disable-next-line no-unused-vars -- this var IS the module export
var LiteratureAgentChatClient = (function () {
  "use strict";

  const LOOPBACK_HOST = "127.0.0.1";
  const MAX_PAIRING_BYTES = 4096;
  const ITEM_KEY = /^[A-Z0-9]{1,16}$/;
  const CHAT_CARD_ID = /^CHAT-[A-Z0-9][A-Z0-9_-]{0,62}$/;
  const SAVED_CARD_ID = /^EC-[A-Z0-9]+-\d{4}$/;
  const AGENT_IDS = ["claude", "codex", "agent", "gemini"];

  function pairingFilePath(dataDir, join) {
    return join(dataDir, "agent-chat", "helper.json");
  }

  function helperUrl(port, path) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("Helper port is invalid.");
    }
    const suffix = typeof path === "string" && path.startsWith("/") ? path : "/";
    return "http://" + LOOPBACK_HOST + ":" + port + suffix;
  }

  function parsePairing(text) {
    if (typeof text !== "string" || !text.trim()) return { ok: false, reason: "missing" };
    let parsed;
    try { parsed = JSON.parse(text); }
    catch { return { ok: false, reason: "invalid" }; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, reason: "invalid" };
    const port = parsed.port;
    const token = parsed.token;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, reason: "invalid" };
    if (typeof token !== "string" || !token.trim()) return { ok: false, reason: "invalid" };
    return {
      ok: true,
      pairing: {
        port,
        token: token.trim(),
        pid: Number.isInteger(parsed.pid) ? parsed.pid : 0,
        helper_version: typeof parsed.helper_version === "string" ? parsed.helper_version : "",
        helper_build: typeof parsed.helper_build === "string" ? parsed.helper_build : "",
      },
    };
  }

  function normalizeAgentId(raw) {
    const value = String(raw || "").trim().toLowerCase();
    if (value === "claude" || value === "claude-code") return "claude";
    if (value === "codex") return "codex";
    if (value === "agent" || value === "grok" || value === "grok-build" || value === "cursor" || value === "cursor-agent") {
      return "agent";
    }
    if (value === "gemini" || value === "gemini-cli") return "gemini";
    return null;
  }

  function agentLabel(id) {
    if (id === "claude") return "Claude Code";
    if (id === "codex") return "Codex";
    if (id === "agent") return "Grok Build";
    if (id === "gemini") return "Gemini CLI";
    return String(id || "");
  }

  function createSseParser(onEvent) {
    let buffer = "";
    let eventName = "message";
    let dataLines = [];

    function flush() {
      if (!dataLines.length) {
        eventName = "message";
        return;
      }
      const raw = dataLines.join("\n");
      const name = eventName || "message";
      dataLines = [];
      eventName = "message";
      let data = raw;
      try { data = JSON.parse(raw); }
      catch { /* keep the raw string when the helper sent non-JSON data */ }
      if (typeof onEvent === "function") onEvent({ event: name, data });
    }

    function push(chunk) {
      buffer += String(chunk == null ? "" : chunk);
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        let line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        if (line === "") {
          flush();
          continue;
        }
        if (line.startsWith(":")) continue;
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim() || "message";
          continue;
        }
        if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).replace(/^ /, ""));
        }
      }
    }

    function end() {
      if (buffer) push("\n");
      if (dataLines.length) flush();
    }

    return { push, end };
  }

  function authHeaders(token) {
    return {
      authorization: "Bearer " + token,
      "x-xpolar-helper-token": token,
    };
  }

  function publicHealth(body) {
    const agents = [];
    const seen = new Set();
    for (const entry of Array.isArray(body && body.agents) ? body.agents : []) {
      const id = normalizeAgentId(entry && entry.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      agents.push({
        id,
        label: agentLabel(id),
        cli_found: !!(entry && entry.cli_found),
        logged_in: !!(entry && entry.logged_in),
        version: entry && typeof entry.version === "string" ? entry.version : null,
      });
    }
    for (const id of AGENT_IDS) {
      if (seen.has(id)) continue;
      agents.push({ id, label: agentLabel(id), cli_found: false, logged_in: false, version: null });
    }
    agents.sort((left, right) => AGENT_IDS.indexOf(left.id) - AGENT_IDS.indexOf(right.id));
    return {
      helper_version: body && typeof body.helper_version === "string" ? body.helper_version : "",
      helper_build: body && typeof body.helper_build === "string" ? body.helper_build : "",
      mcp_ready: !!(body && body.mcp_ready),
      agents,
    };
  }

  function classifyHealth(snapshot) {
    if (!snapshot || snapshot.state === "helper_down") {
      return { state: "helper_down", reason: snapshot && snapshot.reason ? snapshot.reason : "missing" };
    }
    if (snapshot.state === "unauthorized") return { state: "unauthorized" };
    if (snapshot.state === "unreachable") return { state: "unreachable", reason: snapshot.reason || "network" };
    const health = snapshot.health || publicHealth(null);
    const ready = health.agents.filter((agent) => agent.cli_found && agent.logged_in);
    if (!health.mcp_ready) return { state: "mcp_missing", health, ready };
    if (!ready.length) {
      if (health.agents.every((agent) => !agent.cli_found)) return { state: "no_cli", health, ready };
      return { state: "signed_out", health, ready };
    }
    return { state: "ready", health, ready };
  }

  function attachmentKey(value) {
    return typeof value === "string" && ITEM_KEY.test(value) ? value : null;
  }

  function pageLabel(value) {
    return typeof value === "string" && value.trim() ? value : null;
  }

  function toPaneCard(card, scopeItemKey) {
    if (!card || typeof card !== "object") return null;
    const cardId = typeof card.card_id === "string" ? card.card_id : (typeof card.cardId === "string" ? card.cardId : "");
    const itemKey = typeof card.item_key === "string" ? card.item_key : (typeof card.itemKey === "string" ? card.itemKey : "");
    if (!CHAT_CARD_ID.test(cardId) || SAVED_CARD_ID.test(cardId)) return null;
    if (!ITEM_KEY.test(scopeItemKey || "") || itemKey !== scopeItemKey) return null;
    const quote = typeof card.quote === "string" ? card.quote : "";
    if (!/\S/.test(quote)) return null;
    const pageSource = card.page_source || card.pageSource;
    if (pageSource !== "exact" && pageSource !== "approximate" && pageSource !== "none") return null;
    const page = card.page === undefined || card.page === null ? null : card.page;
    if (page !== null && (!Number.isInteger(page) || page < 1)) return null;
    const label = pageLabel(card.page_label != null ? card.page_label : card.pageLabel);
    if (pageSource === "none" && (page !== null || label !== null)) return null;
    const key = attachmentKey(card.attachment_key != null ? card.attachment_key : card.attachmentKey);
    if (pageSource === "exact" && (page === null || key === null)) return null;
    const support = card.support_tier || card.supportTier;
    return {
      cardId,
      itemKey,
      quote,
      claim: typeof card.claim === "string" && /\S/.test(card.claim) ? card.claim : null,
      page,
      pageLabel: label,
      pageSource,
      supportTier: support === "abstract" || support === "full_text" ? support : null,
      attachmentKey: key,
      origin: "chat",
      quoteVerified: card.quote_verified === true,
      verification: typeof card.verification === "string" ? card.verification : "schema_only",
      ephemeral: true,
    };
  }

  function create(deps) {
    if (!deps || typeof deps.readPairing !== "function") {
      throw new Error("Agent chat client needs a pairing reader.");
    }
    const fetchFn = typeof deps.fetch === "function" ? deps.fetch : null;
    const AbortControllerFn = deps.AbortController || (typeof AbortController === "function" ? AbortController : null);
    let active = null;

    async function discover() {
      let raw;
      try { raw = await deps.readPairing(); }
      catch (error) {
        const code = error && error.code;
        if (code === "missing" || code === "ENOENT") return { ok: false, reason: "missing" };
        if (code === "symlink") return { ok: false, reason: "symlink" };
        return { ok: false, reason: "unreadable" };
      }
      if (raw == null) return { ok: false, reason: "missing" };
      return parsePairing(typeof raw === "string" ? raw : "");
    }

    async function request(pairing, path, init) {
      if (!fetchFn) {
        const error = new Error("fetch is not available");
        error.code = "unreachable";
        throw error;
      }
      const url = helperUrl(pairing.port, path);
      if (!url.startsWith("http://127.0.0.1:")) {
        const error = new Error("Helper URL is not loopback.");
        error.code = "loopback";
        throw error;
      }
      try {
        return await fetchFn(url, init);
      }
      catch (error) {
        const wrapped = new Error("The local chat helper is not reachable.");
        wrapped.code = "unreachable";
        wrapped.cause = error;
        throw wrapped;
      }
    }

    async function health(options) {
      const found = await discover();
      if (!found.ok) return classifyHealth({ state: "helper_down", reason: found.reason });
      try {
        const refresh = !!(options && options.refresh);
        const response = await request(found.pairing, refresh ? "/v1/health?refresh=1" : "/v1/health", {
          method: "GET",
          headers: authHeaders(found.pairing.token),
        });
        if (response.status === 401) return classifyHealth({ state: "unauthorized" });
        if (!response.ok) return classifyHealth({ state: "unreachable", reason: "http_" + response.status });
        const body = await response.json();
        return classifyHealth({ state: "ok", health: publicHealth(body) });
      }
      catch (error) {
        return classifyHealth({
          state: "unreachable",
          reason: error && error.code ? error.code : "network",
        });
      }
    }

    function inFlight() {
      return !!active;
    }

    async function cancel() {
      const current = active;
      if (!current) return { cancelled: false };
      current.cancelled = true;
      try { current.abort && current.abort.abort(); }
      catch { /* abort is best-effort */ }
      try {
        const stopped = current.reader && current.reader.cancel();
        if (stopped && typeof stopped.catch === "function") stopped.catch(() => {});
      }
      catch { /* reader cancel is best-effort */ }
      if (current.turnId && current.pairing) {
        try {
          await request(current.pairing, "/v1/turns/" + encodeURIComponent(current.turnId) + "/cancel", {
            method: "POST",
            headers: { ...authHeaders(current.pairing.token), "content-type": "application/json" },
            body: "{}",
          });
        }
        catch { /* the helper also cancels when the SSE socket closes */ }
      }
      if (active === current) active = null;
      return { cancelled: true, turnId: current.turnId || null };
    }

    async function startTurn(input, handlers) {
      if (active) {
        const error = new Error("A chat turn is already running.");
        error.code = "turn_in_flight";
        throw error;
      }
      const found = await discover();
      if (!found.ok) {
        const error = new Error("The local chat helper is not running.");
        error.code = "helper_down";
        throw error;
      }
      const agent = normalizeAgentId(input && input.agent);
      const itemKey = input && typeof input.item_key === "string" ? input.item_key : "";
      const question = input && typeof input.question === "string" ? input.question.trim() : "";
      if (!agent) {
        const error = new Error("Choose Claude Code, Codex, Grok Build, or Gemini CLI.");
        error.code = "invalid_agent";
        throw error;
      }
      if (!ITEM_KEY.test(itemKey) || !question) {
        const error = new Error("Ask about the current item.");
        error.code = "invalid_turn";
        throw error;
      }
      const abort = AbortControllerFn ? new AbortControllerFn() : null;
      const session = { abort, pairing: found.pairing, turnId: null, cancelled: false, reader: null };
      active = session;
      const emit = (name, payload) => {
        if (handlers && typeof handlers[name] === "function") handlers[name](payload);
      };
      try {
        const body = {
          agent,
          item_key: itemKey,
          question,
          locale: input.locale === "zh" ? "zh" : "en",
        };
        if (typeof input.title === "string" && input.title) body.title = input.title.slice(0, 500);
        if (input.library_type === "user" || input.library_type === "group") body.library_type = input.library_type;
        if (Number.isInteger(input.library_id)) body.library_id = input.library_id;
        if (typeof input.attachment_key === "string" && ITEM_KEY.test(input.attachment_key)) {
          body.attachment_key = input.attachment_key;
        }
        if (Number.isInteger(input.page) && input.page >= 1) body.page = input.page;
        if (typeof input.selection === "string" && input.selection) body.selection = input.selection.slice(0, 8000);

        const response = await request(found.pairing, "/v1/turns", {
          method: "POST",
          headers: { ...authHeaders(found.pairing.token), "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: abort ? abort.signal : undefined,
        });
        if (response.status === 409) {
          let detail = {};
          try { detail = await response.json(); }
          catch { detail = {}; }
          const error = new Error(detail.error || "turn_rejected");
          error.code = detail.error || "turn_rejected";
          throw error;
        }
        if (response.status === 401) {
          const error = new Error("unauthorized");
          error.code = "unauthorized";
          throw error;
        }
        if (!response.ok) {
          const error = new Error("http_" + response.status);
          error.code = "http_" + response.status;
          throw error;
        }

        const cards = [];
        let done = null;
        const parser = createSseParser((entry) => {
          if (session.cancelled) return;
          if (entry.event === "status") {
            if (entry.data && typeof entry.data.turn_id === "string") session.turnId = entry.data.turn_id;
            emit("onStatus", entry.data);
          }
          else if (entry.event === "token") emit("onToken", entry.data);
          else if (entry.event === "tool") emit("onTool", entry.data);
          else if (entry.event === "card") {
            const mapped = toPaneCard(entry.data, itemKey);
            if (mapped) {
              cards.push(mapped);
              emit("onCard", mapped);
            }
          }
          else if (entry.event === "error") emit("onError", entry.data);
          else if (entry.event === "done") {
            done = entry.data;
            emit("onDone", entry.data);
          }
        });

        if (response.body && typeof response.body.getReader === "function") {
          const reader = response.body.getReader();
          session.reader = reader;
          const decoder = new TextDecoder("utf-8");
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            parser.push(decoder.decode(chunk.value, { stream: true }));
          }
          parser.push(decoder.decode());
          parser.end();
        }
        else {
          parser.push(await response.text());
          parser.end();
        }

        if (session.cancelled) return { cancelled: true, turnId: session.turnId, cards };
        const answerCards = [];
        const sourceCards = done && done.answer && Array.isArray(done.answer.cards) ? done.answer.cards
          : (done && Array.isArray(done.cards) ? done.cards : cards);
        for (const card of sourceCards) {
          const mapped = card && card.cardId ? card : toPaneCard(card, itemKey);
          if (mapped && mapped.itemKey === itemKey) answerCards.push(mapped);
        }
        return {
          cancelled: !!(done && done.cancelled),
          turnId: session.turnId,
          unverified: !!(done && done.unverified),
          answer_markdown: done && done.answer && typeof done.answer.answer_markdown === "string"
            ? done.answer.answer_markdown
            : (done && typeof done.answer_markdown === "string" ? done.answer_markdown : ""),
          cards: done && done.unverified ? [] : (answerCards.length ? answerCards : cards),
          handoff: done && done.answer ? done.answer.handoff : null,
          error: done && done.error ? done.error : null,
          done,
        };
      }
      catch (error) {
        if (session.cancelled || (error && (error.name === "AbortError" || error.code === "ABORT_ERR" || error.code === 20))) {
          return { cancelled: true, turnId: session.turnId, cards: [] };
        }
        throw error;
      }
      finally {
        if (active === session) active = null;
      }
    }

    async function helperJson(path, init) {
      const found = await discover();
      if (!found.ok) {
        const error = new Error("The local chat helper is not running.");
        error.code = "helper_down";
        throw error;
      }
      const response = await request(found.pairing, path, {
        ...init,
        headers: { ...authHeaders(found.pairing.token), ...(init && init.headers ? init.headers : {}) },
      });
      if (response.status === 401) {
        const error = new Error("unauthorized");
        error.code = "unauthorized";
        throw error;
      }
      let body = {};
      try { body = await response.json(); }
      catch { body = {}; }
      if (!response.ok) {
        const error = new Error(body.message || body.error || ("http_" + response.status));
        error.code = body.error || ("http_" + response.status);
        throw error;
      }
      return body;
    }

    async function listReviews(query) {
      const params = [];
      if (query && typeof query.item_key === "string" && ITEM_KEY.test(query.item_key)) {
        params.push("item_key=" + encodeURIComponent(query.item_key));
      }
      if (query && typeof query.slug === "string" && query.slug) {
        params.push("slug=" + encodeURIComponent(query.slug));
      }
      if (!params.length) {
        const error = new Error("Pass item_key or slug.");
        error.code = "invalid_query";
        throw error;
      }
      if (query && (query.library_type === "user" || query.library_type === "group")) {
        params.push("library_type=" + encodeURIComponent(query.library_type));
      }
      if (query && Number.isInteger(query.library_id)) {
        params.push("library_id=" + encodeURIComponent(String(query.library_id)));
      }
      return helperJson("/v1/reviews?" + params.join("&"), { method: "GET" });
    }

    async function refreshReview(input) {
      const slug = input && typeof input.slug === "string" ? input.slug : "";
      if (!slug) {
        const error = new Error("Review slug is required.");
        error.code = "invalid_slug";
        throw error;
      }
      const body = { slug };
      if (input.library_type === "user" || input.library_type === "group") body.library_type = input.library_type;
      if (Number.isInteger(input.library_id)) body.library_id = input.library_id;
      return helperJson("/v1/reviews/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    }

    return Object.freeze({
      discover,
      health,
      startTurn,
      cancel,
      inFlight,
      listReviews,
      refreshReview,
    });
  }

  function refuseSymlink(Components, target) {
    try {
      const file = Components.classes["@mozilla.org/file/local;1"].createInstance(Components.interfaces.nsIFile);
      file.initWithPath(target);
      if (file.isSymlink()) {
        const error = new Error("Unsafe pairing symlink.");
        error.code = "symlink";
        throw error;
      }
    }
    catch (error) {
      if (error && error.code === "symlink") throw error;
    }
  }

  function createDesktop({ Zotero, Services, Components, IOUtils, PathUtils, fetch: fetchFn, AbortController: AbortControllerFn }) {
    if (typeof LiteratureDataDir === "undefined" || !LiteratureDataDir || typeof LiteratureDataDir.resolve !== "function") {
      throw new Error("LiteratureDataDir is not loaded.");
    }
    const env = (key) => Services.env.get(key);
    const home = Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
    const dataDir = LiteratureDataDir.resolve({
      env, isWin: !!Zotero.isWin, isMac: !!Zotero.isMac, home, join: PathUtils.join,
    });
    const pairingPath = pairingFilePath(dataDir, PathUtils.join.bind(PathUtils));
    return create({
      fetch: fetchFn,
      AbortController: AbortControllerFn,
      async readPairing() {
        refuseSymlink(Components, pairingPath);
        if (!(await IOUtils.exists(pairingPath))) {
          const error = new Error("Pairing file is missing.");
          error.code = "missing";
          throw error;
        }
        refuseSymlink(Components, pairingPath);
        const info = await IOUtils.stat(pairingPath);
        if (info.type !== "regular" || info.size > MAX_PAIRING_BYTES) {
          const error = new Error("Unsafe pairing file.");
          error.code = "unreadable";
          throw error;
        }
        if (typeof IOUtils.readUTF8 === "function") return IOUtils.readUTF8(pairingPath);
        const bytes = await IOUtils.read(pairingPath);
        return new TextDecoder("utf-8").decode(bytes);
      },
    });
  }

  return Object.freeze({
    LOOPBACK_HOST,
    MAX_PAIRING_BYTES,
    pairingFilePath,
    helperUrl,
    parsePairing,
    normalizeAgentId,
    agentLabel,
    createSseParser,
    publicHealth,
    classifyHealth,
    toPaneCard,
    create,
    createDesktop,
  });
})();
