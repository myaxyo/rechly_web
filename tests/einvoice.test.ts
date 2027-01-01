import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { XMLParser } from "fast-xml-parser";
import { validGTIN, parseGTIN, parseEInvoiceData, parseIdentifier, readEInvoiceData, snapshotIdentifiers, eInvoiceWrite } from "../src/lib/eRechnung/identifiers";
import { formatDeliveryLocation, formatPartyIdentifier, identifierSummary } from "../src/lib/eRechnung/identifierSummary";
import { calculateInvoiceTotals } from "../src/lib/currencyUtils";
import { generateXRechnungXML, validateXRechnung } from "../src/lib/eRechnung/xrechnung";
import { generateZUGFeRDPDF } from "../src/lib/eRechnung/zugferd";
import { buildAttachmentDisposition } from "../src/lib/eRechnung/disposition";
import { extractXmlFromPdf } from "../src/lib/eInvoiceParser";
import {
    extractZugferdXmlFromPdfBytesAsync,
    parseEInvoiceXml,
} from "../src/lib/eInvoiceParserClient";
import { allDocuments } from "../src/lib/server/pagination";
import { defaultVatRate } from "../src/lib/vatDefaults";
import { invoice, company } from "./fixtures/identifier-invoice";
import { complianceCases } from "./fixtures/compliance-cases";

