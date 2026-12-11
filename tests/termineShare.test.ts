import test from "node:test";
import assert from "node:assert/strict";
import { bookingLinks } from "../src/lib/termine/share";

test("booking links point at the page, a single service and the embed mode", () => {
    const all = bookingLinks("https://rechly.de", "studio-nord", undefined, "Studio Nord");
    assert.equal(all.url, "https://rechly.de/buchen/studio-nord");
    assert.equal(all.embedUrl, "https://rechly.de/buchen/studio-nord?embed=1");
    const one = bookingLinks("https://rechly.de", "studio-nord", "svc-1", "Studio Nord");
    assert.equal(one.url, "https://rechly.de/buchen/studio-nord?service=svc-1");
    assert.equal(one.embedUrl, "https://rechly.de/buchen/studio-nord?service=svc-1&embed=1");
});

test("snippets escape the business name and the WhatsApp text is encoded", () => {
    const links = bookingLinks("https://rechly.de", "a", undefined, 'Müller & "Söhne" <GmbH>');
    assert.match(links.iframeHtml, /title="Termin bei Müller &amp; &quot;Söhne&quot; &lt;GmbH&gt; buchen"/);
    assert.ok(links.whatsapp.startsWith("https://wa.me/?text=Termin%20bei%20M%C3%BCller"));
    assert.match(links.buttonHtml, /^<a href="https:\/\/rechly\.de\/buchen\/a"/);
});
