import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import {
    aiVatRate,
    formatVatRateLabel,
    isListedVatRate,
    isValidVatRate,
    KNOWN_VAT_RATES,
    parseCustomVatRate,
    VAT_RATE_OPTIONS,
} from "../src/lib/vatDefaults";
import { computeUstva } from "../src/lib/taxReports";

// The product route runs against the local desktop database (no cookies needed).
process.env.RECHLY_DESKTOP = "1";
process.env.RECHLY_DATA_DIR = mkdtempSync(join(tmpdir(), "rechly-vat-"));
process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ??= "http://127.0.0.1/desktop";
process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ??= "desktop-local";

describe("custom VAT rate helpers (B4)", () => {
    it("parses rates from 0 to 100 with up to two decimals", () => {
        for (const [input, expected] of [
            ["20", 20], ["20,5", 20.5], ["16.25", 16.25], ["0", 0], ["100", 100], [" 21 % ", 21], [17, 17],
        ] as const) {
            assert.equal(parseCustomVatRate(input), expected, String(input));
        }
        for (const bad of ["", "abc", "-1", "100,01", "101", "20.123", "1e1", "20%%", "0x14"]) {
            assert.equal(parseCustomVatRate(bad), null, bad);
        }
    });

    it("validates stored rates and keeps the listed ones", () => {
        for (const rate of [19, 7, 7.8, 5.5, 0, 20, 20.5, 100]) assert.equal(isValidVatRate(rate), true, String(rate));
        for (const bad of [-1, 100.5, 20.123, Number.NaN, "20", null, undefined]) assert.equal(isValidVatRate(bad), false, String(bad));
        assert.deepEqual(KNOWN_VAT_RATES, VAT_RATE_OPTIONS.map((o) => o.value));
        assert.equal(isListedVatRate(7.8), true);
        assert.equal(isListedVatRate(20), false);
    });

    it("formats labels German style", () => {
        assert.equal(formatVatRateLabel(20), "20%");
        assert.equal(formatVatRateLabel(20.5), "20,5%");
        assert.equal(formatVatRateLabel(16.25), "16,25%");
    });

    it("keeps an AI rate outside the list only when the user wrote it", () => {
        assert.equal(aiVatRate(20, "Webdesign 1.000 € zzgl. 20 % USt (Österreich)", 19), 20);
        assert.equal(aiVatRate(20.5, "Leistung mit 20,5% Steuer", 19), 20.5);
        assert.equal(aiVatRate(21, "21 Prozent MwSt", 19), 21);
        assert.equal(aiVatRate(20, "Webdesign 1.000 €", 19), 19);
        assert.equal(aiVatRate(2, "20 % USt", 19), 19);
        assert.equal(aiVatRate(7, "", 19), 7);
        assert.equal(aiVatRate(120, "120 %", 19), 19);
        assert.equal(aiVatRate("abc", "abc %", 19), 19);
    });
});

describe("UStVA with other rates (B4)", () => {
    it("lists foreign VAT separately: not tax-free and not in the Zahllast", () => {
        const period = { from: "2026-12-01", to: "2026-12-31" };
        const report = computeUstva(
            [
                { issue_date: "2026-12-05", status: "sent", tax_rate_percent: 19, net: 100, tax: 19 },
                { issue_date: "2026-12-06", status: "paid", tax_rate_percent: 20, net: 200, tax: 40 },
                { issue_date: "2026-12-07", status: "sent", tax_rate_percent: 0, net: 50, tax: 0 },
            ] as never,
            [],
            period,
        );
        assert.equal(report.kz81Net, 100);
        assert.equal(report.otherRateNet, 200);
        assert.equal(report.otherRateTax, 40);
        assert.equal(report.taxFreeNet, 50);
        assert.equal(report.kz83Zahllast, 19);
    });
});

describe("products save a custom rate (B4)", () => {
    const post = async (body: Record<string, unknown>) => {
        const { POST } = await import("../src/app/api/products/route");
        return POST(new NextRequest("http://localhost/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        }));
    };

    it("stores 20 % and reads it back", async () => {
        const res = await post({ name: "Webdesign AT", price: 100, tax_rate_percent: 20, unit_of_measure: "Stück" });
        assert.ok(res.status < 300, String(res.status));
        const created = await res.json();
        assert.equal(created.tax_rate_percent, 20);

        const { GET } = await import("../src/app/api/products/route");
        const list = await (await GET()).json();
        const products = Array.isArray(list) ? list : list.products ?? list.documents;
        assert.equal(products.find((p: { id: string }) => p.id === created.id)?.tax_rate_percent, 20);
    });

    it("updates a product to 20,5 %", async () => {
        const created = await (await post({ name: "Beratung", price: 80, tax_rate_percent: 19 })).json();
        const { PUT } = await import("../src/app/api/products/[id]/route");
        const res = await PUT(
            new NextRequest(`http://localhost/api/products/${created.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: "Beratung", price: 80, tax_rate_percent: 20.5 }),
            }),
            { params: Promise.resolve({ id: created.id }) },
        );
        assert.ok(res.status < 300, String(res.status));
        assert.equal((await res.json()).tax_rate_percent, 20.5);
    });

    it("rejects invalid rates", async () => {
        for (const tax_rate_percent of [120, -5, 20.123, "20"]) {
            const res = await post({ name: "X", price: 1, tax_rate_percent });
            assert.equal(res.status, 400, String(tax_rate_percent));
            assert.match((await res.json()).error, /Ungültiger Steuersatz/);
        }
    });
});

describe("invoices accept a custom rate (B4)", () => {
    it("saves a 20 % line next to a 19 % line and rejects 20.123 %", async () => {
        const { getDesktopClients } = await import("../src/lib/desktop/appwrite-compat");
        const { createInvoiceRecord, InvoiceWriteError } = await import("../src/lib/server/invoiceWrite");
        const db = getDesktopClients().databases as never as import("node-appwrite").Databases;
        const user = await getDesktopClients().account.get();
        await db.createDocument("rechly-db", "clients", "vat-client", {
            userId: user.$id, name: "Kunde AT", addressLine1: "Ring 1", postalCode: "1010", city: "Wien", country: "AT",
        });
        const created = await createInvoiceRecord(db, user.$id, {
            client_id: "vat-client",
            items: [
                { description: "Leistung DE", quantity: 1, price: 100, tax_rate_percent: 19 },
                { description: "Leistung AT", quantity: 1, price: 100, tax_rate_percent: 20 },
            ],
        });
        const invoice = await db.getDocument("rechly-db", "invoices", created.id);
        assert.equal(invoice.totalVat, 39);
        assert.equal(invoice.totalGross, 239);

        await assert.rejects(
            createInvoiceRecord(db, user.$id, {
                client_id: "vat-client",
                items: [{ description: "X", quantity: 1, price: 1, tax_rate_percent: 20.123 }],
            }),
            (error: unknown) => error instanceof InvoiceWriteError && /Ungültiger Steuersatz/.test(error.message),
        );
    });
});