test("GTIN lengths, leading zeros and check digits", () => {
    for (const gtin of ["96385074", "036000291452", "4006381333931", "10012345000017"]) {
        assert.equal(validGTIN(gtin), true, gtin);
        assert.equal(parseGTIN(gtin), gtin);
        assert.equal(validGTIN(gtin.slice(0, -1) + ((Number(gtin.at(-1)) + 1) % 10)), false);
    }
    for (const bad of ["123", "4006381333932", "400638133393A", "12345678901"]) assert.throws(() => parseGTIN(bad));
    assert.throws(() => parseGTIN(4006381333931));
    assert.equal(parseGTIN(""), undefined);
});
test("optional identifiers validate GLN without confusing tax/reference fields", () => {
    assert.deepEqual(parseIdentifier({ value: "internal-42" }), { value: "internal-42" });
    assert.throws(() => parseIdentifier({ value: "96385074", scheme: "0088" }));
    assert.throws(() => parseIdentifier({ value: "4006381333932", scheme: "0088" }));
    assert.throws(() => parseIdentifier({ value: "abc", scheme: '0088" injected="yes' }));
    assert.deepEqual(readEInvoiceData(null), {});
    assert.deepEqual(eInvoiceWrite(undefined), {});
});
test("multiple branches round trip and invoice overrides are independent snapshots", () => {
    const data = parseEInvoiceData({ buyer_identifier: invoice.e_invoice!.buyer_identifier,
        delivery_locations: [invoice.e_invoice!.delivery, { ...invoice.e_invoice!.delivery, name: "South" }] });
    const persisted = readEInvoiceData(eInvoiceWrite(data).eInvoiceData);
    assert.equal(persisted.delivery_locations!.length, 2);
    const snapshot = snapshotIdentifiers(persisted, { seller_identifier: invoice.e_invoice!.seller_identifier },
        { buyer_identifier: { value: "override" }, delivery: persisted.delivery_locations![1] });
    persisted.delivery_locations![1].name = "Changed later";
    assert.equal(snapshot.delivery!.name, "South");
    assert.equal(snapshot.buyer_identifier!.value, "override");
    assert.equal(snapshot.seller_identifier!.scheme, "0088");
    assert.equal(snapshotIdentifiers(data, {}, { buyer_identifier: null }).buyer_identifier, undefined);
    assert.equal(snapshotIdentifiers(data, {}, { buyer_identifier: { value: "" } }).buyer_identifier, undefined);
    assert.throws(() => parseEInvoiceData({ delivery: { ...invoice.e_invoice!.delivery, country: "ZZ" } }));
});
test("CII fixture maps BT-46, BT-29, BT-71 and BT-157 independently", () => {
    assert.deepEqual(validateXRechnung(invoice, company), []);
    for (const profile of ["xrechnung", "en16931"] as const) {
        const xml = generateXRechnungXML(invoice, company, profile);
        const parsed = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml);
        const transaction = parsed["rsm:CrossIndustryInvoice"]["rsm:SupplyChainTradeTransaction"];
        const agreement = transaction["ram:ApplicableHeaderTradeAgreement"];
        assert.equal(agreement["ram:BuyerTradeParty"]["ram:GlobalID"]["#text"], "4006381333931");
        assert.equal(agreement["ram:SellerTradeParty"]["ram:GlobalID"]["@_schemeID"], "0088");
        assert.equal(agreement["ram:SellerTradeParty"]["ram:GlobalID"]["#text"], "9501101530003");
        assert.equal(agreement["ram:BuyerReference"], "XRECHNUNG");
        const ship = transaction["ram:ApplicableHeaderTradeDelivery"]["ram:ShipToTradeParty"];
        assert.equal(ship["ram:Name"], "Branch <North>");
        assert.equal(ship["ram:GlobalID"]["@_schemeID"], "0088");
        assert.equal(ship["ram:GlobalID"]["#text"], invoice.e_invoice!.delivery!.identifier!.value);
        assert.equal(ship["ram:PostalTradeAddress"]["ram:CityName"], "Bremen");
        const product = transaction["ram:IncludedSupplyChainTradeLineItem"]["ram:SpecifiedTradeProduct"];
        assert.equal(product["ram:GlobalID"]["@_schemeID"], "0160");
        assert.equal(product["ram:GlobalID"]["#text"], invoice.items[0].gtin);
        assert.match(xml, /<ram:GrandTotalAmount>119.00<\/ram:GrandTotalAmount>/);
        assert.equal(xml.includes("xrechnung_3.0"), profile === "xrechnung");
    }
});
test("legacy invoices emit no identifiers or delivery location; invalid GTIN fails export", () => {
    const old = { ...invoice, e_invoice: undefined, items: invoice.items.map(item => ({ ...item, gtin: undefined })) };
    assert.doesNotMatch(generateXRechnungXML(old, company), /GlobalID|ShipToTradeParty/);
    assert.throws(() => generateXRechnungXML({ ...invoice, items: [{ ...invoice.items[0], gtin: "123" }] }, company));
});
test("customer pagination returns all 260 records and passes tenant filter to every page", async () => {
    const records = Array.from({ length: 260 }, (_, i) => ({ $id: String(i).padStart(4, "0") }));
    let calls = 0;
    const result = await allDocuments(async queries => {
        calls++;
        assert.equal(queries[0], "tenant-filter");
        const cursor = queries.slice(1).map(q => JSON.parse(q)).find(q => q.method === "cursorAfter")?.values[0];
        const start = cursor ? records.findIndex(r => r.$id === cursor) + 1 : 0;
        return { documents: records.slice(start, start + 100) };
    }, ["tenant-filter"]);
    assert.equal(result.length, 260);
    assert.equal(new Set(result.map(r => r.$id)).size, 260);
    assert.equal(calls, 3);
});
test("small-business defaults and explicit zero-rated products", () => {
    assert.equal(defaultVatRate(true, 19), 0);
    assert.equal(defaultVatRate(false, 0), 0);
    assert.equal(defaultVatRate(false, 7), 7);
    assert.equal(defaultVatRate(false), 19);
});

test("flat-rate farming (§ 24 UStG) defaults new lines to 7.8 %", () => {
    assert.equal(defaultVatRate(false, undefined, true), 7.8);
    assert.equal(defaultVatRate(false, null, true), 7.8);
    // An explicit product rate (e.g. 19 % drinks exception) still wins.
    assert.equal(defaultVatRate(false, 19, true), 19);
    assert.equal(defaultVatRate(false, 5.5, true), 5.5);
    // § 19 wins over § 24 if both flags are somehow set.
    assert.equal(defaultVatRate(true, undefined, true), 0);
});

