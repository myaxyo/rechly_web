import { describe, it } from "node:test";
import assert from "node:assert/strict";

// Transitive imports (server.ts → invoicePdf → appwrite-server) validate
// these on load; same pattern as mcp.test.ts. Must be set before import().
process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ??= "http://localhost/v1";
process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ??= "test";
process.env.MCP_FILE_SIGNING_SECRET ??= "test-signing-secret";

/** Minimal in-memory Databases fake (equal/limit/order), mirroring mcp.test.ts. */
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
                if (q.method === "equal") docs = docs.filter((d) => (q.values ?? []).includes(d[q.attribute!]));
                else if (q.method === "limit") docs = docs.slice(0, Number(q.values?.[0] ?? 25));
                else if (q.method === "orderDesc") docs.sort((a, b) => String(b[q.attribute!]).localeCompare(String(a[q.attribute!])));
                else if (q.method === "orderAsc") docs.sort((a, b) => String(a[q.attribute!]).localeCompare(String(b[q.attribute!])));
            }
            return { total: docs.length, documents: docs };
        },
    };
    return db;
}

const USER = "user-a";
async function seed(db: ReturnType<typeof fakeDb>, opts: { clientEmail?: string | null; clientCity?: string | null; company?: boolean } = {}) {
    if (opts.company !== false) {
        await db.createDocument("rechly-db", "user_company", "company-1", {
            userId: USER, name: "Rechly Test GmbH", addressLine1: "Teststraße 1", postalCode: "10115",
            city: "Berlin", country: "DE", email: "seller@example.invalid", phone: "+49 30 1234567",
            vatId: "DE123456789", bankIban: "DE89370400440532013000",
        });
    }
    await db.createDocument("rechly-db", "clients", "client-1", {
        userId: USER, name: "Buyer & Co", addressLine1: "Testweg 2", postalCode: "20095",
        city: opts.clientCity === undefined ? "Hamburg" : opts.clientCity,
        country: "DE", email: opts.clientEmail === undefined ? "buyer@example.invalid" : opts.clientEmail,
    });
    await db.createDocument("rechly-db", "invoices", "inv-1", {
        userId: USER, clientId: "client-1", invoiceNumber: "RE-2026-0001", issueDate: "2026-10-27",
        dueDate: "2026-11-10", subtotal: 100, totalVat: 19, totalGross: 119, status: "draft",
    });
    await db.createDocument("rechly-db", "invoice_items", "item-1", {
        invoiceId: "inv-1", description: "Consulting", quantity: 1, price: 100, taxRatePercent: 19,
        discountPercent: 0, unitOfMeasure: "Stunde", subtotal: 100, taxAmount: 19, total: 119,
    });
}

