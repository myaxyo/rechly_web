import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
    INVOICE_FIELD_DEFINITIONS,
    aggregateMigrationInputs,
    autoDetectColumnMapping,
    mapRowsToInvoices,
    parseCsvTextToRows,
    parseEInvoiceXmlForMigration,
    parseFlexibleDate,
    type NormalizedMigrationInvoice,
} from "../src/lib/migration/importer";
import { parseServicePeriod } from "../src/lib/migration/servicePeriod";
import { invoiceDatesForBackup, itemDatesForBackup } from "../src/lib/migration/invoiceDates";
import { desktopVaultToBackupBundle } from "../src/lib/migration/desktopVault";
import { handleMigrationImportRequest, type MigrationImportDeps } from "../src/lib/server/migrationImport";
import { generateXRechnungXML } from "../src/lib/eRechnung/xrechnung";
import { berlinIsoDate } from "../src/lib/localDate";
import { company, invoice as fixture } from "./fixtures/identifier-invoice";

type Doc = Record<string, unknown>;

/** Runs the import against a database without the attributes in `missing`. */
async function importInvoices(invoices: unknown[], missing: string[] = []) {
    const stored: Record<string, Doc[]> = { invoices: [], invoice_items: [], clients: [] };
    const databases = {
        listDocuments: async () => ({ documents: [] }),
        createDocument: async (_db: string, collection: string, _id: string, data: Doc) => {
            const unknown = Object.keys(data).find((key) => missing.includes(key));
            if (unknown) throw Object.assign(new Error(`Invalid document structure: Unknown attribute: "${unknown}"`), { code: 400 });
            stored[collection].push(data);
            return { $id: `doc-${collection}-${stored[collection].length}`, ...data };
        },
    };
    const deps = {
        createSessionClient: async () => ({ account: { get: async () => ({ $id: "user-1" }) } }),
        createAdminClient: async () => ({ databases }),
        databaseId: "db",
        collections: { CLIENTS: "clients", INVOICES: "invoices", INVOICE_ITEMS: "invoice_items" },
    } as unknown as MigrationImportDeps;
    const response = await handleMigrationImportRequest(
        new NextRequest("http://localhost/api/migration/import", { method: "POST", body: JSON.stringify({ invoices }) }),
        deps,
    );
    return { result: await response.json(), invoices: stored.invoices, invoice_items: stored.invoice_items, clients: stored.clients };
}

const HEAD = "Rechnungsnummer;Rechnungsdatum;Leistungszeitraum von;Leistungszeitraum bis;Kunde;Position;Nettobetrag;Steuersatz;Status";
function mapCsv(lines: string[]) {
    const parsed = parseCsvTextToRows([HEAD, ...lines].join("\n"));
    return mapRowsToInvoices(parsed.rows, autoDetectColumnMapping(parsed.headers, "invoices"));
}
const row = (number: string, from: string, until = "") => `${number};05.11.2026;${from};${until};Beispiel GmbH;Beratung;100,00;19;Bezahlt`;
const dates = (x: { delivery_date?: string; delivery_date_until?: string }) => [x.delivery_date, x.delivery_date_until];
const storedDates = (doc: Doc) => [doc.deliveryDate, doc.deliveryDateStart, doc.deliveryDateEnd];

describe("dates in imported files", () => {
    it("reads dates written year first or with slashes", () => {
        for (const text of ["2026/10/05", "2026/10/5", "2026.10.05", "2026-10-5", "2026/10/05 08:30", "05/10/2026", "5/10/2026"]) {
            assert.equal(parseFlexibleDate(text, "fallback"), "2026-10-05", text);
        }
        assert.equal(parseFlexibleDate("24/10/2026"), "2026-10-24");
        assert.equal(parseFlexibleDate("10/24/2026"), "2026-10-24", "month first only when it cannot be a day");
        assert.equal(parseFlexibleDate(""), berlinIsoDate());
    });

    it("reads single dates, ranges and whole months of a service period", () => {
        const october = { start: "2026-10-01", end: "2026-10-31" };
        for (const text of ["01.10.2026-31.10.2026", "01.10.2026 – 31.10.2026", "2026-10-01/2026-10-31", "1.10.2026 bis 31.10.2026", "2026/10/01 - 2026/10/31", "2026-10", "10/2026", "Oktober 2026", "Okt. 2026"]) {
            assert.deepEqual(parseServicePeriod(text), october, text);
        }
        assert.deepEqual(parseServicePeriod("05.10.2026"), { start: "2026-10-05" });
        assert.deepEqual(parseServicePeriod("2026/10/05"), { start: "2026-10-05" });
        assert.deepEqual(parseServicePeriod("Februar 2028"), { start: "2028-02-01", end: "2028-02-29" });
        for (const text of ["", "Herbst 2026", "31.02.2026", "13/2026", "01.10.2026-31.02.2026"]) assert.equal(parseServicePeriod(text), null, text);
    });
});

