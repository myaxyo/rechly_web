import { MCP_SCOPES } from "./store";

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
        },
    };
}
