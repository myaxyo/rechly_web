import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    buildVatSummaryRows,
    buildVectorQrRects,
    computeTotalsLayout,
    resolveZugferdGirocodePayload,
} from "../src/lib/eRechnung/zugferdLayout";
import { generateZUGFeRDPDF } from "../src/lib/eRechnung/zugferd";
import { generateXRechnungXML } from "../src/lib/eRechnung/xrechnung";
import { extractXmlFromPdf } from "../src/lib/eInvoiceParser";
import { complianceCases } from "./fixtures/compliance-cases";
import { invoice as baseInvoice, company as baseCompany } from "./fixtures/identifier-invoice";

const fixedMeasurer = (
    label: string,
    value: string,
    _font: "regular" | "bold",
    fontSize: number,
) => {
    const lines = Math.max(
        Math.ceil(label.length / 24),
        Math.ceil(value.length / 18),
        1,
    );
    return lines * (fontSize * 1.25);
};

function assertNoOverlap(layout: ReturnType<typeof computeTotalsLayout>) {
    assert.ok(layout.rows.length >= 2, "must have subtotal + at least one VAT row");
    for (let i = 0; i < layout.rows.length - 1; i++) {
        const cur = layout.rows[i];
        const next = layout.rows[i + 1];
        assert.ok(
            next.y >= cur.y + cur.height,
            `Row ${i + 1} (${next.label}) overlaps row ${i} (${cur.label})`,
        );
    }
    const lastRow = layout.rows[layout.rows.length - 1];
    assert.ok(
        layout.dividerY >= lastRow.y + lastRow.height + 4,
        `Divider at y=${layout.dividerY} overlaps last VAT row bottom=${lastRow.y + lastRow.height}`,
    );
    assert.ok(
        layout.grandTotal.y >= layout.dividerY + layout.dividerHeight + 4,
        `Grand total at y=${layout.grandTotal.y} overlaps divider bottom=${layout.dividerY + layout.dividerHeight}`,
    );
    assert.ok(
        layout.endY >= layout.grandTotal.y + layout.grandTotal.height,
        "endY must be below grandTotal",
    );
}

test("computeTotalsLayout: zero overlap across 1-rate, 2-rate, 3-rate, small-business, and § 24 flat-rate", () => {
    const scenarios = [
        {
            name: "1-rate (19%)",
            subtotal: 100,
            totalVat: 19,
            totalGross: 119,
            items: [{ quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 19 }],
            isSmallBusiness: false,
            expectedVatRows: 1,
        },
        {
            name: "2-rate (19% + 7%)",
            subtotal: 200,
            totalVat: 26,
            totalGross: 226,
            items: [
                { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 19 },
                { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 7 },
            ],
            isSmallBusiness: false,
            expectedVatRows: 2,
        },
        {
            name: "3-rate (19% + 7% + 0%)",
            subtotal: 300,
            totalVat: 26,
            totalGross: 326,
            items: [
                { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 19 },
                { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 7 },
                { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 0 },
            ],
            isSmallBusiness: false,
            expectedVatRows: 3,
        },
        {
            name: "small-business (§ 19 UStG)",
            subtotal: 100,
            totalVat: 0,
            totalGross: 100,
            items: [{ quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 0 }],
            isSmallBusiness: true,
            expectedVatRows: 1,
        },
        {
            name: "flat-rate farming (§ 24 UStG 7,8%)",
            subtotal: 1000,
            totalVat: 78,
            totalGross: 1078,
            items: [{ quantity: 10, price: 100, discount_percent: 0, tax_rate_percent: 7.8 }],
            isSmallBusiness: false,
            expectedVatRows: 1,
        },
    ];

    for (const s of scenarios) {
        const layout = computeTotalsLayout({
            startY: 360,
            pageBottomY: 738,
            newPageStartY: 53,
            subtotal: s.subtotal,
            totalVat: s.totalVat,
            totalGross: s.totalGross,
            items: s.items,
            isSmallBusiness: s.isSmallBusiness,
            measureRowHeight: fixedMeasurer,
        });
        assert.equal(layout.pageBreakBefore, false, s.name);
        assert.equal(
            layout.rows.filter((r) => r.kind === "vat").length,
            s.expectedVatRows,
            s.name,
        );
        assertNoOverlap(layout);
    }
});