describe("CSV import of service dates", () => {
    it("offers both columns and detects the usual headers", () => {
        for (const key of ["delivery_date", "delivery_date_until"]) assert.ok(INVOICE_FIELD_DEFINITIONS.some((f) => f.key === key));
        for (const [start, end] of [["Leistungszeitraum von", "Leistungszeitraum bis"], ["Leistungsdatum", "Leistungsende"], ["Service date", "Service period end"]]) {
            const mapping = autoDetectColumnMapping(["Rechnungsnummer", "Rechnungsdatum", start, end, "Kunde"], "invoices");
            assert.equal(mapping.issue_date, "Rechnungsdatum");
            assert.equal(mapping.delivery_date, start);
            assert.equal(mapping.delivery_date_until, end);
        }
    });

    it("keeps the dates of each line and spans the invoice over all of them", async () => {
        const invoices = mapCsv([row("RE-1", "10.10.2026", "12.10.2026"), row("RE-1", "05.10.2026"), row("RE-1", "September 2026"), row("RE-1", ""), row("RE-2", "-"), row("RE-3", "2026/10/05")]);
        assert.deepEqual(invoices.map(dates), [["2026-09-01", "2026-10-12"], [undefined, undefined], ["2026-10-05", undefined]]);
        assert.deepEqual(invoices[0].items.map(dates), [["2026-10-10", "2026-10-12"], ["2026-10-05", undefined], ["2026-09-01", "2026-09-30"], [undefined, undefined]]);

        const saved = await importInvoices(invoices);
        assert.deepEqual(saved.result.errors, []);
        assert.deepEqual(saved.invoices.map(storedDates), [["2026-10-12", "2026-09-01", "2026-10-12"], ["2026-11-05", undefined, undefined], ["2026-10-05", undefined, undefined]]);
        assert.deepEqual(saved.invoice_items.slice(0, 4).map((i) => [i.serviceDateStart, i.serviceDateEnd]), [["2026-10-10", "2026-10-12"], ["2026-10-05", "2026-10-05"], ["2026-09-01", "2026-09-30"], [undefined, undefined]]);
        assert.deepEqual([saved.invoices[0].subtotal, saved.invoices[0].totalVat, saved.invoices[0].totalGross], [400, 76, 476]);
    });

    it("reports a service date it cannot read and imports the other invoices", async () => {
        const saved = await importInvoices(mapCsv([row("RE-1", "31.02.2026"), row("RE-1", "05.10.2026"), row("RE-2", "12.10.2026", "01.10.2026"), row("RE-3", "05.10.2026")]));
        assert.equal(saved.result.invoices.failed, 2);
        assert.equal(saved.result.invoices.inserted, 1);
        assert.match(saved.result.errors[0], /RE-1.*Leistungsdatum „31\.02\.2026“ ist kein gültiges Datum/);
        assert.match(saved.result.errors[1], /RE-2.*Das Ende \(01\.10\.2026\) liegt vor dem Beginn \(12\.10\.2026\)/);
        assert.equal(saved.clients.length, 1, "no customer is created for a refused invoice alone");
    });

    it("still imports where the optional attributes do not exist yet", async () => {
        const saved = await importInvoices(mapCsv([row("RE-1", "10.10.2026", "12.10.2026")]), ["deliveryDateStart", "deliveryDateEnd", "serviceDateStart", "serviceDateEnd", "paidAt"]);
        assert.deepEqual(saved.result.errors, []);
        assert.deepEqual(saved.invoices.map(storedDates), [["2026-10-12", undefined, undefined]]);
        assert.equal(saved.invoice_items.length, 1);
    });
});

