// Operator-only, additive setup for the MCP connector (ChatGPT/Claude/Grok).
// Creates the server-only credential collections; never touches business data.
//   node --env-file=.env.local scripts/migrate-mcp.mjs
// Requires a key with databases/collections/attributes/indexes write scopes.
// Both collections get NO collection-level permissions with document security
// on: only the server admin key can reach them (credential store).
import { Client, Databases } from "node-appwrite";

const endpoint = process.env.APPWRITE_API_ENDPOINT || process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT;
const project = process.env.APPWRITE_PROJECT_ID || process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID;
const key = process.env.APPWRITE_API_KEY;
if (!endpoint || !project || !key) throw new Error("Configure Appwrite endpoint, project and a scoped schema API key.");

const db = new Databases(new Client().setEndpoint(endpoint).setProject(project).setKey(key));
const database = "rechly-db";

async function ensureCollection(id, name) {
    try {
        await db.createCollection(database, id, name, [], true);
        console.log("created collection", id);
    } catch (error) {
        if (error.code !== 409) throw error;
    }
    const existing = await db.getCollection(database, id);
    if (!existing.documentSecurity || existing.$permissions.length) {
        throw new Error(`${id} must use document security with no collection-level permissions.`);
    }
}

async function ensureString(collection, name, size, required) {
    try {
        await db.createStringAttribute(database, collection, name, size, required);
    } catch (error) { if (error.code !== 409) throw error; }
    await awaitAttribute(collection, name, "string");
}

async function ensureBoolean(collection, name, required) {
    try {
        await db.createBooleanAttribute(database, collection, name, required, undefined);
    } catch (error) { if (error.code !== 409) throw error; }
    await awaitAttribute(collection, name, "boolean");
}

async function awaitAttribute(collection, name, type) {
    for (let attempt = 0; attempt < 60; attempt++) {
        const attr = await db.getAttribute(database, collection, name);
        if (attr.type !== type) throw new Error(`Incompatible attribute ${collection}.${name}: ${attr.type}`);
        if (attr.status === "available") return;
        if (["failed", "stuck"].includes(attr.status)) throw new Error(`Attribute failed: ${collection}.${name}`);
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(`Attribute still pending: ${collection}.${name}; rerun later.`);
}

async function ensureIndex(collection, name, attributes) {
    try {
        await db.createIndex(database, collection, name, "key", attributes);
        console.log("created index", collection, name);
    } catch (error) { if (error.code !== 409) throw error; }
}

// mcp_tokens: personal tokens, OAuth codes, OAuth access/refresh tokens.
await ensureCollection("mcp_tokens", "MCP Tokens");
await ensureString("mcp_tokens", "userId", 36, true);
await ensureString("mcp_tokens", "tokenHash", 64, true);
await ensureString("mcp_tokens", "kind", 20, true);
await ensureString("mcp_tokens", "clientId", 512, false);
await ensureString("mcp_tokens", "label", 100, false);
await ensureString("mcp_tokens", "scopes", 50, true);
await ensureString("mcp_tokens", "expiresAt", 40, false);
await ensureBoolean("mcp_tokens", "revoked", false);
await ensureString("mcp_tokens", "redirectUri", 2048, false);
await ensureString("mcp_tokens", "codeChallenge", 128, false);
await ensureIndex("mcp_tokens", "mcp_token_hash", ["tokenHash"]);
await ensureIndex("mcp_tokens", "mcp_token_owner", ["userId"]);

// mcp_oauth_clients: dynamically registered OAuth clients.
await ensureCollection("mcp_oauth_clients", "MCP OAuth Clients");
await ensureString("mcp_oauth_clients", "clientName", 200, true);
await ensureString("mcp_oauth_clients", "redirectUris", 4096, true);


// mcp_audit: write-action audit trail (who/what/when, best-effort writes).
await ensureCollection("mcp_audit", "MCP Audit Log");
await ensureString("mcp_audit", "userId", 36, true);
await ensureString("mcp_audit", "tool", 50, true);
await ensureString("mcp_audit", "tokenKind", 20, false);
await ensureString("mcp_audit", "clientId", 512, false);
await ensureBoolean("mcp_audit", "success", true);
await ensureString("mcp_audit", "targetId", 64, false);
await ensureIndex("mcp_audit", "mcp_audit_owner", ["userId"]);

console.log("MCP ready. Set NEXT_PUBLIC_RECHLY_MCP_ENABLED=1 and NEXT_PUBLIC_APP_URL to this instance's public origin, then rebuild/redeploy to enable it.");
