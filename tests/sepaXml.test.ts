import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateSepaXml } from "../src/lib/tools/sepaXml";

const base = {
    initiatorName: "Beispiel GmbH",
    senderIban: "DE02 1001 0010 9307 1186 03",
    senderBic: "pbnkdeffxxx",
    creditorId: "DE98ZZZ09999999999",
    executionDate: "2026-12-20",
    transactions: [
        { id: "1", recipientName: "Müller & Söhne <GmbH>", iban: "DE89370400440532013000", bic: "COBADEFFXXX", amount: 1234.5, remittanceInfo: "RE-2026-0042", mandateId: "M-1", mandateDate: "2026-01-15" },
        { id: "2", recipientName: "Erika Muster", iban: "DE02120300000000202051", amount: 10, remittanceInfo: "X".repeat(200) },
    ],
};

describe("SEPA XML generator (ISO 20022 2019 versions)", () => {
    it("writes pain.001.001.09 with BICFI and a dated execution date", () => {
        const { xml, controlSum, count, error } = generateSepaXml({ type: "pain.001", ...base });
        assert.equal(error, null);
        assert.equal(count, 2);
        assert.equal(controlSum, 1244.5);
        assert.match(xml, /xmlns="urn:iso:std:iso:20022:tech:xsd:pain\.001\.001\.09"/);
        assert.match(xml, /<ReqdExctnDt>\s*<Dt>2026-12-20<\/Dt>\s*<\/ReqdExctnDt>/);
        assert.match(xml, /<BICFI>PBNKDEFFXXX<\/BICFI>/);
        assert.match(xml, /<Othr><Id>NOTPROVIDED<\/Id><\/Othr>/);
        assert.doesNotMatch(xml, /<BIC>/);
        assert.match(xml, /<Nm>Müller &amp; Söhne &lt;GmbH&gt;<\/Nm>/);
        assert.match(xml, new RegExp(`<Ustrd>${"X".repeat(140)}</Ustrd>`));
    });

    it("writes pain.008.001.08 with BICFI and the creditor id", () => {
        const { xml } = generateSepaXml({ type: "pain.008", ...base });
        assert.match(xml, /xmlns="urn:iso:std:iso:20022:tech:xsd:pain\.008\.001\.08"/);
        assert.match(xml, /<ReqdColltnDt>2026-12-20<\/ReqdColltnDt>/);
        assert.match(xml, /<BICFI>COBADEFFXXX<\/BICFI>/);
        assert.match(xml, /<Id>DE98ZZZ09999999999<\/Id>/);
        assert.doesNotMatch(xml, /<BIC>/);
    });
});
