import { ID, type Databases } from "node-appwrite";

/**
 * Audit trail for state-changing MCP tool calls (and PDF exports):
 * who (userId + credential kind/client), what (tool + affected document),
 * when ($createdAt), and whether it succeeded. Stored server-only in
 * `mcp_audit`. Logging is best-effort — it must never fail a tool call.
 */

const DATABASE_ID = "rechly-db";
export const MCP_AUDIT = "mcp_audit";

export interface AuditEntry {
    userId: string;
    tool: string;
    tokenKind: string | null;
    clientId: string | null;
    success: boolean;
    targetId?: string | null;
}

export async function logToolCall(
    databases: Pick<Databases, "createDocument">,
    entry: AuditEntry,
): Promise<void> {
    try {
        await databases.createDocument(DATABASE_ID, MCP_AUDIT, ID.unique(), {
            userId: entry.userId,
            tool: entry.tool.slice(0, 50),
            tokenKind: entry.tokenKind?.slice(0, 20) ?? null,
            clientId: entry.clientId?.slice(0, 512) ?? null,
            success: entry.success,
            targetId: entry.targetId?.slice(0, 64) ?? null,
        });
    } catch {
        // Best-effort: an unavailable audit store must not break the tool.
    }
}
