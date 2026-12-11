/** Links and snippets for sharing a booking page. Pure, so they can be tested. */
export interface BookingLinks {
    url: string;
    embedUrl: string;
    whatsapp: string;
    signature: string;
    buttonHtml: string;
    iframeHtml: string;
}

const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function bookingLinks(origin: string, slug: string, serviceId: string | undefined, businessName: string): BookingLinks {
    const base = new URL(`/buchen/${encodeURIComponent(slug)}`, origin);
    if (serviceId) base.searchParams.set("service", serviceId);
    const url = base.toString();
    const embed = new URL(url);
    embed.searchParams.set("embed", "1");
    const embedUrl = embed.toString();
    const name = escapeHtml(businessName);
    return {
        url,
        embedUrl,
        whatsapp: `https://wa.me/?text=${encodeURIComponent(`Termin bei ${businessName} online buchen: ${url}`)}`,
        signature: `Termin online buchen: ${url}`,
        buttonHtml:
            `<a href="${escapeHtml(url)}" target="_blank" rel="noopener" ` +
            `style="display:inline-block;padding:12px 20px;border-radius:8px;background:#2855d9;color:#fff;font:600 15px/1.2 sans-serif;text-decoration:none">` +
            `Termin buchen</a>`,
        iframeHtml:
            `<iframe src="${escapeHtml(embedUrl)}" title="Termin bei ${name} buchen" ` +
            `style="width:100%;min-height:760px;border:0" loading="lazy"></iframe>`,
    };
}
