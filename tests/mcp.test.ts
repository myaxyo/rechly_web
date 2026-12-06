import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
    consumeAuthCode,
    createAuthCode,
    createPersonalToken,
    listUserTokens,
    registerClient,
    resolveBearerToken,
    revokeToken,
    rotateRefreshToken,
    type McpDatabase,
} from "../src/lib/mcp/store";
import {
    authorizationServerMetadata,
    isValidRedirectUri,
    parseAuthorizeParams,
    protectedResourceMetadata,
} from "../src/lib/mcp/oauth";
import { getInvoice, getStats, listInvoices } from "../src/lib/mcp/queries";

/** Minimal in-memory Databases fake: understands equal/limit/order queries. */
function fakeDb() {
    const tables = new Map<string, Map<string, Record<string, unknown>>>();
    let seq = 0;
    const table = (name: string) => {
        if (!tables.has(name)) tables.set(name, new Map());
        return tables.get(name)!;
    };
    const db = {
        async createDocument(_db: string, col: string, id: string, data: Record<string, unknown>) {
            seq += 1;
            const stamp = new Date(Date.now() + seq).toISOString();
            const doc = { $id: id, $createdAt: stamp, $updatedAt: stamp, ...data };
            table(col).set(id, doc);
            return doc;
        },
        async getDocument(_db: string, col: string, id: string) {
            const doc = table(col).get(id);
            if (!doc) throw Object.assign(new Error("not found"), { code: 404 });
            return doc;
        },
        async updateDocument(_db: string, col: string, id: string, data: Record<string, unknown>) {
            const doc = table(col).get(id);
            if (!doc) throw Object.assign(new Error("not found"), { code: 404 });
            Object.assign(doc, data);
            return doc;
        },
        async listDocuments(_db: string, col: string, queries: string[] = []) {
            let docs = [...table(col).values()];
            for (const raw of queries) {
                const q = JSON.parse(raw) as { method: string; attribute?: string; values?: unknown[] };
                if (q.method === "equal") {
                    docs = docs.filter((d) => (q.values ?? []).includes(d[q.attribute!]));
                } else if (q.method === "limit") {
                    docs = docs.slice(0, Number(q.values?.[0] ?? 25));
                } else if (q.method === "orderDesc") {
                    docs.sort((a, b) => String(b[q.attribute!]).localeCompare(String(a[q.attribute!])));
                } else if (q.method === "orderAsc") {
                    docs.sort((a, b) => String(a[q.attribute!]).localeCompare(String(b[q.attribute!])));
                }
            }
            return { total: docs.length, documents: docs };
        },
    };
    return { db: db as unknown as McpDatabase, tables };
}

describe("personal tokens", () => {
    it("resolve only for their owner until revoked; other users cannot revoke", async () => {
        const { db } = fakeDb();
        const { id, token } = await createPersonalToken(db, "user-a", "Claude laptop", ["read"]);
        assert.match(token, /^rchly_mcp_pat_/);
        const resolved = await resolveBearerToken(db, token);
        assert.equal(resolved?.userId, "user-a");
        assert.deepEqual(resolved?.scopes, ["read"]);
        assert.equal(await resolveBearerToken(db, "rchly_mcp_pat_wrong"), null);
        assert.equal(await revokeToken(db, "user-b", id), false);
        assert.equal(await revokeToken(db, "user-a", id), true);
        assert.equal(await resolveBearerToken(db, token), null);
    });

    it("lists tokens without exposing hashes", async () => {
        const { db } = fakeDb();
        await createPersonalToken(db, "user-a", "one", ["read"]);
        const items = await listUserTokens(db, "user-a");
        assert.equal(items.length, 1);
        assert.equal("tokenHash" in items[0], false);
    });
});

describe("OAuth code flow (PKCE)", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const redirectUri = "https://claude.ai/api/mcp/auth_callback";

    async function setup() {
        const { db, tables } = fakeDb();
        const client = await registerClient(db, "Claude", [redirectUri]);
        const code = await createAuthCode(db, {
            userId: "user-a", clientId: client.clientId, redirectUri,
            codeChallenge: challenge, scopes: ["read"],
        });
        return { db, tables, client, code };
    }

    it("issues tokens once for the correct verifier; replay and wrong verifier fail", async () => {
        const { db, client, code } = await setup();
        assert.equal(await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri, codeVerifier: "wrong-verifier-value-0123456789abcdef" }), null);
        const issued = await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri, codeVerifier: verifier });
        assert.ok(issued, "correct verifier issues tokens");
        assert.match(issued.accessToken, /^rchly_mcp_at_/);
        assert.equal(await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri, codeVerifier: verifier }), null, "code is single-use");
        const resolved = await resolveBearerToken(db, issued.accessToken);
        assert.equal(resolved?.userId, "user-a");
        assert.equal(resolved?.kind, "oauth_access");
    });

    it("rejects redirect/client mismatch and expired access tokens", async () => {
        const { db, tables, client, code } = await setup();
        assert.equal(await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri: "https://evil.example/cb", codeVerifier: verifier }), null);
        const issued = await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri, codeVerifier: verifier });
        assert.ok(issued);
        for (const doc of tables.get("mcp_tokens")!.values()) {
            if (doc.kind === "oauth_access") doc.expiresAt = new Date(Date.now() - 1000).toISOString();
        }
        assert.equal(await resolveBearerToken(db, issued.accessToken), null);
    });

    it("rotates refresh tokens single-use per rotation", async () => {
        const { db, client, code } = await setup();
        const issued = await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri, codeVerifier: verifier });
        assert.ok(issued);
        const rotated = await rotateRefreshToken(db, issued.refreshToken, client.clientId);
        assert.ok(rotated);
        assert.notEqual(rotated.refreshToken, issued.refreshToken);
        assert.equal(await rotateRefreshToken(db, issued.refreshToken, client.clientId), null);
        assert.equal(await rotateRefreshToken(db, rotated.refreshToken, "other-client"), null);
    });
});

