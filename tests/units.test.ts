import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { INVOICE_ITEM_UNITS, PRODUCT_UNITS, invoiceItemUnit, productUnit } from "../src/lib/units";
import { buildItemDocuments } from "../src/lib/server/invoiceWrite";

describe("units of measure", () => {
    it("match the enum lists of invoice_items and products in appwrite.config.json", () => {
        const config = JSON.parse(readFileSync(new URL("../appwrite.config.json", import.meta.url), "utf8"));
        const enumOf = (collection: string) =>
            (config.collections ?? config.tables)
                .find((c: { $id: string }) => c.$id === collection)
                .columns.find((a: { key: string }) => a.key === "unitOfMeasure").elements;
        assert.deepEqual([...INVOICE_ITEM_UNITS], enumOf("invoice_items"));
        assert.deepEqual([...PRODUCT_UNITS], enumOf("products"));
    });

    it("keeps every stored unit and maps short or spoken forms", () => {
        for (const unit of INVOICE_ITEM_UNITS) assert.equal(invoiceItemUnit(unit), unit);
        assert.deepEqual(["Stk.", "Std.", "h", "Tage", "qm", "ltr.", " Pauschale "].map(invoiceItemUnit), ["Stück", "Stunde", "Stunde", "Tag", "m²", "Liter", "Pauschal"]);
    });

    it("turns unknown, empty or missing units into Stück instead of failing the write", () => {
        assert.deepEqual(["Flasche", "", undefined, null, 3].map(invoiceItemUnit), ["Stück", "Stück", "Stück", "Stück", "Stück"]);
    });

    it("gives products only product units", () => {
        for (const unit of INVOICE_ITEM_UNITS) assert.ok((PRODUCT_UNITS as readonly string[]).includes(productUnit(unit)));
        assert.deepEqual(["Kg", "L", "Pack", "Box", "Std."].map(productUnit), ["kg", "Liter", "Stück", "Stück", "Stunde"]);
    });

    it("invoice lines are stored with a unit the database takes", () => {
        const [line] = buildItemDocuments("inv-1", [{ description: "E-Check", quantity: 3, unit_of_measure: "Std.", price: 68, tax_rate_percent: 19 }]);
        assert.equal(line.unitOfMeasure, "Stunde");
    });
});
