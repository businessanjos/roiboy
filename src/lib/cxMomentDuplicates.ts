/** Same emptiness rule the moment form applies before it allows an automatic send. */
export const isBlankCxMessage = (message: string | null | undefined) =>
  (message || "").replace(/[\s\-.^_*~—]/g, "").length < 3;

const monthDay = (date: string | null | undefined) => (date || "").slice(5, 10);

interface QueueMoment {
  id: string;
  client_id: string;
  event_type: string;
  event_date: string | null;
  message: string | null;
  send_status: string | null;
  scheduled_send_at: string | null;
  image_url?: string | null;
}

/**
 * Pending birthdays with no message that only repeat a birthday the same client
 * already has scheduled with its message on the same day and month.
 * A different day is another person on the same record, so it stays visible.
 */
export function shadowedBlankBirthdayIds(rows: QueueMoment[]): Set<string> {
  const official = new Map<string, Set<string>>();
  for (const r of rows) {
    if (r.event_type !== "birthday" || r.send_status !== "scheduled" || !r.scheduled_send_at || isBlankCxMessage(r.message)) continue;
    if (!official.has(r.client_id)) official.set(r.client_id, new Set());
    official.get(r.client_id)!.add(monthDay(r.event_date));
  }
  const hidden = new Set<string>();
  for (const r of rows) {
    if (r.event_type !== "birthday" || r.send_status !== "pending" || r.scheduled_send_at || r.image_url || !isBlankCxMessage(r.message)) continue;
    const days = official.get(r.client_id);
    if (!days) continue;
    const day = monthDay(r.event_date);
    if (!day || days.has(day)) hidden.add(r.id);
  }
  return hidden;
}

interface RecordMoment {
  client_id: string;
  event_type: string;
  message: string | null;
  send_status: string | null;
}

/** The birthday already on this client's own record (linked records are ignored), best candidate to edit first. */
export function pickExistingBirthday<T extends RecordMoment>(events: T[], clientId: string): T | null {
  const own = events.filter((e) => e.client_id === clientId && e.event_type === "birthday");
  return (
    own.find((e) => e.send_status === "scheduled" && !isBlankCxMessage(e.message)) ||
    own.find((e) => !isBlankCxMessage(e.message)) ||
    own[0] ||
    null
  );
}
