import { describe, expect, it } from "vitest";
import { csConversationActivity, latestCheckpointInteraction } from "./checkpointActivity";
import { getCheckpointState } from "./checkins";
import { vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

describe("atividade dos Checkpoints somente de CS", () => {
  const cs = "2026-11-05T15:00:00Z";
  const sales = "2026-11-24T15:00:00Z";
  it("contato comercial de 24/11 não retira dos vencidos quem teve contato CS em 05/11", () => {
    const activity = csConversationActivity([
      { client_id: "qa-client", sector_id: "operacoes", last_message_at: cs },
      { client_id: "qa-client", sector_id: "vendas", last_message_at: sales },
    ]);
    const reference = latestCheckpointInteraction(cs, activity.get("qa-client"));
    expect(reference).toBe(cs);
    expect(getCheckpointState(reference, new Date("2026-12-02T19:23:00Z")).status).toBe("vencido");
  });
  it("contato novo de CS coloca em dia tanto ficha quanto painel", () => {
    const today = "2026-12-02T19:05:00Z";
    const activity = csConversationActivity([
      { client_id: "qa-client", sector_id: "operacoes", last_message_at: cs },
      { client_id: "qa-client", sector_id: "operacoes", last_message_at: today },
    ]);
    const reference = latestCheckpointInteraction(cs, activity.get("qa-client"));
    expect(reference).toBe(today);
    expect(getCheckpointState(reference, new Date("2026-12-02T19:23:00Z")).status).toBe("em_dia");
  });
  it("mantém contatos registrados e resumos de CS como referência", () => {
    expect(latestCheckpointInteraction(cs, "2026-11-28T12:00:00Z", null)).toBe("2026-11-28T12:00:00Z");
    expect(latestCheckpointInteraction(null, undefined)).toBeNull();
  });
  it("preserva grupos de atendimento vinculados sem incluir grupos comerciais ou comunitários", () => {
    const activity = csConversationActivity([
      { id: "cs-group", is_group: true, client_id: null, sector_id: "operacoes", last_message_at: cs },
      { id: "sales-group", is_group: true, client_id: null, sector_id: "vendas", last_message_at: sales },
      { id: "community", is_group: true, client_id: null, sector_id: "operacoes", last_message_at: sales },
    ], [
      { conversation_id: "cs-group", client_id: "qa-client", source: "auto" },
      { conversation_id: "sales-group", client_id: "qa-client", source: "manual" },
      ...Array.from({ length: 6 }, (_, i) => ({ conversation_id: "community", client_id: `qa-${i}`, source: "auto" })),
    ]);
    expect(activity.get("qa-client")).toBe(cs);
    expect(activity.has("qa-0")).toBe(false);
  });
});