test("computeTotalsLayout: breaks cleanly to next page when startY is near pageBottomY", () => {
    const layout = computeTotalsLayout({
        startY: 705,
        pageBottomY: 738,
        newPageStartY: 53,
        subtotal: 200,
        totalVat: 26,
        totalGross: 226,
        items: [
            { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 19 },
            { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 7 },
        ],
        measureRowHeight: fixedMeasurer,
    });
    assert.equal(layout.pageBreakBefore, true);
    assert.equal(layout.rows[0].y, 53);
    assertNoOverlap(layout);
});

test("buildVatSummaryRows sorts distinct rates descending and formats German decimals", () => {
    const rows = buildVatSummaryRows(
        [
            { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 7 },
            { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 19 },
            { quantity: 1, price: 100, discount_percent: 0, tax_rate_percent: 7.8 },
        ],
        33.8,
        false,
    );
    assert.deepEqual(
        rows.map((r) => r.label),
        ["MwSt. (19 %):", "MwSt. (7,8 %):", "MwSt. (7 %):"],
    );
});

test("resolveZugferdGirocodePayload includes unpaid valid-IBAN invoice and omits paid/credit/invalid", () => {
    const unpaid = resolveZugferdGirocodePayload(baseInvoice, baseCompany);
    assert.ok(unpaid && unpaid.startsWith("BCD\n002\n1\nSCT\n"));
    assert.match(unpaid, /DE89370400440532013000/);
    assert.match(unpaid, /EUR119\.00/);

    assert.equal(
        resolveZugferdGirocodePayload({ ...baseInvoice, status: "paid" }, baseCompany),
        null,
    );
    assert.equal(
        resolveZugferdGirocodePayload({ ...baseInvoice, status: "cancelled" }, baseCompany),
        null,
    );
    assert.equal(
        resolveZugferdGirocodePayload(
            { ...baseInvoice, correction_type: "credit_note" },
            baseCompany,
        ),
        null,
    );
    assert.equal(
        resolveZugferdGirocodePayload(baseInvoice, { ...baseCompany, bank_iban: "" }),
        null,
    );
    assert.equal(
        resolveZugferdGirocodePayload({ ...baseInvoice, total_gross: 0 }, baseCompany),
        null,
    );

    const qr = buildVectorQrRects(unpaid, 50, 500, 68, 2);
    assert.ok(qr.moduleCount >= 21);
    assert.ok(qr.rects.length > 50);
});

