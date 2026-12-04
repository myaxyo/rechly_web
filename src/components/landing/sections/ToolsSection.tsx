"use client";

import React from "react";
import Link from "next/link";
import { LayoutGrid, ArrowRight, CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TOOLS_CATALOG } from "@/lib/tools/catalog";


export default function ToolsSection() {
    // Select top 9 high-demand tools & generators for the homepage showcase
    const featuredToolIds = [
        "verpflegungsmehraufwand-rechner",
        "quittung-erstellen",
        "ust-idnr-pruefen",
        "e-rechnung-viewer",
        "girocode-generator",
        "rechnungsgenerator",
        "angebotsgenerator",
        "mahnung-generator",
        "kleinunternehmer-rechner",
    ];

    const featuredTools = featuredToolIds
        .map((id) => TOOLS_CATALOG.find((t) => t.id === id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

    return (
        <section
            style={{
                padding: "80px 24px",
                background: "#f8fafc",
                borderTop: "1px solid #e2e8f0",
                borderBottom: "1px solid #e2e8f0" }}
        >
            <div style={{ maxWidth: 1040, margin: "0 auto" }}>
                {/* Header */}
                <div style={{ textAlign: "center", marginBottom: 48 }}>
                    <div
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                            background: "#e0f2fe",
                            color: "#0369a1",
                            padding: "6px 14px",
                            borderRadius: 20,
                            fontWeight: 700,
                            fontSize: 13,
                            marginBottom: 16 }}
                    >
                        <LayoutGrid size={14} />
                        KOSTENLOSE BUSINESS-SUPERAPP
                    </div>

                    <h2
                        style={{
                            fontSize: "clamp(26px, 4vw, 36px)",
                            fontWeight: 900,
                            color: "#0f172a",
                            margin: "0 0 16px 0",
                            letterSpacing: "-0.02em" }}
                    >
                        Praktische Werkzeuge für dein tägliches Geschäft
                    </h2>

                    <p
                        style={{
                            fontSize: "clamp(15px, 2vw, 17px)",
                            color: "#64748b",
                            maxWidth: 680,
                            margin: "0 auto 20px auto",
                            lineHeight: 1.6 }}
                    >
                        Keine Registrierung erforderlich. 100% kostenlos und datensicher im Browser berechnet.
                    </p>

                    <div
                        style={{
                            display: "flex",
                            justifyContent: "center",
                            gap: 20,
                            fontSize: 13,
                            color: "#059669",
                            fontWeight: 600,
                            flexWrap: "wrap" }}
                    >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <CheckCircle2 size={14} /> Sofort startklar
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <CheckCircle2 size={14} /> Keine Kreditkarte
                        </span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <CheckCircle2 size={14} /> DSGVO-konform
                        </span>
                    </div>
                </div>

                {/* 6 Grid Cards */}
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                        gap: 24,
                        marginBottom: 40 }}
                >
                    {featuredTools.map((tool) => (
                        <Link
                            key={tool.id}
                            href={tool.path}
                            style={{ textDecoration: "none", color: "inherit" }}
                        >
                            <Card
                                className="h-full transition-shadow hover:shadow-md"
                                style={{
                                    height: "100%",
                                    borderRadius: 14,
                                    border: "1px solid #e2e8f0",
                                    boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "space-between" }}
                            >
                                <CardContent
                                    style={{
                                        padding: 24,
                                        height: "100%",
                                        display: "flex",
                                        flexDirection: "column",
                                        justifyContent: "space-between" }}
                                >
                                <div>
                                    <div
                                        style={{
                                            display: "flex",
                                            justifyContent: "space-between",
                                            alignItems: "center",
                                            marginBottom: 12 }}
                                    >
                                        <span style={{ fontSize: 12, fontWeight: 700, color: "#2855d9", background: "#eff6ff", padding: "2px 8px", borderRadius: 8 }}>
                                            {tool.category}
                                        </span>
                                        {tool.badge && (
                                            <Badge variant="secondary" className="bg-cyan-100 text-cyan-800 border-cyan-200" style={{ fontWeight: 700, borderRadius: 8, margin: 0 }}>
                                                {tool.badge}
                                            </Badge>
                                        )}
                                    </div>

                                    <h3 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 8px 0", color: "#0f172a" }}>
                                        {tool.shortTitle}
                                    </h3>

                                    <p style={{ fontSize: 14, color: "#64748b", margin: 0, lineHeight: 1.5 }}>
                                        {tool.description}
                                    </p>
                                </div>

                                <div
                                    style={{
                                        marginTop: 18,
                                        paddingTop: 12,
                                        borderTop: "1px solid #f1f5f9",
                                        display: "flex",
                                        justifyContent: "flex-end",
                                        alignItems: "center",
                                        color: "#2855d9",
                                        fontWeight: 700,
                                        fontSize: 13,
                                        gap: 4 }}
                                >
                                    Kostenlos nutzen <ArrowRight size={11} />
                                </div>
                                </CardContent>
                            </Card>
                        </Link>
                    ))}
                </div>

                {/* View All Tools, Vorlagen & Lexikon CTA Buttons */}
                <div style={{ display: "flex", justifyContent: "center", gap: 14, flexWrap: "wrap" }}>
                    <Button
                        asChild
                        size="lg"
                        style={{
                            background: "#2855d9",
                            height: 48,
                            padding: "0 28px",
                            fontSize: 15,
                            fontWeight: 700,
                            borderRadius: 8,
                            boxShadow: "0 4px 14px rgba(37,99,235,0.3)" }}
                    >
                        <Link href="/tools">
                            <LayoutGrid size={16} />
                            Alle {TOOLS_CATALOG.length} kostenlosen Tools & Rechner ansehen
                        </Link>
                    </Button>
                    <Button
                        asChild
                        variant="outline"
                        size="lg"
                        style={{
                            height: 48,
                            padding: "0 22px",
                            fontSize: 14,
                            fontWeight: 700,
                            borderRadius: 8 }}
                    >
                        <Link href="/vorlagen">
                            14 Branchen-Rechnungsvorlagen
                        </Link>
                    </Button>
                    <Button
                        asChild
                        variant="outline"
                        size="lg"
                        style={{
                            height: 48,
                            padding: "0 22px",
                            fontSize: 14,
                            fontWeight: 700,
                            borderRadius: 8 }}
                    >
                        <Link href="/lexikon">
                            Steuer- & Rechnungs-Lexikon
                        </Link>
                    </Button>
                </div>
            </div>
        </section>
    );
}
