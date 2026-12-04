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

interface DraftMoment {
  event_type: string;
  title: string;
  event_date: string | null;
}

const sameText = (a: string, b: string) => {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  return norm(a) === norm(b);
};

/**
 * The moment on this client's own record that makes the draft a repeat, or null.
 * A record holds one birthday, so a new birthday always repeats the existing one;
 * any other moment repeats only when type, title and date are all the same.
 * `ignoreId` is the moment being edited: it never repeats itself, and editing a
 * birthday that already exists is never blocked by the one-birthday rule.
 */
export function findRepeatedMoment<T extends RecordMoment & { id: string; title: string; event_date: string | null }>(
  events: T[], clientId: string, draft: DraftMoment, ignoreId?: string | null,
): T | null {
  if (!ignoreId && draft.event_type === "birthday") {
    const birthday = pickExistingBirthday(events, clientId);
    if (birthday) return birthday;
  }
  return (
    events.find(
      (e) =>
        e.id !== ignoreId &&
        e.client_id === clientId &&
        e.event_type === draft.event_type &&
        sameText(e.title, draft.title) &&
        (e.event_date || "").slice(0, 10) === (draft.event_date || "").slice(0, 10),
    ) || null
  );
}

/**
 * When a moment is sent: a yearly date (birthday or recurring) goes out on its next
 * occurrence from today on, never in the year stored in the date (a birth year).
 */
export function momentSendAt(date: string, time: string, yearly: boolean, now: Date = new Date()): Date {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  const send = new Date(year, month - 1, day, hours || 0, minutes || 0);
  if (!yearly) return send;
  send.setFullYear(now.getFullYear());
  if (send < now) send.setFullYear(now.getFullYear() + 1);
  return send;
}
