import { getClient, MCP_SCOPES, type McpClient, type McpDatabase } from "./store";
import { isPrivateOrLoopbackHost } from "@/lib/server/security";

/**
 * Pure OAuth helpers for the MCP authorization server: issuer derived only
 * from operator-controlled NEXT_PUBLIC_APP_URL (never from request headers —
 * see the forwarded-host finding in the security audit), redirect-URI
 * validation for dynamic client registration, and discovery documents.
 */

export function getIssuer(env: Record<string, string | undefined> = process.env): string | null {
    const raw = env.NEXT_PUBLIC_APP_URL?.trim();
    if (!raw) return null;
    try {
        return new URL(raw).origin;
    } catch {
        return null;
    }
}

export function getMcpResourceUrl(issuer: string): string {
    return `${issuer}/api/mcp`;
}

/**
 * Redirect URIs accepted at registration: https everywhere, http only for
 * loopback (native-app style callbacks during local testing). No fragments,
 * no wildcards — matching at authorize time is exact-string comparison.
 */
export function isValidRedirectUri(raw: string): boolean {
    if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return false;
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        return false;
    }
    if (url.hash) return false;
    if (url.protocol === "https:") return true;
    if (url.protocol === "http:") {
        const host = url.hostname.toLowerCase();
        return host === "localhost" || host === "127.0.0.1" || host === "::1";
    }
    return false;
}

export function authorizationServerMetadata(issuer: string) {
    return {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/api/oauth/token`,
        registration_endpoint: `${issuer}/api/oauth/register`,
        revocation_endpoint: `${issuer}/api/oauth/revoke`,
        scopes_supported: [...MCP_SCOPES],
        client_id_metadata_document_supported: true,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        authorization_response_iss_parameter_supported: true,
    };
}

export function protectedResourceMetadata(issuer: string) {
    return {
        resource: getMcpResourceUrl(issuer),
        authorization_servers: [issuer],
        scopes_supported: [...MCP_SCOPES],
        bearer_methods_supported: ["header"],
    };
}

/** WWW-Authenticate value for 401s from the MCP endpoint (RFC 9728). */
export function wwwAuthenticateHeader(issuer: string): string {
    return `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource", scope="${MCP_SCOPES.join(" ")}"`;
}

export interface AuthorizeParams {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    scope: string | null;
    state: string | null;
    resource: string | null;
}

/** RFC 8707: the resource indicator, when sent, must name this MCP endpoint. */
export function isExpectedResource(value: string | null | undefined, issuer: string | null): boolean {
    if (!value) return true;
    if (!issuer) return false;
    const normalize = (u: string) => u.replace(/\/+$/, "");
    return normalize(value) === normalize(getMcpResourceUrl(issuer));
}

// ---------------------------------------------------------------------------
// Client ID Metadata Documents (CIMD) — ChatGPT's preferred registration
// ---------------------------------------------------------------------------

const cimdCache = new Map<string, { client: McpClient; at: number }>();
const CIMD_CACHE_MS = 5 * 60_000;
const CIMD_MAX_BYTES = 32 * 1024;

export function isCimdClientId(clientId: string): boolean {
    return clientId.startsWith("https://");
}

/**
 * Fetch + validate a CIMD document. The client_id IS the document URL.
 * Fetching attacker-named URLs is an SSRF surface, so this goes through
 * the same private/loopback/metadata block as user-configured AI URLs,
 * with a hard timeout and size cap, and the document must name itself.
 */
export async function fetchCimdClient(
    clientIdUrl: string,
    fetchFn: typeof fetch = fetch,
): Promise<McpClient | null> {
    const cached = cimdCache.get(clientIdUrl);
    if (cached && Date.now() - cached.at < CIMD_CACHE_MS) return cached.client;

    let url: URL;
    try {
        url = new URL(clientIdUrl);
    } catch {
        return null;
    }
    if (url.protocol !== "https:" || isPrivateOrLoopbackHost(url.hostname) || url.hash) return null;

    try {
        const res = await fetchFn(url.toString(), {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(5_000),
            redirect: "error",
        });
        if (!res.ok) return null;
        const text = await res.text();
        if (text.length > CIMD_MAX_BYTES) return null;
        const doc = JSON.parse(text) as Record<string, unknown>;
        if (doc.client_id !== clientIdUrl) return null;
        const redirectUris = Array.isArray(doc.redirect_uris)
            ? doc.redirect_uris.filter((u): u is string => typeof u === "string" && isValidRedirectUri(u))
            : [];
        if (redirectUris.length === 0) return null;
        // Public-client PKCE flow only; a document demanding another token
        // auth method (e.g. client_secret) is not acceptable here. The
        // singular field names the client's default; capability lists appear
        // as token_endpoint_auth_methods and/or ..._supported (ChatGPT's real
        // document uses the latter) — "none" must be available somewhere,
        // since our discovery advertises only "none" and the client then
        // negotiates down to it.
        const methodList = (value: unknown): string[] =>
            Array.isArray(value) ? value.filter((m): m is string => typeof m === "string") : [];
        const methods = [
            ...(typeof doc.token_endpoint_auth_method === "string" ? [doc.token_endpoint_auth_method] : []),
            ...methodList(doc.token_endpoint_auth_methods),
            ...methodList(doc.token_endpoint_auth_methods_supported),
        ];
        if (methods.length > 0 && !methods.includes("none")) return null;
        const client: McpClient = {
            clientId: clientIdUrl,
            clientName: typeof doc.client_name === "string" && doc.client_name ? doc.client_name.slice(0, 200) : "AI app",
            redirectUris,
        };
        cimdCache.set(clientIdUrl, { client, at: Date.now() });
        return client;
    } catch {
        return null;
    }
}

/** Resolve DCR-registered and CIMD (URL) clients through one entry point. */
export async function resolveClient(db: McpDatabase, clientId: string): Promise<McpClient | null> {
    if (isCimdClientId(clientId)) return fetchCimdClient(clientId);
    return getClient(db, clientId);
}

/**
 * Parse + structurally validate an authorize request. Client existence and
 * redirect-URI registration are checked by the caller against the store.
 */
export function parseAuthorizeParams(
    params: URLSearchParams,
): { ok: true; value: AuthorizeParams } | { ok: false; error: string } {
    if ((params.get("response_type") ?? "code") !== "code") {
        return { ok: false, error: "unsupported_response_type" };
    }
    const clientId = params.get("client_id") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    const codeChallenge = params.get("code_challenge") ?? "";
    if (!clientId) return { ok: false, error: "invalid_request" };
    if (!redirectUri || !isValidRedirectUri(redirectUri)) return { ok: false, error: "invalid_request" };
    if ((params.get("code_challenge_method") ?? "S256") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
        return { ok: false, error: "invalid_request" };
    }
    return {
        ok: true,
        value: {
            clientId,
            redirectUri,
            codeChallenge,
            scope: params.get("scope"),
            state: params.get("state"),
            resource: params.get("resource"),
        },
    };
}
