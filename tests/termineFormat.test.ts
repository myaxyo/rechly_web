import test from "node:test";
import assert from "node:assert/strict";
import { formatNoticePeriod } from "../src/lib/termine/format";

test("notice periods are shown in the largest whole unit", () => {
    assert.equal(formatNoticePeriod(30), "30 Minuten");
    assert.equal(formatNoticePeriod(60), "1 Stunde");
    assert.equal(formatNoticePeriod(120), "2 Stunden");
    assert.equal(formatNoticePeriod(1440), "24 Stunden");
    assert.equal(formatNoticePeriod(2880), "2 Tage");
    assert.equal(formatNoticePeriod(90), "90 Minuten");
    assert.equal(formatNoticePeriod(1, "en"), "1 minute");
    assert.equal(formatNoticePeriod(4320, "en"), "3 days");
});
