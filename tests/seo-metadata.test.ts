import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { getToolBySlug } from "../src/lib/tools/catalog";

const ROOT = path.resolve(__dirname, "..");

function readSource(relativePath: string): string {
    return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

describe("GSC quick-win SEO metadata & internal links", () => {
    const prioritySlugs = [
        "quittung-erstellen",
        "verpflegungsmehraufwand-rechner",
        "ust-idnr-pruefen",
        "girocode-generator",
        "e-rechnung-viewer",
    ];

    it("keeps priority tool titles and meta descriptions within SERP length bounds and untruncated", () => {
        for (const slug of prioritySlugs) {
            const tool = getToolBySlug(slug);
            assert.ok(tool, `Expected tool ${slug} in catalog`);
            assert.ok(
                tool.metaTitle.length >= 30 && tool.metaTitle.length <= 62,
                `${slug} metaTitle length (${tool.metaTitle.length}) should be 30–62 chars: ${tool.metaTitle}`,
            );
            assert.ok(
                tool.metaDescription.length >= 100 && tool.metaDescription.length <= 165,
                `${slug} metaDescription length (${tool.metaDescription.length}) should be 100–165 chars: ${tool.metaDescription}`,
            );
            assert.ok(
                !/(?:inkl\.|\.\.\.|…)$/.test(tool.metaDescription.trim()),
                `${slug} metaDescription must not end truncated: ${tool.metaDescription}`,
            );
        }
    });

    it("surfaces high-intent copy, source clarity, and FAQs on the top GSC tool pages", () => {
        const quittung = getToolBySlug("quittung-erstellen")!;
        assert.match(quittung.metaTitle, /Quittung online/i);
        assert.match(quittung.metaTitle, /PDF/i);
        assert.match(quittung.metaDescription, /ohne Anmeldung/i);
        assert.match(quittung.metaDescription, /PDF/i);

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

        const giro = getToolBySlug("girocode-generator")!;
        assert.match(giro.metaTitle, /GiroCode/i);
        assert.match(giro.metaTitle, /Rechnung/i);

        const viewer = getToolBySlug("e-rechnung-viewer")!;
        assert.match(viewer.metaTitle, /E-Rechnung/i);
        assert.match(viewer.metaTitle, /XRechnung/i);
        assert.match(viewer.metaTitle, /Viewer/i);
    });

    it("links priority quick-win tools and landing pages from homepage and core guides", () => {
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
