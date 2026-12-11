import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
    title: "Impressum",
    description:
        "Impressum, Verantwortliche und Kontaktinformationen zum Open-Source-Projekt Rechly.",
    path: "/impressum",
    // Linked in every footer, but kept out of search results.
    noIndex: true,
});

export default function ImpressumLayout({
    children,
}: Readonly<{ children: React.ReactNode }>) {
    return children;
}
