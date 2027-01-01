import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Databases } from "node-appwrite";
import { findAutoMatchInvoice } from "../src/lib/bank/autoMatch";
import { invoiceSkonto } from "../src/lib/skonto";
import { addIsoDays, berlinIsoDate } from "../src/lib/localDate";

// invoiceCorrection loads the Appwrite server config, which validates these on load.
process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ??= "http://localhost/v1";
process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ??= "test";


type Row = { $id: string; [key: string]: unknown };

function backend(seed: Record<string, Row[]> = {}) {
    const records: Record<string, Row[]> = {
        invoices: [],
        invoice_items: [],
        user_company: [],
        ...seed,
    };
    const db = {
        async getDocument(_db: string, collection: string, id: string) {
            const row = (records[collection] ?? []).find((r) => r.$id === id);
            if (!row) throw Object.assign(new Error("Document not found"), { code: 404 });
            return row;
        },
        async listDocuments(_db: string, collection: string, queries: string[]) {
            let rows = [...(records[collection] ?? [])].sort((a, b) => a.$id.localeCompare(b.$id));
            for (const query of queries.map((q) => JSON.parse(q) as { method: string; attribute?: string; values?: unknown[] })) {
                if (query.method === "equal" && query.attribute) {
                    rows = rows.filter((row) => query.values?.includes(row[query.attribute!]));
                }
                if (query.method === "startsWith" && query.attribute) {
                    const prefix = String(query.values?.[0] ?? "");
                    rows = rows.filter((row) => String(row[query.attribute!] ?? "").startsWith(prefix));
                }
                if (query.method === "cursorAfter") {
                    rows = rows.filter((row) => row.$id.localeCompare(String(query.values?.[0] ?? "")) > 0);
                }
                if (query.method === "limit") {
                    rows = rows.slice(0, Number(query.values?.[0] ?? rows.length));
                }
            }
            return { documents: rows, total: rows.length };
        },
        async createDocument(_db: string, collection: string, id: string, fields: Record<string, unknown>) {
            records[collection] ??= [];
            records[collection].push({ $id: id, ...fields });
        },
        async updateDocument() {
            return {};
        },
        async deleteDocument() {
            return {};
        },
    } as unknown as Databases;
    return { db, records };
}

describe("Skonto date checks", () => {
    it("a correction does not grant Skonto past its due date", async () => {
        const { createCorrectionRecord } = await import("../src/lib/server/invoiceCorrection");
        const today = berlinIsoDate();
        const { db, records } = backend({
            invoices: [{
                $id: "inv-original",
                userId: "user-muster",
                clientId: "cli-muster",
                invoiceNumber: "RE-2026-0007",
                issueDate: "2026-12-01",
                dueDate: "2026-12-20",
                subtotal: 1000,
                totalVat: 190,
                totalGross: 1190,
                status: "sent",
                skontoPercent: 2,
                skontoDays: 14,
            }],
            invoice_items: [{
                $id: "line-1",
                invoiceId: "inv-original",
                description: "Beratung",
                quantity: 1,
                price: 1000,
                taxRatePercent: 19,
                discountPercent: 0,
                subtotal: 1000,
                taxAmount: 190,
                total: 1190,
            }],
        });

        const created = await createCorrectionRecord(db, "user-muster", "inv-original", "correction");
        const correction = records.invoices.find((row) => row.$id === created.invoiceId);
        assert.ok(correction, "correction stored");
        assert.equal(correction.issueDate, today);

        const granted = invoiceSkonto({
            issue_date: String(correction.issueDate),
            total_gross: Number(correction.totalGross),
            skonto_percent: correction.skontoPercent as number | undefined,
            skonto_days: correction.skontoDays as number | undefined,
            correction_type: "correction",
        });
        if (granted) {
            const due = String(correction.dueDate ?? "").slice(0, 10);
            assert.ok(due, "a correction with Skonto needs a due date");
            assert.ok(
                granted.until <= due,
                `Skonto until ${granted.until} is after the due date ${due}`,
            );
            assert.equal(granted.until, addIsoDays(today, Number(correction.skontoDays)));
        }
    });

    it("a correction keeps the Skonto while it still ends by the due date", async () => {
        const { createCorrectionRecord } = await import("../src/lib/server/invoiceCorrection");
        const { db, records } = backend({
            invoices: [{
                $id: "inv-future", userId: "user-muster", clientId: "cli-muster", invoiceNumber: "RE-2099-0001",
                issueDate: "2099-01-01", dueDate: "2099-12-31", subtotal: 1000, totalVat: 190, totalGross: 1190,
                status: "sent", skontoPercent: 2, skontoDays: 14,
            }],
            invoice_items: [{
                $id: "line-f", invoiceId: "inv-future", description: "Beratung", quantity: 1, price: 1000,
                taxRatePercent: 19, discountPercent: 0, subtotal: 1000, taxAmount: 190, total: 1190,
            }],
        });
        const created = await createCorrectionRecord(db, "user-muster", "inv-future", "correction");
        const correction = records.invoices.find((row) => row.$id === created.invoiceId);
        assert.equal(correction?.skontoPercent, 2);
        assert.equal(correction?.skontoDays, 14);
    });
    it("a reduced payment after the last Skonto day is not a Skonto payment", () => {
        const invoice = {
            id: "inv-original",
            status: "sent",
            total_gross: 1190,
            invoice_number: "RE-2026-0007",
            issue_date: "2026-12-22",
            skonto_percent: 2,
            skonto_days: 10,
        };
        const late = {
            amount: 1166.2,
            currency: "EUR",
            description: "RE-2026-0007 Musterfirma GmbH",
            bookingDate: "2027-01-15",
        };
        assert.equal(findAutoMatchInvoice(late, [invoice]), undefined);
    });
});
