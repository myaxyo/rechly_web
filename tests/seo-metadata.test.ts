import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { TOOLS_CATALOG, getToolBySlug } from "../src/lib/tools/catalog";
import { LEXIKON_CATALOG } from "../src/lib/tools/lexikonCatalog";
import { VORLAGEN_CATALOG } from "../src/lib/tools/vorlagenCatalog";

const ROOT = path.resolve(__dirname, "..");

function readSource(relativePath: string): string {
    return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("GSC quick-win SEO metadata, non-truncation & internal links", () => {
    it("ensures every entry across TOOLS_CATALOG, VORLAGEN_CATALOG, and LEXIKON_CATALOG has complete, untruncated SERP snippets", () => {
        const allEntries = [
            ...TOOLS_CATALOG.map((item) => ({ kind: "tool", slug: item.slug, metaTitle: item.metaTitle, metaDescription: item.metaDescription })),
            ...VORLAGEN_CATALOG.map((item) => ({ kind: "vorlage", slug: item.slug, metaTitle: item.metaTitle, metaDescription: item.metaDescription })),
            ...LEXIKON_CATALOG.map((item) => ({ kind: "lexikon", slug: item.slug, metaTitle: item.metaTitle, metaDescription: item.metaDescription })),
        ];

        assert.ok(allEntries.length >= 60, "Expected full set of tools, Vorlagen, and Lexikon entries");

        for (const entry of allEntries) {
            const label = `${entry.kind}:${entry.slug}`;
            assert.ok(
                entry.metaTitle.length >= 30 && entry.metaTitle.length <= 62,
                `${label} metaTitle length (${entry.metaTitle.length}) should be 30–62 chars: ${entry.metaTitle}`,
            );
            assert.ok(
                entry.metaDescription.length >= 100 && entry.metaDescription.length <= 165,
                `${label} metaDescription length (${entry.metaDescription.length}) should be 100–165 chars: ${entry.metaDescription}`,
            );
            assert.ok(
                !/(?:\.\.\.$|…$|–$|\+$|(?:inkl\.|vs\.|Abs\.)$|\b(?:und|mit|für|oder|eine|einen|ins|im)\s*$)/i.test(entry.metaDescription.trim()),
                `${label} metaDescription must not end truncated: ${entry.metaDescription}`,
            );
        }
    });

    it("surfaces high-intent copy, source clarity, and FAQs on the top GSC tool and template pages", () => {
        const quittung = getToolBySlug("quittung-erstellen")!;
        assert.match(quittung.metaTitle, /Quittung online/i);
        assert.match(quittung.metaTitle, /ausdrucken/i);
        assert.match(quittung.metaTitle, /PDF/i);
        assert.match(quittung.metaDescription, /ohne Anmeldung/i);

        const spesen = getToolBySlug("verpflegungsmehraufwand-rechner")!;
        assert.match(spesen.title, /2027/);
        assert.match(spesen.title, /28 € \/ 14 €/);
        assert.match(spesen.metaTitle, /2027/);
        assert.match(spesen.metaTitle, /28 € \/ 14 €/);
        assert.match(spesen.description, /Unabhängiger Rechner/i);
        assert.ok(spesen.faqs.length >= 4, "verpflegungsmehraufwand-rechner should have rich FAQPage entries");

        const vies = getToolBySlug("ust-idnr-pruefen")!;
        assert.equal(vies.metaTitle, "USt-IdNr. prüfen (VIES) – kostenlos");
        assert.match(vies.metaDescription, /VIES/i);
        assert.match(vies.metaDescription, /Prüfnachweis/i);
        assert.ok(vies.faqs.length >= 3, "ust-idnr-pruefen should have rich FAQPage entries");

        const arbeitstage = getToolBySlug("arbeitstage-rechner")!;
        assert.match(arbeitstage.metaTitle, /2026 & 2027/);

        const reinigung = VORLAGEN_CATALOG.find((v) => v.slug === "reinigungsgewerbe")!;
        assert.match(reinigung.metaTitle, /Reinigungsfirma/);
        assert.match(reinigung.metaTitle, /Gebäudereinigung/);
        assert.match(reinigung.metaTitle, /\(PDF\)/);

        const bau13b = VORLAGEN_CATALOG.find((v) => v.slug === "bauleistung-13b")!;
        assert.match(bau13b.metaTitle, /Subunternehmer/);
    });

    it("links priority quick-win tools and landing pages from homepage, /desktop, and core guides", () => {
        const home = readSource("src/components/landing/HomeLanding.tsx");
        for (const href of [
            "/tools/verpflegungsmehraufwand-rechner",
            "/tools/quittung-erstellen",
            "/tools/ust-idnr-pruefen",
            "/tools/girocode-generator",
            "/tools/e-rechnung-viewer",
            "/lexoffice-alternative",
            "/kostenlose-rechnungssoftware",
            "/desktop",
        ]) {
            assert.ok(home.includes(`href: "${href}"`) || home.includes(`href="${href}"`), `HomeLanding.tsx must link to ${href}`);
        }

        const toolsSection = readSource("src/components/landing/sections/ToolsSection.tsx");
        assert.ok(toolsSection.includes('"mehrwertsteuer-rechner"'));
        assert.ok(toolsSection.includes('"verpflegungsmehraufwand-rechner"'));
        assert.ok(toolsSection.includes('"ust-idnr-pruefen"'));

        const desktopPage = readSource("src/app/desktop/page.tsx");
        assert.match(desktopPage, /Rechnungsprogramm kostenlos downloaden: Offline Vollversion/);

        const eRechnung = readSource("src/app/e-rechnung-software/page.tsx");
        assert.ok(eRechnung.includes('href: "/tools/ust-idnr-pruefen"'));
        assert.ok(eRechnung.includes('href: "/tools/girocode-generator"'));
        assert.ok(eRechnung.includes('href: "/desktop"'));

        const rechnungSchreiben = readSource("src/app/rechnung-schreiben/page.tsx");
        assert.ok(rechnungSchreiben.includes('href: "/tools/ust-idnr-pruefen"'));
        assert.ok(rechnungSchreiben.includes('href: "/tools/girocode-generator"'));
        assert.ok(rechnungSchreiben.includes('href: "/desktop"'));

        const kostenlose = readSource("src/app/kostenlose-rechnungssoftware/page.tsx");
        assert.match(kostenlose, /Vollversion/);
        assert.match(kostenlose, /Offline/i);
        assert.match(kostenlose, /Open Source/);
        assert.match(kostenlose, /ohne Abo/i);
        assert.ok(kostenlose.includes('href: "/desktop"'));

        const lexoffice = readSource("src/app/lexoffice-alternative/page.tsx");
        assert.ok(lexoffice.includes('href: "/desktop"'));
        assert.ok(lexoffice.includes('href: "/kostenlose-rechnungssoftware"'));
    });
});
