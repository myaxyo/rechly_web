import test from "node:test";
import assert from "node:assert/strict";
import ICAL from "ical.js";
import { buildFeedIcs } from "../src/lib/termine/feed";

const appt = (id: string, status: string, extra = {}) => ({
    $id: id,
    $updatedAt: "2026-12-01T10:00:00.000Z",
    startUtc: "2026-12-14T09:00:00.000Z",
    durationMinutes: 60,
    status,
    serviceNameSnapshot: "Erstberatung",
    customerName: "Erika Mustermann",
    customerEmail: "erika@example.de",
    ...extra,
});

test("the feed lists active appointments with customer details and skips cancelled ones", () => {
    const ics = buildFeedIcs(
        [
            appt("a1", "CONFIRMED", { customerPhone: "+49 40 1" }),
            appt("a2", "PENDING"),
            appt("a3", "CANCELLED_BY_CUSTOMER"),
            appt("a4", "COMPLETED"),
        ] as never,
        "Studio Nord",
        "2026-12-11T00:00:00.000Z",
    );
    const cal = new ICAL.Component(ICAL.parse(ics));
    assert.equal(cal.getFirstPropertyValue("x-wr-calname"), "Termine – Studio Nord");
    const events = cal.getAllSubcomponents("vevent").map((e) => new ICAL.Event(e));
    assert.deepEqual(events.map((e) => e.uid), ["a1@rechly.de", "a2@rechly.de", "a4@rechly.de"]);
    assert.equal(events[0].summary, "Erstberatung – Erika Mustermann");
    assert.match(events[0].description, /\+49 40 1/);
    assert.equal(events[1].summary, "Anfrage: Erstberatung – Erika Mustermann");
    assert.equal(events[0].endDate.toJSDate().toISOString(), "2026-12-14T10:00:00.000Z");
});
