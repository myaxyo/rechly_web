import KeywordLandingPage from "@/components/landing/KeywordLandingPage";
import { createPageMetadata } from "@/lib/seo";

const path = "/lexoffice-alternative";

export const metadata = createPageMetadata({
    title: "lexoffice Alternative kostenlos: Ohne Abo & Open Source",
    description:
        "Kostenlose lexoffice Alternative ohne Abo: Rechnungen, XRechnung/ZUGFeRD, DATEV-Export, CSV-Umzug aus Lexware Office & 100 % Offline Desktop-App (Open Source).",
    path,
    type: "article",
    keywords: [
        "lexoffice Alternative",
        "lexoffice Alternative kostenlos",
        "Lexware Office Alternative",
        "Alternative zu lexoffice",
        "Rechnungssoftware ohne Abo",
        "Open Source Rechnungssoftware",
        "Rechnungsprogramm offline",
    ],
});

export default function LexofficeAlternativePage() {
    return (
        <KeywordLandingPage
            path={path}
            eyebrow="LEXOFFICE ALTERNATIVE · OHNE ABO & OPEN SOURCE"
            title="lexoffice Alternative kostenlos: Ohne Abo, Open Source & auch offline"
            intro="Sie suchen eine echte lexoffice Alternative ohne monatliches Abo? Rechly bietet Rechnungen, Angebote, XRechnung/ZUGFeRD, DATEV-Export und einen direkten Daten-Umzug aus Lexware Office – dauerhaft kostenlos, Open Source (AGPL-3.0) und wahlweise als 100 % Offline Desktop-App."
            summary="Statt 8 bis 33 € im Monat oder starrer Funktionspakete erhalten Sie mit Rechly eine schlanke, offene Vollversion ohne Rechnungslimit – im Browser auf EU-Servern oder komplett lokal auf Windows und macOS."
            keywordPills={[
                "lexoffice Alternative kostenlos",
                "Lexware Office Alternative",
                "Rechnungssoftware ohne Abo",
                "Open Source Rechnungssoftware",
                "Offline Desktop-App",
            ]}
            sections={[
                {
                    title: "Warum Unternehmer nach einer lexoffice Alternative suchen",
                    body: [
                        "Vergleichssuchen entstehen selten aus Neugier allein. Häufig steigen die laufenden Abo-Kosten, benötigte Funktionen wie E-Rechnung oder Exporte liegen in höheren Tarifen, oder eine überladene Oberfläche bremst den täglichen Rechnungsworkflow aus.",
                        "Gerade Freelancer, Selbstständige und kleine Unternehmen brauchen keine riesige Suite, sondern einen ruhigen, GoBD-sauberen Prozess für Rechnungen, Angebote, E-Rechnungen (XRechnung & ZUGFeRD), Ausgaben und DATEV-Export.",
                    ],
                    bullets: [
                        "0 € dauerhaft – keine Testphase, kein Abo, kein Rechnungslimit",
                        "XRechnung, ZUGFeRD und DATEV-Export von Anfang an enthalten",
                        "Wahlfreiheit: Cloud-Web-App oder 100 % Offline Desktop-App für Windows & macOS",
                        "Offener Quellcode (AGPL-3.0) statt proprietärer Blackbox",
                    ],
                },
                {
                    title: "Wann Rechly als Alternative zu Lexware Office sinnvoll ist",
                    body: [
                        "Rechly passt besonders gut, wenn Sie einen fokussierten Rechnungsworkflow ohne Funktionsballast suchen und volle Kontrolle über Ihre Geschäftsdaten behalten möchten.",
                        "Durch den Open-Source-Ansatz können Sie den Quellcode nachvollziehen, die Web-App selbst hosten oder mit Rechly Desktop vollständig lokal und ohne Internetverbindung arbeiten. Optionale KI-Funktionen nutzen Ihren eigenen Anbieter oder ein lokales Ollama-Modell.",
                    ],
                    bullets: [
                        "Open Source (AGPL-3.0) statt geschlossener SaaS-Bindung",
                        "Optional lokal & offline auf dem eigenen Rechner (Rechly Desktop)",
                        "Geeignet für Freelancer, Solo-Selbstständige und kleine Unternehmen",
                        "Jederzeit vollständiger Datenexport (PDF, XML, DATEV, JSON-Backup)",
                    ],
                },
                {
                    title: "In 2 Minuten von Lexware Office (lexoffice) zu Rechly umziehen",
                    body: [
                        "Die größte Hürde beim Wechsel der Rechnungssoftware sind bestehende Stammdaten. Deshalb besitzt Rechly einen integrierten Daten-Umzugs-Assistenten speziell für Lexware Office (lexoffice), sevdesk, FastBill, Papierkram und DATEV.",
                        "Sie exportieren Ihre Kundenliste, Artikel und Rechnungen als CSV oder E-Rechnung (XRechnung / ZUGFeRD) und ziehen die Dateien per Drag & Drop in Rechly. Alle Spalten, Steuersätze, Leitweg-IDs und Kundenverknüpfungen werden automatisch erkannt.",
                    ],
                    bullets: [
                        "Automatische Spaltenerkennung für Lexware-Office-Exporte (inkl. Windows-1252-Umlaute)",
                        "Kunden, Artikel/Leistungen, Ausgangsrechnungen und Ausgaben in einem Schritt importieren",
                        "Batch-Import bestehender XRechnung- (.xml) und ZUGFeRD-Dateien (.pdf)",
                        "Jederzeit 1-Klick Komplett-Backup (.json) für den Wechsel zwischen Cloud & Desktop-App",
                    ],
                },
            ]}
            faqs={[
                {
                    question:
                        "Kann ich meine Kunden, Produkte und Rechnungen aus lexoffice importieren?",
                    answer: "Ja. Im Rechly-Dashboard finden Sie unter „Daten-Umzug & Import“ einen Assistenten für Lexware Office (lexoffice). Sie laden einfach Ihre exportierten CSV-Dateien oder ZUGFeRD-/XRechnung-Belege hoch und Rechly übernimmt Kunden, Produkte, Rechnungen und Ausgaben automatisch.",
                },
                {
                    question:
                        "Ist Rechly ein direkter 1:1-Ersatz für jede lexoffice-Nutzung?",
                    answer: "Nein. Wenn Sie eine tief integrierte Lohnbuchhaltung oder automatische Steuerberater-Direktabgabe im gleichen System brauchen, bleibt eine Buchhaltungssuite sinnvoll. Rechly ist die ideale Alternative für Rechnungen, Angebote, E-Rechnungen, Ausgaben und DATEV-Export ohne Abo.",
                },
                {
                    question:
                        "Warum ist Open Source bei einer lexoffice Alternative relevant?",
                    answer: "Open Source schafft Unabhängigkeit von Preiserhöhungen und Tarif-Sperren. Ihre Daten bleiben jederzeit vollständig exportierbar, die Software ist selbst hostbar und mit Rechly Desktop auch 100 % offline nutzbar.",
                },
                {
                    question:
                        "Für wen ist diese lexoffice Alternative gedacht?",
                    answer: "Vor allem für Freelancer, Selbstständige, Handwerker und kleine Unternehmen in Deutschland, die rechtssichere Rechnungen und E-Rechnungen erstellen wollen, ohne dauerhaft monatliche Abo-Gebühren zu zahlen.",
                },
            ]}
            clusterLinks={[
                {
                    href: "/desktop",
                    title: "Rechly Desktop (100 % offline & kostenlos)",
                    description:
                        "Rechnungsprogramm als Offline-Vollversion für Windows & macOS – ohne Cloud-Zwang und ohne Abo.",
                },
                {
                    href: "/kostenlose-rechnungssoftware",
                    title: "Kostenlose Rechnungssoftware Vollversion",
                    description:
                        "Warum eine echte Open-Source-Vollversion Testphasen und Freemium-Limits schlägt.",
                },
                {
                    href: "/sevdesk-alternative",
                    title: "sevdesk Alternative ohne Abo",
                    description:
                        "Der direkte Vergleich mit sevdesk inklusive Daten-Umzug per CSV.",
                },
                {
                    href: "/tools/ust-idnr-pruefen",
                    title: "Kostenloser USt-IdNr. Prüfer (VIES)",
                    description:
                        "Umsatzsteuer-IDs europäischer Geschäftspartner kostenlos live prüfen.",
                },
            ]}
        />
    );
}
