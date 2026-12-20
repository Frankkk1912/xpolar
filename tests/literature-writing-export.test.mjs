import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const skill = readFileSync(new URL("../skills/literature-writing/SKILL.md", import.meta.url), "utf8");
const exportRef = readFileSync(new URL("../skills/literature-writing/references/draft-markers-and-export.md", import.meta.url), "utf8");

test("literature-writing saves draft.md and auto-exports Word plus the audit table", () => {
	assert.match(skill, /review_save_draft/);
	assert.match(skill, /draft\.md/);
	assert.match(skill, /Open Word/);
	assert.match(skill, /Refresh Word/);
	assert.match(exportRef, /review_save_draft/);
	assert.match(exportRef, /\.audit\.md/);
});

test("literature-writing accepts a Zotero Evidence sidebar handoff", () => {
	assert.match(skill, /literature-handoff\/latest\.json/);
	assert.match(skill, /item_key/);
	assert.match(skill, /Evidence sidebar/);
});
