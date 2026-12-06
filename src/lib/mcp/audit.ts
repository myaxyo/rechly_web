import { ID, Query, type Databases, type Models } from "node-appwrite";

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

export interface AuditActivityItem {
    id: string;
    tool: string;
    tokenKind: string | null;
    clientId: string | null;
    success: boolean;
    targetId: string | null;
    createdAt: string;
}

interface AuditDocument extends Models.Document {
    tool: string;
    tokenKind?: string | null;
    clientId?: string | null;
    success: boolean;
    targetId?: string | null;
}

/** Newest audited actions for exactly one user; safe to show in settings. */
export async function listUserAuditActivity(
    databases: Pick<Databases, "listDocuments">,
    userId: string,
    limit = 30,
): Promise<AuditActivityItem[]> {
    const boundedLimit = Math.min(Math.max(Math.floor(limit) || 30, 1), 100);
    const result = await databases.listDocuments(DATABASE_ID, MCP_AUDIT, [
        Query.equal("userId", userId),
        Query.orderDesc("$createdAt"),
        Query.limit(boundedLimit),
    ]);
    return (result.documents as unknown as AuditDocument[]).map((doc) => ({
        id: doc.$id,
        tool: doc.tool,
        tokenKind: doc.tokenKind ?? null,
        clientId: doc.clientId ?? null,
        success: Boolean(doc.success),
        targetId: doc.targetId ?? null,
        createdAt: doc.$createdAt,
    }));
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