async function callPdfTool(db: ReturnType<typeof fakeDb>, invoiceId = "inv-1") {
    const { createMcpServer } = await import("../src/lib/mcp/server");
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
    const server = createMcpServer(db as never, { issuer: "https://rechly.test" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const authInfo = {
        token: "test", clientId: "test-client", scopes: ["read", "write"],
        extra: { userId: USER, email: "a@example.invalid", name: "A", tokenKind: "oauth_access", clientId: "test-client" },
    };
    const originalSend = clientTransport.send.bind(clientTransport);
    clientTransport.send = (message, options) => originalSend(message, { ...options, authInfo } as never);
    const client = new Client({ name: "test", version: "0.0.0" });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
        return await client.callTool({ name: "get_invoice_pdf", arguments: { invoice_id: invoiceId } });
    } finally {
        await client.close();
        await server.close();
    }
}

type Content = { type: string; text?: string; uri?: string; mimeType?: string; resource?: { uri: string; mimeType?: string; blob?: string } };

describe("get_invoice_pdf (MCP / ChatGPT plugin)", () => {
    it("returns download link, resource_link, and PDF bytes for a valid invoice", async () => {
        const db = fakeDb();
        await seed(db);
        const result = await callPdfTool(db) as { isError?: boolean; content: Content[] };
        assert.equal(result.isError ?? false, false, JSON.stringify(result.content));
        const text = result.content.find((c) => c.type === "text")!;
        const payload = JSON.parse(text.text!) as { invoice_number: string; download_url?: string };
        assert.equal(payload.invoice_number, "RE-2026-0001");
        assert.ok(payload.download_url?.startsWith("https://rechly.test/api/mcp/files/"), payload.download_url);
        const link = result.content.find((c) => c.type === "resource_link");
        assert.ok(link, "chat clients need a resource_link to offer the file for download");
        assert.equal(link.uri, payload.download_url);
        assert.equal(link.mimeType, "application/pdf");
        const blob = result.content.find((c) => c.type === "resource");
        assert.ok(blob?.resource?.blob, "embedded PDF bytes expected");
        assert.equal(Buffer.from(blob.resource.blob, "base64").subarray(0, 4).toString(), "%PDF");
    });

    it("generates the PDF for a client without email (EN 16931: BT-49 optional)", async () => {
        const db = fakeDb();
        await seed(db, { clientEmail: null });
        const result = await callPdfTool(db) as { isError?: boolean; content: Content[] };
        assert.equal(result.isError ?? false, false, JSON.stringify(result.content));
        const blob = result.content.find((c) => c.type === "resource");
        assert.equal(Buffer.from(blob!.resource!.blob!, "base64").subarray(0, 4).toString(), "%PDF");
    });

    it("names the missing data when ZUGFeRD validation fails (client without city)", async () => {
        const db = fakeDb();
        await seed(db, { clientCity: null });
        const result = await callPdfTool(db) as { isError?: boolean; content: Content[] };
        assert.equal(result.isError, true);
        const text = result.content.map((c) => c.text ?? "").join("\n");
        assert.match(text, /Stadt des Kunden fehlt/);
    });

    it("reports missing company info instead of a generic failure", async () => {
        const db = fakeDb();
        await seed(db, { company: false });
        const result = await callPdfTool(db) as { isError?: boolean; content: Content[] };
        assert.equal(result.isError, true);
        const text = result.content.map((c) => c.text ?? "").join("\n");
        assert.match(text, /[Cc]ompany info/);
    });

    it("renders drafts and finalized invoices alike (B2)", async () => {
        for (const status of ["draft", "sent", "paid"]) {
            const db = fakeDb();
            await seed(db);
            await db.updateDocument("rechly-db", "invoices", "inv-1", { status });
            const result = await callPdfTool(db) as { isError?: boolean; content: Content[] };
            assert.equal(result.isError ?? false, false, `${status}: ${JSON.stringify(result.content)}`);
            const blob = result.content.find((c) => c.type === "resource");
            assert.equal(Buffer.from(blob!.resource!.blob!, "base64").subarray(0, 4).toString(), "%PDF", status);
        }
    });

    it("accepts the invoice number the user mentioned instead of the internal id (B2)", async () => {
        const db = fakeDb();
        await seed(db);
        const result = await callPdfTool(db, "RE-2026-0001") as { isError?: boolean; content: Content[] };
        assert.equal(result.isError ?? false, false, JSON.stringify(result.content));
        const payload = JSON.parse(result.content.find((c) => c.type === "text")!.text!) as { download_url: string };
        // The signed link refers to the internal id, not the number.
        const token = payload.download_url.split("/").pop()!;
        assert.equal(JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).i, "inv-1");
    });

    it("says clearly when the invoice does not exist or belongs to someone else (B2)", async () => {
        const db = fakeDb();
        await seed(db);
        await db.createDocument("rechly-db", "invoices", "inv-other", {
            userId: "user-b", clientId: "client-1", invoiceNumber: "RE-2026-0099", issueDate: "2026-10-27", status: "draft",
        });
        for (const ref of ["does-not-exist", "inv-other", "RE-2026-0099"]) {
            const result = await callPdfTool(db, ref) as { isError?: boolean; content: Content[] };
            assert.equal(result.isError, true, ref);
            assert.match(result.content[0].text!, /Rechnung nicht gefunden/, ref);
        }
    });
});
