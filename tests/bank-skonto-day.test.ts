import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findAutoMatchInvoice, paysWithSkonto } from "../src/lib/bank/autoMatch";

// Invoice of 1.190,00 € with 2 % Skonto, issued 2026-12-22, 10 days: the last Skonto day is 2027-01-01.
const invoice = {
    id: "inv-muster",
    status: "sent",
    total_gross: 1190,
    invoice_number: "RE-2026-0007",
    issue_date: "2026-12-22",
    skonto_percent: 2,
    skonto_days: 10,
};
const reduced = { amount: 1166.2, currency: "EUR", description: "RE-2026-0007 Musterfirma GmbH" };

describe("bank matching and the last Skonto day", () => {
    it("a reduced payment on the last Skonto day is a Skonto payment", () => {
        const tx = { ...reduced, bookingDate: "2027-01-01" };
        assert.equal(paysWithSkonto(tx, invoice), true);
        assert.equal(findAutoMatchInvoice(tx, [invoice]), invoice);
    });
    it("a reduced payment one day later is not", () => {
        const tx = { ...reduced, bookingDate: "2027-01-02" };
        assert.equal(paysWithSkonto(tx, invoice), false);
        assert.equal(findAutoMatchInvoice(tx, [invoice]), undefined);
    });
    it("reads the day of a transaction from the bank list too (transaction_date)", () => {
        const tx = { ...reduced, transaction_date: "2027-01-15" };
        assert.equal(findAutoMatchInvoice(tx, [invoice]), undefined);
    });
    it("the full amount still matches after the last Skonto day", () => {
        const tx = { ...reduced, amount: 1190, bookingDate: "2027-01-15" };
        assert.equal(findAutoMatchInvoice(tx, [invoice]), invoice);
    });
    it("a booking without a day counts as paid today", () => {
        const future = { ...invoice, issue_date: "2099-01-01" };
        const past = { ...invoice, issue_date: "2020-01-01" };
        assert.equal(paysWithSkonto(reduced, future), true);
        assert.equal(paysWithSkonto(reduced, past), false);
    });
});
