export interface McpFaqItem {
    question: string;
    answer: string;
}

export const mcpFaqsDe: McpFaqItem[] = [
    {
        question: "Was kostet die MCP-Anbindung in Rechly?",
        answer: "Die Rechly-Anbindung selbst ist Teil der Open-Source-Software und kostet kein Rechly-Abo. Du benötigst ein Konto bei mindestens einem unterstützten KI-Anbieter. Dort können je nach deinem ChatGPT-, Claude-, Grok- oder Gemini-Tarif eigene Kosten oder Nutzungsgrenzen gelten.",
    },
    {
        question: "Muss ich eine KI in Rechly konfigurieren?",
        answer: "Nein. Für die MCP-Verbindung brauchst du keinen API-Schlüssel eines Sprachmodells in Rechly. Die Intelligenz kommt aus dem Konto deines gewählten Assistenten. Rechly stellt die geprüften Werkzeuge und deine Geschäftsdaten bereit. Die separate Rechly-KI mit eigenem Anbieter oder Ollama bleibt davon unabhängig und optional.",
    },
    {
        question: "Welche Daten erhält der KI-Anbieter?",
        answer: "Der Anbieter verarbeitet deine Chat-Eingaben und die Daten, die ein aufgerufenes Rechly-Werkzeug zurückgibt. Das können je nach Anfrage Namen, Adressen, Rechnungsbeträge, Notizen oder eine PDF sein. Rechly überträgt nicht automatisch dein gesamtes Konto, aber du solltest Anfragen eng formulieren und die Datenschutz- und Tarifbedingungen des Anbieters prüfen.",
    },
    {
        question: "Kann der Assistent Rechnungen selbstständig versenden oder löschen?",
        answer: "Nein. Es gibt keine Lösch- oder Versandwerkzeuge. Neue Rechnungen entstehen als Entwürfe. Statusänderungen wie „bezahlt“ laufen über eine Vorschau und werden erst nach deiner ausdrücklichen Bestätigung angewendet.",
    },
    {
        question: "Was passiert, wenn ich die Verbindung widerrufe?",
        answer: "Der Zugriff endet für künftige Aufrufe. Bereits erstellte Kunden, Entwürfe, Ausgaben und Statusänderungen bleiben in Rechly bestehen und können dort geprüft werden. Informationen, die der Anbieter bereits in einem Chat verarbeitet hat, verwaltest du zusätzlich über dessen Verlauf und Datenschutz-Einstellungen.",
    },
    {
        question: "Funktioniert MCP auch mit der Offline-Desktop-App?",
        answer: "Nein. Cloud-Assistenten brauchen eine öffentlich erreichbare HTTPS-Adresse. Die eigenständige Desktop-App speichert Daten lokal und bietet keine solche Adresse an. Für die MCP-Steuerung nutzt du die Web-Version oder eine erreichbare selbst gehostete Web-Installation.",
    },
    {
        question: "Warum ist das Ergebnis des Assistenten manchmal falsch?",
        answer: "Sprachmodelle können Filter falsch verstehen, Datumsgrenzen verwechseln oder aus begrenzten Listen falsche Schlüsse ziehen. Lass dir Rechnungsnummern und Einzelwerte zeigen und vergleiche wichtige Ergebnisse in Rechly. Bei Schreibaktionen prüfe Kunde, Positionen, Steuer und Betrag vor der Bestätigung.",
    },
    {
        question: "Kann ich Rechly selbst hosten und trotzdem MCP nutzen?",
        answer: "Ja. Aktiviere die MCP-Sammlungen, setze die öffentliche HTTPS-Adresse deiner Installation und die MCP-Option in der Umgebung und erstelle die Anwendung neu. Die MCP-Adresse lautet dann https://deine-domain.example/api/mcp.",
    },
];

export const mcpFaqsEn: McpFaqItem[] = [
    {
        question: "What does the MCP connection in Rechly cost?",
        answer: "The Rechly connection itself is part of the open-source software and requires no Rechly subscription. You need an account with at least one supported AI provider, whose own pricing or usage limits may apply depending on your ChatGPT, Claude, Grok or Gemini plan.",
    },
    {
        question: "Do I need to configure AI inside Rechly?",
        answer: "No. You do not need a language-model API key in Rechly for MCP. The intelligence comes from your chosen assistant account, while Rechly provides the checked tools and your business data. Rechly's separate built-in AI, with your own provider or Ollama, remains independent and optional.",
    },
    {
        question: "What data does the AI provider receive?",
        answer: "The provider processes your chat inputs and the data returned by each Rechly tool you invoke. Depending on the request, that can include names, addresses, amounts, notes or a PDF. Rechly does not automatically send your entire account, but phrase requests narrowly and review the provider's privacy and plan terms.",
    },
    {
        question: "Can the assistant send or delete invoices by itself?",
        answer: "No. There are no delete or email-sending tools. New invoices are created as drafts. Status changes show a preview first and are applied only after your explicit confirmation.",
    },
    {
        question: "What happens if I revoke access?",
        answer: "Future tool calls stop. Clients, drafts, expenses and status changes already created remain in Rechly for you to review. Information already processed in a chat is managed through that provider's history and privacy controls.",
    },
    {
        question: "Does MCP work with the offline desktop app?",
        answer: "No. Cloud assistants need a publicly reachable HTTPS address. The standalone desktop app stores data locally and does not expose one. Use the web version or an accessible self-hosted web installation for MCP.",
    },
    {
        question: "Why can the assistant's answer still be wrong?",
        answer: "Language models can misread filters, mix up date boundaries or draw wrong conclusions from limited lists. Ask for the invoice numbers behind a total and compare important results in Rechly. Before confirming a change, check the client, line items, tax and amount.",
    },
    {
        question: "Can I self-host Rechly and still use MCP?",
        answer: "Yes. Install the MCP collections, set your installation's public HTTPS origin and the MCP environment option, then rebuild. Its MCP address is https://your-domain.example/api/mcp.",
    },
];
