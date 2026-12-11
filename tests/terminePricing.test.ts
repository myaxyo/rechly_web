import test from "node:test";
import assert from "node:assert/strict";
import { grossCents, serviceVatRate } from "../src/lib/termine/pricing";

test("the service rate wins, then the product rate, then the seller default", () => {
    assert.equal(serviceVatRate({}, 7, 19), 7);
    assert.equal(serviceVatRate({}, undefined, 7), 7);
    assert.equal(serviceVatRate({}, null, null), 19);
    assert.equal(serviceVatRate({ isFlatRateFarming: true }), 7.8);
});

test("small businesses (§ 19 UStG) charge no VAT", () => {
    assert.equal(serviceVatRate({ isSmallBusiness: true }, 19), 0);
    assert.equal(grossCents(9000, 0), 9000);
});

test("gross prices match the invoice total", () => {
    assert.equal(grossCents(9000, 19), 10710);
    assert.equal(grossCents(1999, 7), 2139);
});
