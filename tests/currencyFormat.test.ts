import test from "node:test";
import assert from "node:assert/strict";
import { formatCurrency } from "../src/lib/currencyUtils";

// Intl separates the amount and the symbol with a non-breaking space.
const plain = (text: string) => text.replace(/ /g, " ");

test("amounts are formatted for the selected language", () => {
    assert.equal(plain(formatCurrency(1234.5, "de")), "1.234,50 €");
    assert.equal(plain(formatCurrency(1234.5, "en")), "€1,234.50");
});

test("a tiny negative rest is shown as zero, not as minus zero", () => {
    assert.equal(plain(formatCurrency(0.1 + 0.2 - 0.3 - 1e-12, "de")), "0,00 €");
    assert.equal(plain(formatCurrency(-0, "de")), "0,00 €");
    assert.equal(plain(formatCurrency(-0.004, "en")), "€0.00");
});

test("real negative amounts keep their sign", () => {
    assert.equal(plain(formatCurrency(-0.01, "de")), "-0,01 €");
    assert.equal(plain(formatCurrency(-25, "de")), "-25,00 €");
});
