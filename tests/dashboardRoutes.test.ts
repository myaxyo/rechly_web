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
