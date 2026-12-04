import { describe, expect, it } from "vitest";
import { findRepeatedMoment, isBlankCxMessage, momentSendAt, pickExistingBirthday, shadowedBlankBirthdayIds } from "./cxMomentDuplicates";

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

describe("momentos repetidos na ficha", () => {
  const rec = (patch: Record<string, unknown> = {}) => ({
    id: "a", client_id: "c1", event_type: "birthday", title: "Aniversário-Roberta", event_date: "1989-10-27",
    message: "Parabéns!", send_status: "scheduled", ...patch,
  });
  it("não deixa criar um segundo aniversário na ficha, mesmo com outra data ou título", () => {
    expect(findRepeatedMoment([rec()], "c1", { event_type: "birthday", title: "test", event_date: "2019-05-15" })?.id).toBe("a");
  });
  it("o aniversário de uma ficha vinculada não bloqueia esta ficha", () => {
    expect(findRepeatedMoment([rec({ client_id: "c2" })], "c1", { event_type: "birthday", title: "x", event_date: null })).toBeNull();
  });
  it("não deixa criar dois momentos idênticos (mesmo tipo, título e data)", () => {
    const trip = rec({ id: "t", event_type: "travel", title: "Viagem a Paris", event_date: "2026-07-01" });
    expect(findRepeatedMoment([trip], "c1", { event_type: "travel", title: "  viagem a  PARIS ", event_date: "2026-07-01" })?.id).toBe("t");
    expect(findRepeatedMoment([trip], "c1", { event_type: "travel", title: "Viagem a Paris", event_date: "2027-07-01" })).toBeNull();
    expect(findRepeatedMoment([trip], "c1", { event_type: "travel", title: "Viagem a Roma", event_date: "2026-07-01" })).toBeNull();
    expect(findRepeatedMoment([trip], "c1", { event_type: "celebration", title: "Viagem a Paris", event_date: "2026-07-01" })).toBeNull();
  });
  it("editar um momento não o trata como repetido de si mesmo", () => {
    expect(findRepeatedMoment([rec()], "c1", { event_type: "birthday", title: "Aniversário-Roberta", event_date: "1989-10-27" }, "a")).toBeNull();
  });
});

describe("data do envio do momento", () => {
  const now = new Date(2026, 11, 4, 12, 0);
  it("aniversário é agendado para a próxima ocorrência, deste ano em diante", () => {
    expect(momentSendAt("1989-12-20", "09:00", true, now)).toEqual(new Date(2026, 11, 20, 9, 0));
    expect(momentSendAt("1989-10-27", "09:00", true, now)).toEqual(new Date(2027, 9, 27, 9, 0));
  });
  it("momento que não se repete é enviado na própria data", () => {
    expect(momentSendAt("2027-03-10", "14:30", false, now)).toEqual(new Date(2027, 2, 10, 14, 30));
  });
});
