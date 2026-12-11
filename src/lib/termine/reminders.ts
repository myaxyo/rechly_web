import { Query, type Databases, type Models } from "node-appwrite";
import { DB, T, TermineStore, conflict, recordId } from "./store";
import { allDocuments } from "../server/pagination";

/** Reminders go out for confirmed appointments starting within this window. */
export const REMINDER_LEAD_HOURS = 24;
/** Bookings made shortly before the start need no reminder. */
const MIN_BOOKED_AHEAD_HOURS = 12;

interface ReminderCandidate {
    $id: string;
    $createdAt: string;
    userId: string;
    startUtc: string;
    status: string;
}

/** Appointments that should get a reminder now (pure, for tests). */
export function dueForReminder(appointments: ReminderCandidate[], nowMs: number): ReminderCandidate[] {
    const until = nowMs + REMINDER_LEAD_HOURS * 3_600_000;
    return appointments.filter((a) => {
        const start = Date.parse(a.startUtc);
        if (a.status !== "CONFIRMED" || start <= nowMs || start > until) return false;
        return start - Date.parse(a.$createdAt) >= MIN_BOOKED_AHEAD_HOURS * 3_600_000;
    });
}

/** Outbox id of the reminder; a moved appointment gets a new one. */
export const reminderJobId = (userId: string, appointmentId: string, startUtc: string) =>
    recordId(userId, `reminder:${appointmentId}:${startUtc}`);

/**
 * Queue reminder emails for all businesses. Idempotent: the deterministic
 * outbox id makes a second run for the same appointment a no-op.
 */
export async function enqueueReminders(databases: Databases, now = new Date()): Promise<number> {
    const nowIso = now.toISOString();
    const untilIso = new Date(now.getTime() + REMINDER_LEAD_HOURS * 3_600_000).toISOString();
    const rows = await allDocuments(
        (q) => databases.listDocuments<ReminderCandidate & Models.Document>(DB, T.APPOINTMENTS, q),
        [Query.equal("status", "CONFIRMED"), Query.greaterThan("startUtc", nowIso), Query.lessThanEqual("startUtc", untilIso)],
    ).catch(() => []);
    let queued = 0;
    for (const appt of dueForReminder(rows, now.getTime())) {
        try {
            await databases.createDocument(
                DB,
                T.OUTBOX,
                reminderJobId(appt.userId, appt.$id, appt.startUtc),
                {
                    userId: appt.userId,
                    kind: "booking_reminder",
                    appointmentId: appt.$id,
                    payload: JSON.stringify({ appointmentId: appt.$id, startUtc: appt.startUtc }),
                    status: "pending",
                    attempts: 0,
                },
                new TermineStore(databases, appt.userId).perms(),
            );
            queued++;
        } catch (error) {
            if (!conflict(error)) throw error;
        }
    }
    return queued;
}
