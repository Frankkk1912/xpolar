/*
 * Lightweight Zotero → Literature bot context handoff.
 *
 * Builds a copyable summary of the selected item (key, citation, DOI/PMID,
 * evidence cards, review projects) and writes the same payload under the
 * workbench data directory so the Literature bot can read it without a
 * Zotero API call. Does not write the Zotero library.
 *
 * "var" so Services.scriptloader.loadSubScript attaches the export to the
 * caller's scope; assigning to globalThis would miss the scope and crash startup.
 */
// eslint-disable-next-line no-unused-vars -- this var IS the module export
var LiteratureHandoff = (function () {
  "use strict";

  const ITEM_KEY = /^[A-Z0-9]{1,16}$/;
  const MAX_CARDS = 12;
  const MAX_QUOTE = 280;

  function field(item, name) {
    try {
      return item && typeof item.getField === "function" ? String(item.getField(name) || "").trim() : "";
    }
    catch {
      return "";
    }
  }

  function pmidOf(item) {
    const extra = field(item, "extra");
    const match = extra.match(/\bPMID:\s*(\d+)\b/i);
    if (match) return match[1];
    return field(item, "PMID") || field(item, "pmid");
  }

  function creatorsOf(item) {
    if (!item || typeof item.getCreators !== "function") return "";
    try {
      return (item.getCreators() || []).map((creator) => {
        const last = creator.lastName || creator.name || "";
        const first = creator.firstName || "";
        return [last, first].filter(Boolean).join(", ");
      }).filter(Boolean).join("; ");
    }
    catch {
      return "";
    }
  }

  function citationOf(item) {
    const authors = creatorsOf(item);
    const year = field(item, "date").slice(0, 4);
    const title = field(item, "title");
    const venue = field(item, "publicationTitle") || field(item, "proceedingsTitle") || field(item, "publisher");
    return [authors, year && ("(" + year + ")"), title, venue].filter(Boolean).join(". ");
  }

  function clip(text) {
    const value = String(text || "").replace(/\s+/g, " ").trim();
    if (value.length <= MAX_QUOTE) return value;
    return value.slice(0, MAX_QUOTE - 1) + "…";
  }

  function snapshot({ item, model, projects }) {
    const itemKey = item && typeof item.key === "string" ? item.key : "";
    const cards = ((model && model.cards) || []).slice(0, MAX_CARDS).map((card) => ({
      card_id: card.cardId || "",
      quote: clip(card.quote),
      page: card.page == null ? null : card.page,
      page_label: card.pageLabel || null,
      support_tier: card.supportTier || null,
      slug: card.slug || null,
    }));
    const reviews = (projects || []).map((project) => ({
      slug: project.slug || "",
      library_dir: project.libraryDir || "",
      draft: !!(project.draft && project.draft.exists),
      docx: !!(project.docx && project.docx.exists),
      audit: !!(project.audit && project.audit.exists),
    }));
    return {
      schema_version: 1,
      kind: "literature-handoff",
      item_key: itemKey,
      title: field(item, "title"),
      doi: field(item, "DOI"),
      pmid: pmidOf(item),
      citation: citationOf(item),
      evidence_count: ((model && model.cards) || []).length,
      evidence: cards,
      reviews,
    };
  }

  function formatText(payload) {
    const lines = [
      "Literature handoff",
      "item_key: " + (payload.item_key || ""),
      "title: " + (payload.title || ""),
      "citation: " + (payload.citation || ""),
      "doi: " + (payload.doi || ""),
      "pmid: " + (payload.pmid || ""),
      "evidence_count: " + String(payload.evidence_count || 0),
    ];
    for (const card of payload.evidence || []) {
      const loc = card.page_label || (card.page != null ? String(card.page) : "");
      lines.push("- " + (card.card_id || "card") + (loc ? " p. " + loc : "") + ": " + (card.quote || ""));
    }
    if ((payload.reviews || []).length) {
      lines.push("reviews:");
      for (const review of payload.reviews) {
        lines.push("- " + review.slug + " draft=" + review.draft + " word=" + review.docx + " audit=" + review.audit);
      }
    }
    lines.push("Paste this block into the Literature bot.");
    return lines.join("\n");
  }

  function createDesktop({ Zotero, Services, Components, IOUtils, PathUtils }) {
    const env = (key) => Services.env.get(key);
    const home = Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
    const join = PathUtils.join.bind(PathUtils);
    if (typeof LiteratureDataDir === "undefined" || !LiteratureDataDir || typeof LiteratureDataDir.resolve !== "function") {
      throw new Error("LiteratureDataDir is not loaded.");
    }
    const dataDir = LiteratureDataDir.resolve({
      env, isWin: !!Zotero.isWin, isMac: !!Zotero.isMac, home, join,
    });

    async function writeJson(path, payload) {
      const body = JSON.stringify(payload, null, 2) + "\n";
      if (typeof IOUtils.makeDirectory === "function") {
        await IOUtils.makeDirectory(PathUtils.parent(path), { ignoreExisting: true, createAncestors: true });
      }
      if (typeof IOUtils.writeUTF8 === "function") {
        await IOUtils.writeUTF8(path, body);
        return;
      }
      await IOUtils.write(path, new TextEncoder().encode(body));
    }

    return Object.freeze({
      dataDir,
      snapshot,
      formatText,
      async publish(input) {
        const payload = snapshot(input);
        if (!ITEM_KEY.test(payload.item_key)) throw new Error("Handoff needs a Zotero item key.");
        const root = join(dataDir, "literature-handoff");
        await writeJson(join(root, payload.item_key + ".json"), payload);
        await writeJson(join(root, "latest.json"), payload);
        await writeJson(join(dataDir, "plugin-jobs", "literature-handoff.json"), payload);
        return payload;
      },
    });
  }

  return Object.freeze({
    snapshot,
    formatText,
    createDesktop,
  });
})();