describe("redirect URIs and authorize params", () => {
    it("accepts https and loopback http, rejects fragments and public http", () => {
        assert.equal(isValidRedirectUri("https://claude.ai/api/mcp/auth_callback"), true);
        assert.equal(isValidRedirectUri("http://127.0.0.1:8765/callback"), true);
        assert.equal(isValidRedirectUri("http://evil.example/callback"), false);
        assert.equal(isValidRedirectUri("https://example.com/cb#frag"), false);
        assert.equal(isValidRedirectUri("not a url"), false);
    });

    it("requires an S256 challenge at authorize", () => {
        const bad = parseAuthorizeParams(new URLSearchParams({ client_id: "c1", redirect_uri: "https://example.com/cb" }));
        assert.equal(bad.ok, false);
        const good = parseAuthorizeParams(new URLSearchParams({
            client_id: "c1", redirect_uri: "https://example.com/cb",
            code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256",
        }));
        assert.equal(good.ok, true);
    });
});

describe("discovery documents", () => {
    it("point at this issuer's endpoints", () => {
        const meta = authorizationServerMetadata("https://rechly.de");
        assert.equal(meta.authorization_endpoint, "https://rechly.de/oauth/authorize");
        assert.equal(meta.token_endpoint, "https://rechly.de/api/oauth/token");
        assert.deepEqual(meta.code_challenge_methods_supported, ["S256"]);
        const resource = protectedResourceMetadata("https://rechly.de");
        assert.equal(resource.resource, "https://rechly.de/api/mcp");
    });
});

describe("cross-user isolation in MCP queries", () => {
    it("user A cannot see user B's invoices by list or by id", async () => {
        const { db } = fakeDb();
        const anyDb = db as unknown as {
            createDocument: (a: string, b: string, c: string, d: Record<string, unknown>) => Promise<unknown>;
        };
        await anyDb.createDocument("rechly-db", "clients", "client-b", { userId: "user-b", name: "B GmbH" });
        await anyDb.createDocument("rechly-db", "invoices", "inv-b", { userId: "user-b", clientId: "client-b", invoiceNumber: "B-1", status: "sent", totalGross: 500 });
        await anyDb.createDocument("rechly-db", "invoices", "inv-a", { userId: "user-a", clientId: "client-b", invoiceNumber: "A-1", status: "draft", totalGross: 10 });
        await anyDb.createDocument("rechly-db", "invoice_items", "item-a", { invoiceId: "inv-a", description: "Work", total: 10 });

        const list = await listInvoices(db, "user-a", {});
        assert.deepEqual(list.map((i) => i.id), ["inv-a"]);
        assert.equal(await getInvoice(db, "user-a", "inv-b"), null);
        const own = await getInvoice(db, "user-a", "inv-a");
        assert.equal(own?.invoice_number, "A-1");
        assert.equal(own?.items.length, 1);
    });
});

describe("polish regressions (external review)", () => {
    it("getStats rounds currency sums to cents (no 15.469999… float noise)", async () => {
        const { db } = fakeDb();
        const anyDb = db as unknown as {
            createDocument: (a: string, b: string, c: string, d: Record<string, unknown>) => Promise<unknown>;
        };
        await anyDb.createDocument("rechly-db", "invoices", "i1", { userId: "user-a", status: "draft", totalGross: 10.29 });
        await anyDb.createDocument("rechly-db", "invoices", "i2", { userId: "user-a", status: "draft", totalGross: 5.18 });
        await anyDb.createDocument("rechly-db", "invoices", "i3", { userId: "user-a", status: "paid", totalGross: 0.1 });
        await anyDb.createDocument("rechly-db", "invoices", "i4", { userId: "user-a", status: "paid", totalGross: 0.2 });
        const stats = await getStats(db, "user-a");
        assert.equal(stats.unpaid_amount, 15.47);
        assert.equal(stats.paid_amount, 0.3);
    });

    it("only the read scope is advertised and granted while no write tools exist", async () => {
        const meta = authorizationServerMetadata("https://rechly.de");
        assert.deepEqual(meta.scopes_supported, ["read"]);
        const { db } = fakeDb();
        const client = await registerClient(db, "Claude", ["https://example.com/cb"]);
        const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        const challenge = createHash("sha256").update(verifier).digest("base64url");
        const { parseScopes } = await import("../src/lib/mcp/store");
        assert.deepEqual(parseScopes("read write"), ["read"]);
        const code = await createAuthCode(db, {
            userId: "user-a", clientId: client.clientId, redirectUri: "https://example.com/cb",
            codeChallenge: challenge, scopes: parseScopes("read write"),
        });
        const issued = await consumeAuthCode(db, code, { clientId: client.clientId, redirectUri: "https://example.com/cb", codeVerifier: verifier });
        assert.deepEqual(issued?.scopes, ["read"]);
    });
});

describe("schema collateral", () => {
    it("config declares both MCP collections server-only", () => {
        const config = JSON.parse(readFileSync("appwrite.config.json", "utf8")) as {
            tables: Array<{ $id: string; $permissions?: string[]; rowSecurity?: boolean }>;
        };
        for (const id of ["mcp_tokens", "mcp_oauth_clients"]) {
            const table = config.tables.find((t) => t.$id === id);
            assert.ok(table, `${id} in appwrite.config.json`);
            assert.deepEqual(table.$permissions ?? [], []);
            assert.equal(table.rowSecurity, true);
        }
        assert.match(readFileSync("scripts/migrate-mcp.mjs", "utf8"), /\$permissions\.length/);
    });
});