test("§ 24 flat-rate invoice carries the § 24 UStG note at category S / 7.8 %", () => {
    const farmCompany = { ...company, is_flat_rate_farming: true };
    const farmInvoice = {
        ...invoice,
        subtotal: 100,
        total_vat: 7.8,
        total_gross: 107.8,
        items: [{ ...invoice.items[0], description: "Weizen", tax_rate_percent: 7.8, tax_amount: 7.8, total: 107.8, gtin: undefined }],
    };
    const xml = generateXRechnungXML(farmInvoice, farmCompany);
    assert.match(xml, /§ ?24 UStG/);
    assert.match(xml, /<ram:CategoryCode>S<\/ram:CategoryCode>/);
    assert.match(xml, /<ram:RateApplicablePercent>7\.8<\/ram:RateApplicablePercent>/);
    // Without the flag, the note must not appear.
    assert.doesNotMatch(generateXRechnungXML(farmInvoice, company), /§ ?24 UStG/);
});

test("discounted XML net unit price reconciles with the unchanged line total", () => {
    const { invoice, company } = complianceCases().discount;
    const xml = generateXRechnungXML(invoice, company);
    assert.match(xml, /<ram:ChargeAmount>90.0000<\/ram:ChargeAmount>/);
    assert.match(xml, /<ram:LineTotalAmount>90.00<\/ram:LineTotalAmount>/);
    assert.match(xml, /<ram:GrandTotalAmount>107.10<\/ram:GrandTotalAmount>/);
});

test("PEPPOL-EN16931-R020: Seller electronic address BT-34 and Buyer BT-49 are present with schemeID EM", () => {
    const { invoice, company } = complianceCases().identifiers;
    const xml = generateXRechnungXML(invoice, company);
    assert.match(
        xml,
        /<ram:SellerTradeParty>[\s\S]*?<ram:URIUniversalCommunication><ram:URIID schemeID="EM">seller@example\.invalid<\/ram:URIID><\/ram:URIUniversalCommunication>[\s\S]*?<\/ram:SellerTradeParty>/
    );
    assert.match(
        xml,
        /<ram:BuyerTradeParty>[\s\S]*?<ram:URIUniversalCommunication><ram:URIID schemeID="EM">buyer@example\.invalid<\/ram:URIID><\/ram:URIUniversalCommunication>[\s\S]*?<\/ram:BuyerTradeParty>/
    );
});

test("generateZUGFeRDPDF embeds Factur-X EN 16931 XML extractable by both server and browser parsers", async () => {
    const cases = complianceCases();
    for (const [name, { invoice: caseInv, company: caseComp }] of Object.entries(cases)) {
        const pdfBuffer = await generateZUGFeRDPDF(caseInv, caseComp);
        assert.equal(pdfBuffer.subarray(0, 8).toString("ascii"), "%PDF-1.7", name);
        const rawPdfLatin1 = pdfBuffer.toString("latin1");
        assert.match(rawPdfLatin1, /<fx:DocumentFileName>factur-x\.xml<\/fx:DocumentFileName>/, name);
        assert.match(rawPdfLatin1, /<fx:ConformanceLevel>EN 16931<\/fx:ConformanceLevel>/, name);

        const expectedXml = generateXRechnungXML(caseInv, caseComp, "en16931").trim();

        const serverXml = extractXmlFromPdf(pdfBuffer);
        assert.equal(serverXml, expectedXml, `server extractXmlFromPdf: ${name}`);

        const clientXml = await extractZugferdXmlFromPdfBytesAsync(new Uint8Array(pdfBuffer));
        assert.equal(clientXml, expectedXml, `client extractZugferdXmlFromPdfBytesAsync: ${name}`);

        const parsed = parseEInvoiceXml(clientXml!);
        assert.equal(parsed.invoice_number, caseInv.invoice_number, name);
        assert.equal(parsed.vendor_name, caseComp.name, name);
        assert.equal(parsed.amount_gross, caseInv.total_gross, name);
    }
});