describe("own e-invoice files keep their service dates", () => {
    const importXml = (xml: string) => aggregateMigrationInputs([], [parseEInvoiceXmlForMigration(xml)!], "outgoing", null).invoices[0];

    it("CII files written by Rechly", () => {
        const item = { ...fixture.items[0] };
        const period = importXml(generateXRechnungXML({
            ...structuredClone(fixture), delivery_date: "2026-10-31", delivery_date_start: "2026-10-01", delivery_date_end: "2026-10-31",
            items: [{ ...item, service_date_start: "2026-10-01", service_date_end: "2026-10-15" }],
        }, company));
        assert.deepEqual(dates(period), ["2026-10-01", "2026-10-31"]);
        assert.deepEqual(period.items.map(dates), [["2026-10-01", "2026-10-15"]]);
        assert.deepEqual(dates(importXml(generateXRechnungXML({ ...structuredClone(fixture), delivery_date: "2026-10-20" }, company))), ["2026-10-20", undefined]);
    });

    it("UBL files, and files without a date", () => {
        const ubl = (dates: string) => `<Invoice xmlns:cac="a" xmlns:cbc="b"><cbc:ID>RE-1</cbc:ID><cbc:IssueDate>2026-11-05</cbc:IssueDate>${dates}</Invoice>`;
        const delivery = "<cac:Delivery><cbc:ActualDeliveryDate>2026-10-31</cbc:ActualDeliveryDate></cac:Delivery>";
        const period = "<cac:InvoicePeriod><cbc:StartDate>2026-10-01</cbc:StartDate><cbc:EndDate>2026-10-31</cbc:EndDate></cac:InvoicePeriod>";
        assert.deepEqual(dates(importXml(ubl(period + delivery))), ["2026-10-01", "2026-10-31"]);
        assert.deepEqual(dates(importXml(ubl(delivery))), ["2026-10-31", undefined]);
        assert.deepEqual(dates(importXml(ubl(""))), [undefined, undefined]);
    });
});

describe("backups keep the service period and the payment date", () => {
    const paid = { status: "paid", paidAt: "2026-12-03", issueDate: "2026-11-05", deliveryDate: "2026-10-31T00:00:00.000+00:00", deliveryDateStart: "2026-10-01T00:00:00.000+00:00", deliveryDateEnd: "2026-10-31T00:00:00.000+00:00" };
    const base = { invoice_number: "RE-1", issue_date: "2026-11-05", due_date: "2026-11-19", client_name: "Beispiel GmbH", subtotal: 100, total_vat: 19, total_gross: 119 };
    const line = { description: "Beratung", quantity: 1, unit_of_measure: "Stunde", price: 100, tax_rate_percent: 19 };

    it("round-trips them", async () => {
        const exported = {
            ...base, status: "paid", ...invoiceDatesForBackup(paid),
            items: [{ ...line, ...itemDatesForBackup({ serviceDateStart: "2026-10-01T00:00:00.000+00:00", serviceDateEnd: "2026-10-15T00:00:00.000+00:00" }) }],
        } as NormalizedMigrationInvoice;
        assert.deepEqual([...dates(exported), exported.paid_at], ["2026-10-01", "2026-10-31", "2026-12-03"]);
        assert.deepEqual(dates(exported.items[0]), ["2026-10-01", "2026-10-15"]);
        const saved = await importInvoices([exported]);
        assert.deepEqual(saved.result.errors, []);
        assert.deepEqual(storedDates(saved.invoices[0]), ["2026-10-31", "2026-10-01", "2026-10-31"]);
        assert.equal(saved.invoices[0].paidAt, "2026-12-03");
        assert.deepEqual([saved.invoice_items[0].serviceDateStart, saved.invoice_items[0].serviceDateEnd], ["2026-10-01", "2026-10-15"]);
    });

    it("keeps a payment date only for paid invoices and only when it is a day", async () => {
        assert.equal(invoiceDatesForBackup({ ...paid, status: "sent" }).paid_at, undefined);
        const items = [line];
        const saved = await importInvoices([
            { ...base, items, status: "sent", paid_at: "2026-12-03" },
            { ...base, items, invoice_number: "RE-2", status: "paid", paid_at: "bald" },
            { ...base, items, invoice_number: "RE-3", status: "paid" },
        ]);
        assert.deepEqual(saved.invoices.map((i) => "paidAt" in i), [false, false, false]);
    });

    it("takes them over from a Rechly Desktop backup", () => {
        const bundle = desktopVaultToBackupBundle({
            company: { name: "Beispiel GmbH", register_court: "Amtsgericht Berlin", commercial_register_number: "HRB 12345" },
            clients: [], products: [], offers: [], expenses: [],
            invoices: [{ invoice_number: "RE-1", issue_date: "2026-11-05", due_date: "2026-11-19", status: "paid", paid_at: "2026-12-03", delivery_date: "2026-10-01", delivery_date_until: "2026-10-31", client_name: "Beispiel GmbH",
                items: [{ ...line, delivery_date: "2026-10-01", delivery_date_until: "2026-10-15" }] }],
        });
        const [invoice] = bundle.invoices;
        assert.deepEqual([...dates(invoice), invoice.paid_at], ["2026-10-01", "2026-10-31", "2026-12-03"]);
        assert.deepEqual(dates(invoice.items[0]), ["2026-10-01", "2026-10-15"]);
        assert.deepEqual([bundle.company?.registry_court, bundle.company?.commercial_register_number], ["Amtsgericht Berlin", "HRB 12345"]);
    });
});
