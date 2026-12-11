import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HELP_GUIDES, getHelpGuide } from "../src/lib/help/guides";

const EXPECTED_PLATFORM_SLUGS = [
    "konto-zugang-und-sicherheit",
    "firma-und-einstellungen",
    "kunden-und-produkte",
    "rechnungen-im-detail",
    "angebote-und-wiederkehrende-rechnungen",
    "berichte-steuern-und-datev",
    "arbeitsbereich-und-kalender",
    "ki-in-rechly",
    "desktop-app",
    "tools-und-vorlagen",
    "selbst-hosten-und-betrieb",
    "mcp-prompt-bibliothek",
];

const MCP_TOOLS = [
    "whoami",
    "list_invoices",
    "get_invoice",
    "get_invoice_pdf",
    "list_clients",
    "list_products",
    "list_offers",
    "list_expenses",
    "get_stats",
    "create_client",
    "create_product",
    "create_invoice",
    "update_invoice_draft",
    "create_expense",
    "set_invoice_status",
];

test("help centre covers the complete platform with unique navigable guides", () => {
    const slugs = HELP_GUIDES.map((guide) => guide.slug);
    assert.equal(new Set(slugs).size, slugs.length, "guide slugs are unique");
    for (const slug of EXPECTED_PLATFORM_SLUGS) {
        assert.ok(getHelpGuide(slug), `missing guide ${slug}`);
    }

    for (const guide of HELP_GUIDES) {
        assert.ok(guide.title.trim(), `${guide.slug} has a title`);
        assert.ok(guide.description.trim(), `${guide.slug} has a description`);
        assert.ok(guide.minutes > 0, `${guide.slug} has reading time`);
        assert.ok(guide.sections.length >= 3, `${guide.slug} has substantive sections`);
        const sectionIds = guide.sections.map((section) => section.id);
        assert.equal(new Set(sectionIds).size, sectionIds.length, `${guide.slug} section ids are unique`);
        for (const related of guide.related) {
            assert.ok(getHelpGuide(related), `${guide.slug} related guide ${related} exists`);
        }
    }
});

test("help guide internal links point to real guides and anchors", () => {
    const bySlug = new Map(HELP_GUIDES.map((guide) => [guide.slug, guide]));
    for (const guide of HELP_GUIDES) {
        for (const section of guide.sections) {
            for (const link of section.links ?? []) {
                if (!link.href.startsWith("/hilfe/")) continue;
                const [path, anchor] = link.href.split("#");
                const slug = path.replace("/hilfe/", "");
                if (!slug || slug === "handbuch") continue;
                const target = bySlug.get(slug);
                assert.ok(target, `${guide.slug} links to missing guide ${link.href}`);
                if (anchor) {
                    assert.ok(
                        target.sections.some((candidate) => candidate.id === anchor),
                        `${guide.slug} links to missing anchor ${link.href}`,
                    );
                }
            }
        }
    }
});

test("dashboard makes the MCP feature discoverable without showing it when disabled", () => {
    const announcement = readFileSync("src/components/dashboard/McpAnnouncement.tsx", "utf8");
    assert.match(announcement, /isMcpEnabled\(\)/);
    assert.match(announcement, /rechly-mcp-announcement-dismissed-v1/);
    assert.match(announcement, /\/dashboard\/ai\?tab=connections/);
    assert.match(announcement, /\/hilfe\/mcp-prompt-bibliothek/);
    const dashboard = readFileSync("src/app/dashboard/page.tsx", "utf8");
    assert.match(dashboard, /<McpAnnouncement \/>/);
    const shell = readFileSync("src/components/dashboard/DashboardShellNew.tsx", "utf8");
    assert.match(shell, /key: AI_PAGE_PATH, icon: <Plug \/>, label: t\(mcpEnabled \? "aiPage\.title"/);
    const palette = readFileSync("src/components/dashboard/CommandPalette.tsx", "utf8");
    assert.match(palette, /key: "mcp-connections"/);
    assert.match(palette, /ChatGPT, Claude, Grok, Gemini/);
});

test("prompt library gives an exact starter prompt for every MCP tool", () => {
    const guide = getHelpGuide("mcp-prompt-bibliothek");
    assert.ok(guide);
    const catalogue = guide.sections.find((section) => section.id === "alle-aktionen");
    assert.ok(catalogue?.table, "catalogue table exists");
    const rows = catalogue.table.rows.map((row) => row.join(" "));
    for (const tool of MCP_TOOLS) {
        assert.ok(rows.some((row) => row.includes(tool)), `prompt catalogue covers ${tool}`);
    }
    const allText = guide.sections
        .flatMap((section) => [
            ...(section.paragraphs ?? []),
            ...(section.steps ?? []),
            ...(section.bullets ?? []),
            ...(section.table?.rows.flat() ?? []),
        ])
        .join("\n");
    assert.match(allText, /confirm|Bestätigung/i);
    assert.match(allText, /kein.*Löschwerkzeug|keine Löschwerkzeuge/i);
});
