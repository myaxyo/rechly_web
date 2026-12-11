import ICAL from "ical.js";
import type { AppointmentRow } from "./booking";
import { addMinutesUtc } from "./time";

/** Marker in termine_tokens.appointmentId for the business calendar feed token. */
export const FEED_TOKEN_APPOINTMENT_ID = "calendar-feed";
export const FEED_TOKEN_PURPOSE = "feed";
/** Feed links stay valid until rotated or revoked. */
export const FEED_TOKEN_EXPIRES = "2099-12-31T00:00:00.000Z";
/** Window of appointments in the feed. */
export const FEED_PAST_DAYS = 30;
export const FEED_FUTURE_DAYS = 365;

type FeedAppointment = Pick<
    AppointmentRow,
    | "$id"
    | "$updatedAt"
    | "startUtc"
    | "durationMinutes"
    | "status"
    | "serviceNameSnapshot"
    | "customerName"
    | "customerEmail"
    | "customerPhone"
    | "customerNote"
>;

/** iCalendar feed of a business's appointments for calendar subscriptions. */
export function buildFeedIcs(appointments: FeedAppointment[], businessName: string, nowIso = new Date().toISOString()): string {
    const cal = new ICAL.Component(["vcalendar", [], []]);
    cal.addPropertyWithValue("version", "2.0");
    cal.addPropertyWithValue("prodid", "-//Rechly//Termine Feed//DE");
    cal.addPropertyWithValue("calscale", "GREGORIAN");
    cal.addPropertyWithValue("x-wr-calname", `Termine – ${businessName}`);
    cal.addPropertyWithValue("refresh-interval", ICAL.Duration.fromString("PT1H")).setParameter("value", "DURATION");
    cal.addPropertyWithValue("x-published-ttl", "PT1H");
    const stamp = ICAL.Time.fromJSDate(new Date(nowIso), true);
    for (const a of appointments) {
        if (!["PENDING", "CONFIRMED", "COMPLETED"].includes(a.status)) continue;
        const event = new ICAL.Component("vevent");
        event.addPropertyWithValue("uid", `${a.$id}@rechly.de`);
        event.addPropertyWithValue("dtstamp", stamp);
        event.addPropertyWithValue("dtstart", ICAL.Time.fromJSDate(new Date(a.startUtc), true));
        event.addPropertyWithValue("dtend", ICAL.Time.fromJSDate(new Date(addMinutesUtc(a.startUtc, a.durationMinutes)), true));
        const pending = a.status === "PENDING";
        event.addPropertyWithValue(
            "summary",
            `${pending ? "Anfrage: " : ""}${a.serviceNameSnapshot} – ${a.customerName}`.replace(/\r/g, ""),
        );
        const details = [
            a.customerEmail,
            a.customerPhone,
            a.customerNote ? `Anmerkung: ${a.customerNote}` : "",
            pending ? "Noch nicht bestätigt" : "",
        ].filter(Boolean);
        if (details.length) event.addPropertyWithValue("description", details.join("\n").replace(/\r/g, ""));
        event.addPropertyWithValue("status", pending ? "TENTATIVE" : "CONFIRMED");
        event.addPropertyWithValue("sequence", Math.floor(Date.parse(a.$updatedAt) / 1000));
        cal.addSubcomponent(event);
    }
    return cal.toString();
}