test("ZUGFeRD PDF propagates company-level seller identifier when invoice snapshot omits it", async () => {
    const invWithoutSeller = {
        ...invoice,
        e_invoice: { buyer_identifier: invoice.e_invoice!.buyer_identifier },
        delivery_date_start: "2026-11-01",
        delivery_date_end: "2026-11-15",
    };
    const compWithSeller = {
        ...company,
        e_invoice: { seller_identifier: invoice.e_invoice!.seller_identifier },
    };
    const pdfBuffer = await generateZUGFeRDPDF(invWithoutSeller, compWithSeller);
    const extracted = await extractZugferdXmlFromPdfBytesAsync(new Uint8Array(pdfBuffer));
    assert.ok(extracted);
    assert.match(extracted, /<ram:GlobalID schemeID="0088">9501101530003<\/ram:GlobalID>/);
});

test("plain PDF bytes without embedded XML return null in ZUGFeRD parsers", async () => {
    const plainBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Length 12 >>\nstream\nHello World!\nendstream\nendobj\n%%EOF", "utf8");
    assert.equal(extractXmlFromPdf(plainBytes), null);
    assert.equal(await extractZugferdXmlFromPdfBytesAsync(new Uint8Array(plainBytes)), null);
});

test("buildAttachmentDisposition produces ByteString-safe headers for special invoice numbers", () => {
    const std = buildAttachmentDisposition("zugferd", "RE-2026-08", "pdf");
    assert.equal(
        std,
        `attachment; filename="zugferd-RE-2026-08.pdf"; filename*=UTF-8''zugferd-RE-2026-08.pdf`,
    );

    const tricky = buildAttachmentDisposition("zugferd", 'RE-2026/08 "Muster ÄÖÜ"', "pdf");
    const response = new Response("ok", { headers: { "Content-Disposition": tricky } });
    assert.match(response.headers.get("Content-Disposition") || "", /filename="zugferd-RE-2026_08_Muster_AOU\.pdf"/);
    assert.match(response.headers.get("Content-Disposition") || "", /filename\*=UTF-8''zugferd-RE-2026_08%20_Muster%20%C3%84%C3%96%C3%9C_\.pdf/);
});

test("BT-13 purchase_order_ref is emitted trimmed when non-empty and omitted when empty", () => {
    const withPo = { ...structuredClone(invoice), purchase_order_ref: "  PO-2026 & <7>  " };
    const xml = generateXRechnungXML(withPo, company);
    assert.match(
        xml,
        /<ram:BuyerOrderReferencedDocument><ram:IssuerAssignedID>PO-2026 &amp; &lt;7&gt;<\/ram:IssuerAssignedID><\/ram:BuyerOrderReferencedDocument>/,
    );

    const blankPo = { ...structuredClone(invoice), purchase_order_ref: "   " };
    assert.doesNotMatch(generateXRechnungXML(blankPo, company), /BuyerOrderReferencedDocument/);
});

test("plain GLN formatting omits 0088 and BT-xx prefixes in PDF while keeping schemeID=0088 in XML", async () => {
    assert.equal(formatPartyIdentifier({ value: "4006381333931", scheme: "0088" }), "GLN: 4006381333931");
    assert.equal(formatPartyIdentifier({ value: "INT-42" }, "Kunden-ID"), "Kunden-ID: INT-42");
    assert.equal(
        formatDeliveryLocation(invoice.e_invoice!.delivery),
        "Lieferort: Branch <North>, Lieferweg 3, 28195 Bremen (GLN: 4006381333931)",
    );

    const summary = identifierSummary(invoice.e_invoice);
    assert.match(summary, /GLN: 4006381333931/);
    assert.match(summary, /GLN: 9501101530003/);
    assert.match(summary, /Lieferort: Branch <North>, Lieferweg 3, 28195 Bremen \(GLN: 4006381333931\)/);
    assert.doesNotMatch(summary, /0088|BT-/);

    const pdfBuf = await generateZUGFeRDPDF(invoice, company);
    const xml = extractXmlFromPdf(pdfBuf);
    assert.ok(xml);
    assert.match(xml, /schemeID="0088"/);

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "einvoice-gln-"));
    try {
        const pdfPath = path.join(tmpDir, "gln.pdf");
        writeFileSync(pdfPath, pdfBuf);
        const txt = spawnSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
        if (txt.status === 0) {
            assert.match(txt.stdout, /GLN:\s*4006381333931/);
            assert.match(txt.stdout, /GLN:\s*9501101530003/);
            assert.doesNotMatch(txt.stdout, /\b0088\b|\bBT-/);
        }
    } finally {
        rmSync(tmpDir, { recursive: true, force: true });
    }
});

