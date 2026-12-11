/** Tabs of the AI & MCP page. */
export type AiPageTab = "connections" | "assistant";

export const AI_PAGE_PATH = "/dashboard/ai";

/** Link to one tab of the AI & MCP page. */
export function aiPageHref(tab: AiPageTab): string {
    return `${AI_PAGE_PATH}?tab=${tab}`;
}

/**
 * Settings tabs that moved to their own page. Old links such as
 * `/dashboard/settings?tab=connections` (help pages, bookmarks, e-mails)
 * are sent to the new place; returns null for tabs that still exist.
 */
export function movedSettingsTabTarget(tab: string | null): string | null {
    switch (tab) {
        case "ai":
            return aiPageHref("assistant");
        case "connections":
            return aiPageHref("connections");
        case "migration":
            return "/dashboard/migration";
        default:
            return null;
    }
}

/** Which AI page tab a `?tab=` value selects; MCP connections only exist when enabled. */
export function resolveAiPageTab(tab: string | null, mcpEnabled: boolean): AiPageTab {
    if (tab === "assistant") return "assistant";
    if (tab === "connections") return mcpEnabled ? "connections" : "assistant";
    return mcpEnabled ? "connections" : "assistant";
}
