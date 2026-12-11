import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getOperator } from "../src/lib/server/operator";

describe("operator for Impressum and privacy policy", () => {
    it("reads name and comma-separated address lines", () => {
        assert.deepEqual(
            getOperator({ RECHLY_OPERATOR_NAME: " Erika Mustermann ", RECHLY_OPERATOR_ADDRESS: "Musterstraße 1, 12345 Musterstadt" }),
            { name: "Erika Mustermann", addressLines: ["Musterstraße 1", "12345 Musterstadt"] },
        );
    });

    it("shows nothing unless both name and address are set", () => {
        assert.equal(getOperator({}), null);
        assert.equal(getOperator({ RECHLY_OPERATOR_NAME: "Erika Mustermann" }), null);
        assert.equal(getOperator({ RECHLY_OPERATOR_ADDRESS: "Musterstraße 1" }), null);
        assert.equal(getOperator({ RECHLY_OPERATOR_NAME: " ", RECHLY_OPERATOR_ADDRESS: " , " }), null);
    });
});