test("EN 16931 BR-27 regression: negative-price discount line yields right totals and non-negative ChargeAmount in XML", async () => {
    const items = [
        {
            ...structuredClone(invoice.items[0]),
            description: "Beratung",
            quantity: 1,
            unit_of_measure: "Stück",
            price: 100,
            tax_rate_percent: 19,
            discount_percent: 0,
            subtotal: 100,
            tax_amount: 19,
            total: 119,
            gtin: undefined,
        },
        {
            ...structuredClone(invoice.items[0]),
            description: "Treuerabatt",
            quantity: 1,
            unit_of_measure: "Stück",
            price: -10,
            tax_rate_percent: 19,
            discount_percent: 0,
            subtotal: -10,
            tax_amount: -1.9,
            total: -11.9,
            gtin: undefined,
        },
    ];
    const totals = calculateInvoiceTotals(items);
    assert.equal(totals.netAfterDiscount, 90);
    assert.equal(totals.totalVAT, 17.1);
    assert.equal(totals.totalGross, 107.1);

    const discountInv = {
        ...structuredClone(invoice),
        subtotal: totals.netAfterDiscount,
        total_vat: totals.totalVAT,
        total_gross: totals.totalGross,
        items,
    };

    for (const profile of ["xrechnung", "en16931"] as const) {
        const xml = generateXRechnungXML(discountInv, company, profile);
        const parsed = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml);
        const tx = parsed["rsm:CrossIndustryInvoice"]["rsm:SupplyChainTradeTransaction"];
        const lines = tx["ram:IncludedSupplyChainTradeLineItem"];
        assert.equal(lines.length, 2, profile);

        // BR-27: BT-146 ChargeAmount must NEVER be negative
        for (const line of lines) {
            const charge = Number(line["ram:SpecifiedLineTradeAgreement"]["ram:NetPriceProductTradePrice"]["ram:ChargeAmount"]);
            assert.ok(charge >= 0, `${profile}: BR-27 violated with ChargeAmount=${charge}`);
        }

        // Discount line normalized to ChargeAmount=10.0000, BilledQuantity=-1, LineTotalAmount=-10.00
        assert.equal(
            lines[1]["ram:SpecifiedLineTradeAgreement"]["ram:NetPriceProductTradePrice"]["ram:ChargeAmount"],
            "10.0000",
        );
        assert.equal(lines[1]["ram:SpecifiedLineTradeDelivery"]["ram:BilledQuantity"]["#text"], "-1");
        assert.equal(
            lines[1]["ram:SpecifiedLineTradeSettlement"]["ram:SpecifiedTradeSettlementLineMonetarySummation"]["ram:LineTotalAmount"],
            "-10.00",
        );

        const summation = tx["ram:ApplicableHeaderTradeSettlement"]["ram:SpecifiedTradeSettlementHeaderMonetarySummation"];
        assert.equal(summation["ram:LineTotalAmount"], "90.00");
        assert.equal(summation["ram:TaxTotalAmount"]["#text"], "17.10");
        assert.equal(summation["ram:GrandTotalAmount"], "107.10");
    }

    const pdfBuf = await generateZUGFeRDPDF(discountInv, company);
    assert.equal(extractXmlFromPdf(pdfBuf), generateXRechnungXML(discountInv, company, "en16931").trim());
});

