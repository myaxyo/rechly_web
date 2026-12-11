"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Check, Code2, Copy, Download, Link2, MessageCircle, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/contexts/LanguageContext";
import { get } from "@/lib/termine/client";
import { bookingLinks } from "@/lib/termine/share";

interface ServiceOption {
    $id: string;
    name: string;
    active: boolean;
    publicVisible: boolean;
}

const ALL = "__all__";

function CopyButton({
    text,
    id,
    label,
    copied,
    copiedLabel,
    onCopy,
}: {
    text: string;
    id: string;
    label: string;
    copied: string | null;
    copiedLabel: string;
    onCopy: (text: string, id: string) => void;
}) {
    return (
        <Button type="button" variant="outline" onClick={() => onCopy(text, id)}>
            {copied === id ? <Check /> : <Copy />}
            {copied === id ? copiedLabel : label}
        </Button>
    );
}

/** Everything a business needs to get its booking link in front of customers. */
export default function BookingShareCard({
    slug,
    displayName,
    published,
}: {
    slug: string;
    displayName: string;
    published: boolean;
}) {
    const { language } = useLanguage();
    const l = (de: string, en: string) => (language === "de" ? de : en);
    // Rendered only in the browser (after the settings have loaded).
    const [origin] = useState(() => (typeof window !== "undefined" ? window.location.origin : ""));
    const [services, setServices] = useState<ServiceOption[]>([]);
    const [serviceId, setServiceId] = useState(ALL);
    const [qr, setQr] = useState("");
    const [copied, setCopied] = useState<string | null>(null);

    useEffect(() => {
        get<{ services: ServiceOption[] }>("/api/termine/services")
            .then((res) => setServices(res.services.filter((s) => s.active && s.publicVisible)))
            .catch(() => setServices([]));
    }, []);

    const links = useMemo(
        () => (origin ? bookingLinks(origin, slug, serviceId === ALL ? undefined : serviceId, displayName) : null),
        [origin, slug, serviceId, displayName],
    );

    useEffect(() => {
        if (!links) return;
        QRCode.toDataURL(links.url, { width: 640, margin: 2, errorCorrectionLevel: "M" })
            .then(setQr)
            .catch(() => setQr(""));
    }, [links]);

    async function copy(text: string, key: string) {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(key);
            window.setTimeout(() => setCopied(null), 1600);
        } catch {
            toast.error(l("Kopieren nicht möglich.", "Could not copy."));
        }
    }

    if (!links) return null;
    const copyProps = { copied, onCopy: (text: string, id: string) => void copy(text, id), copiedLabel: l("Kopiert", "Copied") };

    return (
        <Card className="mb-4">
            <CardHeader>
                <CardTitle className="text-base">{l("Buchungsseite teilen", "Share your booking page")}</CardTitle>
                <CardDescription>
                    {published
                        ? l(
                              "Je öfter Kunden den Link sehen, desto mehr buchen online: auf der Website, in Google, in E-Mails und am Tresen.",
                              "The more often customers see the link, the more book online: on your website, in Google, in emails and at the counter.",
                          )
                        : l(
                              "Die Seite ist noch nicht veröffentlicht. Links und Code funktionieren, sobald sie online ist.",
                              "The page is not published yet. Links and code work once it is live.",
                          )}
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                {services.length > 1 && (
                    <div className="flex flex-col gap-1.5 sm:max-w-sm">
                        <Label htmlFor="share-service">{l("Link für", "Link for")}</Label>
                        <Select value={serviceId} onValueChange={setServiceId}>
                            <SelectTrigger id="share-service" className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value={ALL}>{l("Alle Leistungen", "All services")}</SelectItem>
                                {services.map((s) => (
                                    <SelectItem key={s.$id} value={s.$id}>{s.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                            {l("Ein Link zu einer Leistung überspringt die Auswahl.", "A link to one service skips the selection step.")}
                        </p>
                    </div>
                )}
                <Tabs defaultValue="link">
                    <TabsList className="h-auto! max-w-full flex-wrap justify-start *:flex-none">
                        <TabsTrigger value="link"><Link2 />{l("Link", "Link")}</TabsTrigger>
                        <TabsTrigger value="qr"><QrCode />{l("QR-Code", "QR code")}</TabsTrigger>
                        <TabsTrigger value="website"><Code2 />{l("Website", "Website")}</TabsTrigger>
                    </TabsList>
                    <TabsContent value="link" className="flex flex-col gap-3 pt-2">
                        <div className="flex flex-wrap gap-2">
                            <Input readOnly value={links.url} aria-label={l("Buchungslink", "Booking link")} className="min-w-64 flex-1 font-mono text-sm" />
                            <CopyButton {...copyProps} text={links.url} id="url" label={l("Kopieren", "Copy")} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button asChild variant="outline">
                                <a href={links.whatsapp} target="_blank" rel="noopener noreferrer">
                                    <MessageCircle />
                                    {l("Per WhatsApp teilen", "Share via WhatsApp")}
                                </a>
                            </Button>
                            <CopyButton {...copyProps} text={links.signature} id="signature" label={l("Text für E-Mail-Signatur", "Email signature text")} />
                        </div>
                        <p className="text-sm text-muted-foreground">
                            {l(
                                "Tipp: Im Google-Unternehmensprofil unter „Kontakt“ den Link als „Link für Terminvereinbarung“ eintragen, dann erscheint bei Google ein „Termin buchen“-Knopf.",
                                "Tip: add the link as the appointment link in your Google Business Profile to get a “Book” button on Google.",
                            )}
                        </p>
                    </TabsContent>
                    <TabsContent value="qr" className="flex flex-col items-start gap-3 pt-2">
                        {qr && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={qr} alt={l("QR-Code zur Buchungsseite", "QR code to the booking page")} className="size-44 rounded-md border bg-white p-1" />
                        )}
                        <p className="text-sm text-muted-foreground">
                            {l(
                                "Für Tresen, Schaufenster, Visitenkarte oder Rechnung: Kunden scannen und buchen direkt.",
                                "For the counter, window, business card or invoice: customers scan and book right away.",
                            )}
                        </p>
                        {qr && (
                            <Button asChild variant="outline">
                                <a href={qr} download={`buchung-${slug}${serviceId === ALL ? "" : "-leistung"}.png`}>
                                    <Download />
                                    {l("QR-Code herunterladen (PNG)", "Download QR code (PNG)")}
                                </a>
                            </Button>
                        )}
                    </TabsContent>
                    <TabsContent value="website" className="flex flex-col gap-4 pt-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="share-button">{l("Knopf „Termin buchen“", "“Book now” button")}</Label>
                            <Textarea id="share-button" readOnly rows={3} value={links.buttonHtml} className="font-mono text-xs" />
                            <div><CopyButton {...copyProps} text={links.buttonHtml} id="button" label={l("Code kopieren", "Copy code")} /></div>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="share-embed">{l("Buchung direkt in der Website (iFrame)", "Booking inside your website (iframe)")}</Label>
                            <Textarea id="share-embed" readOnly rows={3} value={links.iframeHtml} className="font-mono text-xs" />
                            <div><CopyButton {...copyProps} text={links.iframeHtml} id="iframe" label={l("Code kopieren", "Copy code")} /></div>
                            <p className="text-xs text-muted-foreground">
                                {l(
                                    "Den Code in WordPress, Wix, Jimdo oder Squarespace als HTML-Block einfügen.",
                                    "Paste the code as an HTML block in WordPress, Wix, Jimdo or Squarespace.",
                                )}
                            </p>
                        </div>
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    );
}
