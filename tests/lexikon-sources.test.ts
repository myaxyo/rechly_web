import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LEXIKON_CATALOG } from "../src/lib/tools/lexikonCatalog";

describe("Lexikon sources", () => {
    it("every entry names at least one official https source and a review date", () => {
        for (const entry of LEXIKON_CATALOG) {
            assert.ok(entry.sources.length > 0, `${entry.slug}: no sources`);
            for (const source of entry.sources) {
                assert.ok(source.label.trim(), `${entry.slug}: empty source label`);
                assert.match(source.href, /^https:\/\/[^\s"<>]+$/, `${entry.slug}: ${source.href}`);
            }
            assert.match(entry.reviewed, /^\d{4}-\d{2}-\d{2}$/, entry.slug);
            assert.ok(entry.reviewed >= entry.published, `${entry.slug}: reviewed before published`);
        }
    });
});