test("profile-aware validation: emails/phone are XRechnung-only, not EN 16931 (ZUGFeRD PDF)", async () => {
    const bareCompany = { ...company, phone: undefined, email: "" };
    const bareInvoice = { ...invoice, client: { ...invoice.client!, email: undefined } };
    // EN 16931 core (Factur-X attachment): BT-49 and BG-6 contact are optional.
    assert.deepEqual(validateXRechnung(bareInvoice, bareCompany, "en16931"), []);
    assert.ok((await generateZUGFeRDPDF(bareInvoice, bareCompany)).subarray(0, 4).toString() === "%PDF");
    // XRechnung CIUS: seller contact (BR-DE-6/7) and buyer e-address (R010) required.
    const xrErrors = validateXRechnung(bareInvoice, bareCompany, "xrechnung");
    assert.ok(xrErrors.includes("Telefonnummer der Firma fehlt"));
    assert.ok(xrErrors.includes("E-Mail-Adresse der Firma fehlt"));
    assert.ok(xrErrors.includes("E-Mail-Adresse des Kunden fehlt"));
    // Default profile stays XRechnung-strict for existing callers.
    assert.deepEqual(validateXRechnung(bareInvoice, bareCompany), xrErrors);
    // Leitweg-ID satisfies BT-49 in the generator (scheme 0204) — validator agrees.
    const b2g = { ...bareInvoice, client: { ...bareInvoice.client!, leitweg_id: "991-12345-03" } };
    assert.equal(validateXRechnung(b2g, company, "xrechnung").includes("E-Mail-Adresse des Kunden fehlt"), false);
});

test("custom VAT rate (B4): a 20 % line and a 19 % line give two S breakdowns in valid XML", async () => {
    const { invoice: foreignInv, company: foreignComp } = complianceCases().foreignRate;
    const totals = calculateInvoiceTotals(foreignInv.items);
    assert.equal(totals.netAfterDiscount, 200);
    assert.equal(totals.totalVAT, 39);
    assert.equal(totals.totalGross, 239);

    for (const profile of ["xrechnung", "en16931"] as const) {
        assert.deepEqual(validateXRechnung(foreignInv, foreignComp, profile), [], profile);
        const xml = generateXRechnungXML(foreignInv, foreignComp, profile);
        const parsed = new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml);
        const tx = parsed["rsm:CrossIndustryInvoice"]["rsm:SupplyChainTradeTransaction"];
        const lines = tx["ram:IncludedSupplyChainTradeLineItem"];
        assert.deepEqual(
            lines.map((line: Record<string, Record<string, Record<string, string>>>) => [
                line["ram:SpecifiedLineTradeSettlement"]["ram:ApplicableTradeTax"]["ram:CategoryCode"],
                line["ram:SpecifiedLineTradeSettlement"]["ram:ApplicableTradeTax"]["ram:RateApplicablePercent"],
            ]),
            [["S", "19"], ["S", "20"]],
            profile,
        );

        const settlement = tx["ram:ApplicableHeaderTradeSettlement"];
        const breakdown = (settlement["ram:ApplicableTradeTax"] as Array<Record<string, string>>).map((tax) => ({
            category: tax["ram:CategoryCode"],
            rate: tax["ram:RateApplicablePercent"],
            basis: tax["ram:BasisAmount"],
            amount: tax["ram:CalculatedAmount"],
            exemption: tax["ram:ExemptionReason"],
        }));
        assert.deepEqual(breakdown, [
            { category: "S", rate: "19", basis: "100.00", amount: "19.00", exemption: undefined },
            { category: "S", rate: "20", basis: "100.00", amount: "20.00", exemption: undefined },
        ], profile);
        const summation = settlement["ram:SpecifiedTradeSettlementHeaderMonetarySummation"];
        assert.equal(summation["ram:TaxTotalAmount"]["#text"], "39.00");
        assert.equal(summation["ram:GrandTotalAmount"], "239.00");
    }

    const pdfBuf = await generateZUGFeRDPDF(foreignInv, foreignComp);
    assert.equal(extractXmlFromPdf(pdfBuf), generateXRechnungXML(foreignInv, foreignComp, "en16931").trim());
});