test("generateZUGFeRDPDF preserves PDF/A-3b, renders GiroCode on unpaid invoice, omits on paid, and keeps XML byte-identical", async () => {
    const unpaidInv = {
        ...structuredClone(baseInvoice),
        status: "sent" as const,
        purchase_order_ref: "PO-2026-8842",
        notes: "Vielen Dank für Ihren Auftrag.",
    };
    const paidInv = { ...structuredClone(unpaidInv), status: "paid" as const };

    const [unpaidPdf, paidPdf] = await Promise.all([
        generateZUGFeRDPDF(unpaidInv, baseCompany),
        generateZUGFeRDPDF(paidInv, baseCompany),
    ]);

    for (const [label, buf, inv] of [
        ["unpaid", unpaidPdf, unpaidInv],
        ["paid", paidPdf, paidInv],
    ] as const) {
        assert.equal(buf.subarray(0, 8).toString("ascii"), "%PDF-1.7", label);
        const raw = buf.toString("latin1");
        assert.match(raw, /<pdfaid:part>3<\/pdfaid:part>/, `${label}: PDF/A part 3`);
        assert.match(raw, /<pdfaid:conformance>B<\/pdfaid:conformance>/, `${label}: PDF/A-3b`);
        assert.match(raw, /<fx:DocumentFileName>factur-x\.xml<\/fx:DocumentFileName>/, label);
        assert.match(raw, /LiberationSans/, `${label}: embedded Liberation Sans`);
        assert.match(raw, /\/OutputIntents/, `${label}: ICC output intent`);
        assert.match(raw, /\/ID\s*\[/, `${label}: trailer ID`);
        assert.doesNotMatch(raw, /\/SMask/, `${label}: no alpha SMask`);

        const expectedXml = generateXRechnungXML(inv, baseCompany, "en16931").trim();
        assert.equal(extractXmlFromPdf(buf), expectedXml, `${label}: embedded XML matches`);
    }

    // Check extracted PDF text via pdftotext if installed
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "zugferd-test-"));
    try {
        const unpaidPath = path.join(tmpDir, "unpaid.pdf");
        const paidPath = path.join(tmpDir, "paid.pdf");
        writeFileSync(unpaidPath, unpaidPdf);
        writeFileSync(paidPath, paidPdf);

        const unpaidText = spawnSync("pdftotext", [unpaidPath, "-"], { encoding: "utf8" });
        const paidText = spawnSync("pdftotext", [paidPath, "-"], { encoding: "utf8" });
        if (unpaidText.status === 0 && paidText.status === 0) {
            assert.match(unpaidText.stdout, /Bequem bezahlen mit GiroCode/);
            assert.doesNotMatch(paidText.stdout, /Bequem bezahlen mit GiroCode/);
            assert.match(unpaidText.stdout, /PO-2026-8842/);
            assert.match(unpaidText.stdout, /GLN:\s*4006381333931/);
            assert.doesNotMatch(unpaidText.stdout, /\bBT-46\b|\bBT-29\b|\bBT-71\b|\(0088\)/);
        }
    } finally {
        rmSync(tmpDir, { recursive: true, force: true });
    }
});

test("generateZUGFeRDPDF: 40-line multipage + mixed 19%/7% + § 24 flat-rate generate cleanly", async () => {
    const cases = complianceCases();
    const farmCompany = { ...structuredClone(baseCompany), is_flat_rate_farming: true };
    const farmInvoice = {
        ...structuredClone(baseInvoice),
        subtotal: 100,
        total_vat: 7.8,
        total_gross: 107.8,
        items: [
            {
                ...structuredClone(baseInvoice.items[0]),
                description: "Weizen",
                tax_rate_percent: 7.8,
                tax_amount: 7.8,
                total: 107.8,
            },
        ],
    };

    for (const [name, inv, comp] of [
        ["mixed", cases.mixed.invoice, cases.mixed.company],
        ["exempt", cases.exempt.invoice, cases.exempt.company],
        ["multipage", cases.multipage.invoice, cases.multipage.company],
        ["flatrate", farmInvoice, farmCompany],
    ] as const) {
        const pdf = await generateZUGFeRDPDF(inv, comp);
        assert.equal(pdf.subarray(0, 8).toString("ascii"), "%PDF-1.7", name);
        const expectedXml = generateXRechnungXML(inv, comp, "en16931").trim();
        assert.equal(extractXmlFromPdf(pdf), expectedXml, `${name}: XML matches`);
    }
});

test("the footer names the register court and number, also next to long director names", { skip: spawnSync("pdftotext", ["-v"]).error ? "pdftotext is not installed" : false }, async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "rechly-footer-"));
    try {
        const footer = async (name: string, extra: Partial<typeof baseCompany>) => {
            const file = path.join(dir, `${name}.pdf`);
            writeFileSync(file, await generateZUGFeRDPDF(baseInvoice, { ...baseCompany, tax_number: "12/345/67890", ...extra }));
            return spawnSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" }).stdout.replace(/\s+/g, " ");
        };
        const register = { registry_court: "Amtsgericht Berlin", commercial_register_number: "HRB 12345" };
        assert.match(await footer("full", { ...register, managing_directors: "Erika Muster" }), /GF: Erika Muster .*Amtsgericht Berlin, HRB 12345/);
        assert.match(await footer("long", { ...register, managing_directors: "Erika Maximiliane Muster-Beispielhausen, Max Mustermann-Beispiel" }), /HRB 12345/);
        assert.match(await footer("number", { commercial_register_number: "HRB 12345" }), / HRB 12345/);
        assert.doesNotMatch(await footer("none", {}), /HRB|Amtsgericht/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
