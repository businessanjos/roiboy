import { describe, expect, it } from "vitest";
import { isBlankCxMessage, pickExistingBirthday, shadowedBlankBirthdayIds } from "./cxMomentDuplicates";

const moment = (patch: Record<string, unknown> = {}) => ({
  id: "blank", client_id: "c1", event_type: "birthday", event_date: "1987-12-15",
  message: "-", send_status: "pending", scheduled_send_at: null, image_url: null, ...patch,
}) as Parameters<typeof shadowedBlankBirthdayIds>[0][number];
const official = (patch: Record<string, unknown> = {}) =>
  moment({ id: "official", event_date: "2026-12-15", message: "Prezada, Evellyne! Feliz aniversário", send_status: "scheduled", scheduled_send_at: "2026-12-15T11:00:00Z", ...patch });

describe("CX birthday duplicates", () => {
  it("treats '-' and empty text as no message", () => {
    expect(isBlankCxMessage("-")).toBe(true);
    expect(isBlankCxMessage(null)).toBe(true);
    expect(isBlankCxMessage("Feliz aniversário")).toBe(false);
  });
  it("hides the blank pending birthday when the same day is already scheduled with a message", () => {
    expect([...shadowedBlankBirthdayIds([moment(), official()])]).toEqual(["blank"]);
  });
  it("keeps the blank birthday visible when nothing official exists, or the official one is not scheduled", () => {
    expect(shadowedBlankBirthdayIds([moment()]).size).toBe(0);
    expect(shadowedBlankBirthdayIds([moment(), official({ send_status: "cancelled" })]).size).toBe(0);
    expect(shadowedBlankBirthdayIds([moment(), official({ client_id: "c2" })]).size).toBe(0);
  });
  it("keeps another person's birthday on the same record (different day)", () => {
    expect(shadowedBlankBirthdayIds([moment({ event_date: "1987-11-17" }), official({ event_date: "2026-08-18" })]).size).toBe(0);
  });
  it("never hides an entry that has a message, a photo or a send date", () => {
    expect(shadowedBlankBirthdayIds([moment({ message: "Parabéns!" }), official()]).size).toBe(0);
    expect(shadowedBlankBirthdayIds([moment({ image_url: "x.png" }), official()]).size).toBe(0);
    expect(shadowedBlankBirthdayIds([moment({ send_status: "scheduled", scheduled_send_at: "2026-12-15T03:00:00Z" }), official()]).size).toBe(0);
  });
  it("finds the birthday already on the record, ignoring linked records and other moments", () => {
    const events = [
      { id: "a", client_id: "linked", event_type: "birthday", message: "Parabéns", send_status: "scheduled" },
      { id: "b", client_id: "c1", event_type: "achievement", message: "Parabéns", send_status: "pending" },
      { id: "c", client_id: "c1", event_type: "birthday", message: "-", send_status: "pending" },
      { id: "d", client_id: "c1", event_type: "birthday", message: "Feliz aniversário", send_status: "scheduled" },
    ];
    expect(pickExistingBirthday(events, "c1")?.id).toBe("d");
    expect(pickExistingBirthday(events.slice(0, 2), "c1")).toBeNull();
  });
});