test("custom VAT rate (B4): 0 % keeps category E with its exemption reason", () => {
    const { invoice: exemptInv, company: exemptComp } = complianceCases().exempt;
    const xml = generateXRechnungXML(exemptInv, exemptComp, "xrechnung");
    assert.match(xml, /<ram:CategoryCode>E<\/ram:CategoryCode>\s*<ram:RateApplicablePercent>0<\/ram:RateApplicablePercent>/);
    assert.match(xml, /<ram:ExemptionReason>Kein Ausweis von Umsatzsteuer, da Kleinunternehmer gemäß § 19 UStG<\/ram:ExemptionReason>/);
});

test("register number (BT-30) and register court (BT-33) follow the seller's name", () => {
    for (const profile of ["xrechnung", "en16931"] as const) {
        const xml = generateXRechnungXML(invoice, { ...company, commercial_register_number: " HRB 12345 ", registry_court: "Amtsgericht <Berlin>" }, profile);
        assert.match(xml, /<ram:Name>Rechly Test GmbH<\/ram:Name>\s*<ram:Description>Amtsgericht &lt;Berlin&gt;<\/ram:Description>\s*<ram:SpecifiedLegalOrganization><ram:ID>HRB 12345<\/ram:ID><\/ram:SpecifiedLegalOrganization>\s*<ram:DefinedTradeContact>/);
        assert.doesNotMatch(generateXRechnungXML(invoice, { ...company, commercial_register_number: " ", registry_court: "" }, profile), /SpecifiedLegalOrganization|<ram:Description>/);
    }
});

test("service periods are written for the invoice (BG-14) and its lines (BG-26)", () => {
    const date = (day: string) => `<udt:DateTimeString format="102">${day}</udt:DateTimeString>`;
    const period = (from: string, to: string) => `<ram:BillingSpecifiedPeriod><ram:StartDateTime>${date(from)}</ram:StartDateTime><ram:EndDateTime>${date(to)}</ram:EndDateTime></ram:BillingSpecifiedPeriod>`;
    const withPeriod = {
        ...structuredClone(invoice), delivery_date: "2026-10-31", delivery_date_start: "2026-10-01T00:00:00.000+00:00", delivery_date_end: "2026-10-31T00:00:00.000+00:00",
        items: [{ ...structuredClone(invoice.items[0]), service_date_start: "2026-10-01", service_date_end: "2026-10-15" }],
    };
    const [line, header] = generateXRechnungXML(withPeriod, company).split("</ram:IncludedSupplyChainTradeLineItem>");
    assert.ok(line.includes(period("20261001", "20261015")));
    assert.ok(line.indexOf("</ram:ApplicableTradeTax>") < line.indexOf("<ram:BillingSpecifiedPeriod>"));
    assert.ok(header.includes(period("20261001", "20261031")));
    assert.ok(header.lastIndexOf("</ram:ApplicableTradeTax>") < header.indexOf("<ram:BillingSpecifiedPeriod>"));
    assert.ok(header.indexOf("<ram:BillingSpecifiedPeriod>") < header.indexOf("<ram:SpecifiedTradePaymentTerms>"));

    const single = { ...structuredClone(invoice), delivery_date: "2026-10-20", delivery_date_start: "2026-10-20", delivery_date_end: "2026-10-20" };
    assert.doesNotMatch(generateXRechnungXML(single, company), /BillingSpecifiedPeriod/);
    const singleLine = { ...single, items: [{ ...structuredClone(invoice.items[0]), service_date_start: "2026-10-20", service_date_end: "2026-10-20" }] };
    assert.ok(generateXRechnungXML(singleLine, company).includes(period("20261020", "20261020")), "a line has no other field for its date");
    const reversed = { ...withPeriod, delivery_date_start: "2026-11-01", items: [{ ...withPeriod.items[0], service_date_start: "2026-11-01" }] };
    assert.doesNotMatch(generateXRechnungXML(reversed, company), /BillingSpecifiedPeriod/);
});
