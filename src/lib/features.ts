/**
 * Platform module flags.
 * Integrated modules are enabled by default as part of the unified Rechly platform,
 * and can be explicitly disabled via `=0` (e.g. kill-switch in deployment env).
 */
export function isWorkspaceEnabled(): boolean {
    return process.env.NEXT_PUBLIC_RECHLY_WORKSPACE_ENABLED !== "0";
}

export function isTermineEnabled(): boolean {
    return process.env.NEXT_PUBLIC_RECHLY_TERMINE_ENABLED !== "0";
}

/**
 * MCP connector (ChatGPT/Claude/Grok) is opt-in, unlike the modules above:
 * it opens a new authenticated API surface, so an instance only exposes it
 * when the operator explicitly sets NEXT_PUBLIC_RECHLY_MCP_ENABLED=1 (and
 * the mcp_tokens/mcp_oauth_clients collections exist).
 */
export function isMcpEnabled(): boolean {
    return process.env.NEXT_PUBLIC_RECHLY_MCP_ENABLED === "1";
}
