import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const readJson = (rel: string) => JSON.parse(readFileSync(path.join(root, rel), "utf8"));

describe("Claude plugin package", () => {
    it("marketplace lists the rechly plugin", () => {
        const market = readJson(".claude-plugin/marketplace.json");
        assert.equal(market.name, "rechly");
        assert.ok(market.owner?.name);
        assert.equal(market.plugins.length, 1);
        assert.equal(market.plugins[0].name, "rechly");
        assert.equal(market.plugins[0].source, "./plugins/rechly");
        assert.ok(existsSync(path.join(root, "plugins/rechly/.claude-plugin/plugin.json")));
    });

    it("claude plugin manifest matches", () => {
        const manifest = readJson("plugins/rechly/.claude-plugin/plugin.json");
        assert.equal(manifest.name, "rechly");
        assert.equal(manifest.license, "AGPL-3.0-only");
        assert.match(manifest.description, /Rechnung/);
        assert.ok(manifest.keywords.includes("rechnung"));
        assert.ok(manifest.keywords.includes("xrechnung"));
    });

    it("both packages use the same MCP endpoint", () => {
        const claude = readJson("plugins/rechly/.mcp.json");
        const chatgpt = readJson("plugins/rechly/mcp.json");
        assert.deepEqual(claude.mcpServers.rechly, { type: "http", url: "https://rechly.de/api/mcp" });
        assert.equal(chatgpt.mcpServers.rechly.url, claude.mcpServers.rechly.url);
    });
});
