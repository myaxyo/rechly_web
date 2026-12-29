import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Databases } from "node-appwrite";
import { computeAnalytics, type InvoiceDoc } from "../src/lib/analytics/insights";

process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ??= "http://127.0.0.1/desktop";
process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ??= "desktop-local";
process.env.RECHLY_DATA_DIR = mkdtempSync(join(tmpdir(), "rechly-skonto-"));

const DB = "rechly-db";

describe("Skonto in analytics and taking back a bank assignment", () => {
    it("unmatch leaves an invoice paid when it was paid before the bank line was matched", async () => {
        const { getDesktopClients } = await import("../src/lib/desktop/appwrite-compat");
        const { markPaidByBankLine } = await import("../src/lib/server/bankMatchPaid");
        const { unmatchTransaction } = await import("../src/lib/server/bankUnmatch");
        const db = getDesktopClients().databases as unknown as Databases;
        const userId = "owner-muster";
        const invoiceId = "inv-paid";
        const txId = "tx-later";

        await db.createDocument(DB, "user_company", `${userId}-company`, {
            userId, name: "Musterfirma GmbH", addressLine1: "Musterstraße 1", postalCode: "12345", city: "Musterstadt",
            country: "DE", email: "info@example.invalid",
        });
        await db.createDocument(DB, "clients", `${userId}-client`, {
            userId, name: "Musterfirma GmbH", addressLine1: "Musterstraße 1", postalCode: "12345", city: "Musterstadt", country: "DE",
        });
        await db.createDocument(DB, "invoices", invoiceId, {
            userId, clientId: `${userId}-client`, invoiceNumber: "RE-2026-0007", status: "paid",
            paidAt: "2026-12-01", issueDate: "2026-11-20", totalGross: 119,
        });
        await db.createDocument(DB, "bank_transactions", txId, {
            userId, bookingDate: "2026-12-17", amount: 119, currency: "EUR", status: "matched", matchedInvoiceId: invoiceId,
        });

        const invoice = await db.getDocument(DB, "invoices", invoiceId);
        // The step the match route performs, here for an invoice that is already paid.
        await markPaidByBankLine(db, invoice as never, "2026-12-17", undefined);
        assert.equal(await unmatchTransaction(db, userId, txId), "done");

        const after = await db.getDocument(DB, "invoices", invoiceId);
        assert.equal(after.status, "paid");
        assert.equal(after.paidAt, "2026-12-01");
    });

    it("analytics forecast uses the money received after Skonto", () => {
        const clients = [{ $id: "c1", name: "Musterfirma GmbH" }];
        const paid = (over: Partial<InvoiceDoc> & { skontoTaken?: number }): InvoiceDoc => ({
            $id: Math.random().toString(36).slice(2),
            clientId: "c1",
            invoiceNumber: "RE-1",
            issueDate: "2026-12-01",
            dueDate: "2026-12-15",
            totalGross: 1190,
            status: "paid",
            paidAt: "2026-12-20",
            $createdAt: "2026-12-01T08:00:00.000Z",
            $updatedAt: "2026-12-20T08:00:00.000Z",
            ...over,
        });
        const full = computeAnalytics([1, 2, 3, 4, 5].map((n) => paid({ $id: `full-${n}` })), clients);
        const reduced = computeAnalytics(
            [1, 2, 3, 4, 5].map((n) => paid({ $id: `sko-${n}`, skontoTaken: 23.8 })),
            clients,
        );
        assert.ok(full.forecast.next30Days > 0, "forecast needs paid history");
        assert.ok(
            reduced.forecast.next30Days < full.forecast.next30Days,
            `forecast after Skonto ${reduced.forecast.next30Days} should be below ${full.forecast.next30Days}`,
        );
    });
});
