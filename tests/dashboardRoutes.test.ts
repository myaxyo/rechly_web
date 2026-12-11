import test from "node:test";
import assert from "node:assert/strict";
import { aiPageHref, movedSettingsTabTarget, resolveAiPageTab } from "../src/lib/dashboardRoutes";

test("old settings tabs lead to their new pages", () => {
    assert.equal(movedSettingsTabTarget("ai"), "/dashboard/ai?tab=assistant");
    assert.equal(movedSettingsTabTarget("connections"), "/dashboard/ai?tab=connections");
    assert.equal(movedSettingsTabTarget("migration"), "/dashboard/migration");
});

test("tabs that stay in settings are not redirected", () => {
    for (const tab of ["company", "booking", "account", null, "unknown"]) {
        assert.equal(movedSettingsTabTarget(tab), null);
    }
});

test("the AI page opens the MCP connections by default when MCP is enabled", () => {
    assert.equal(resolveAiPageTab(null, true), "connections");
    assert.equal(resolveAiPageTab("assistant", true), "assistant");
    assert.equal(resolveAiPageTab("connections", true), "connections");
});

test("without MCP the AI page only offers the assistant settings", () => {
    assert.equal(resolveAiPageTab(null, false), "assistant");
    assert.equal(resolveAiPageTab("connections", false), "assistant");
});

test("tab links point at the AI page", () => {
    assert.equal(aiPageHref("connections"), "/dashboard/ai?tab=connections");
});

test("the ChatGPT app is offered only on rechly.de itself", async () => {
    const { isHostedRechlyOrigin } = await import("../src/lib/env");
    assert.equal(isHostedRechlyOrigin("https://rechly.de"), true);
    assert.equal(isHostedRechlyOrigin("https://www.rechly.de"), true);
    assert.equal(isHostedRechlyOrigin("https://rechnungen.example.com"), false);
    assert.equal(isHostedRechlyOrigin("http://127.0.0.1:3000"), false);
    assert.equal(isHostedRechlyOrigin("https://rechly.de.evil.example"), false);
});
