import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Short-lived signed download links for MCP file delivery (invoice PDFs).
 * A link carries userId + invoiceId + expiry, HMAC-signed with a key
 * derived from MCP_FILE_SIGNING_SECRET or (fallback) APPWRITE_API_KEY, so
 * a link pasted into a chat log expires in minutes instead of becoming a
 * permanent public invoice URL like the customer share token.
 */

const LINK_TTL_MS = 15 * 60_000;

interface FileLinkPayload {
    u: string; // userId
    i: string; // invoiceId
    e: number; // expiry epoch ms
}

function signingKey(secret: string): Buffer {
    return createHash("sha256").update(`rechly-mcp-file:${secret}`).digest();
}

export function signFileLink(secret: string, userId: string, invoiceId: string, now = Date.now()): string {
    const payload: FileLinkPayload = { u: userId, i: invoiceId, e: now + LINK_TTL_MS };
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = createHmac("sha256", signingKey(secret)).update(encoded).digest("base64url");
    return `${encoded}.${signature}`;
}

export function verifyFileLink(
    secret: string,
    token: string,
    now = Date.now(),
): { userId: string; invoiceId: string } | null {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, signature] = parts;
    const expected = createHmac("sha256", signingKey(secret)).update(encoded).digest("base64url");
    const given = Buffer.from(signature);
    const wanted = Buffer.from(expected);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
    try {
        const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as FileLinkPayload;
        if (!payload.u || !payload.i || !Number.isFinite(payload.e) || payload.e < now) return null;
        return { userId: payload.u, invoiceId: payload.i };
    } catch {
        return null;
    }
}

/** Secret for link signing; null when neither dedicated nor API-key secret exists. */
export function getFileSigningSecret(
    env: Record<string, string | undefined> = process.env,
): string | null {
    return env.MCP_FILE_SIGNING_SECRET?.trim() || env.APPWRITE_API_KEY?.trim() || null;
}

export function fileLinkUrl(issuer: string, token: string): string {
    return `${issuer}/api/mcp/files/${token}`;
}
