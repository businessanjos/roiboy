import { describe, expect, it } from "vitest";
import { addToIndex, pickBestClinic } from "../../../supabase/functions/sync-ryka-clinics/match";

const old = { id: "old", is_active: false, cnpj: "45.705.468/0001-10", created_at: "2026-09-01T12:13:18Z" };
const real = { id: "real", is_active: true, created_at: "2026-09-01T16:23:55Z" };

describe("pickBestClinic", () => {
  it("prefere a clínica ativa ao cadastro desativado, em qualquer ordem da lista", () => {
    expect(pickBestClinic([old, real])?.id).toBe("real");
    expect(pickBestClinic([real, old])?.id).toBe("real");
  });

  it("a clínica ativa vence mesmo quando só a desativada tem o documento do cliente", () => {
    expect(pickBestClinic([old, real], { clientDocs: ["45705468000110"] })?.id).toBe("real");
  });

  it("entre duas ativas fica a de acesso mais recente", () => {
    const a = { id: "a", is_active: true, last_login_at: "2026-08-01T10:00:00Z" };
    const b = { id: "b", is_active: true, last_login_at: "2026-11-27T19:51:30Z" };
    expect(pickBestClinic([a, b])?.id).toBe("b");
  });

  it("usa o último acesso informado pelo uso diário quando existe", () => {
    const a = { id: "a", is_active: true };
    const b = { id: "b", is_active: true };
    const usage: Record<string, string> = { a: "2026-11-30T10:00:00Z" };
    expect(pickBestClinic([b, a], { lastLoginOf: (c) => usage[c.id] })?.id).toBe("a");
  });

  it("sem acesso em nenhuma, o documento do cliente desempata", () => {
    const a = { id: "a", is_active: true };
    const b = { id: "b", is_active: true, cnpj: "45705468000110" };
    expect(pickBestClinic([a, b], { clientDocs: ["45.705.468/0001-10"] })?.id).toBe("b");
  });

  it("um cadastro nunca acessado achado pelo e-mail perde para a clínica em uso achada pelo telefone", () => {
    const empty = { id: "empty", is_active: true };
    const used = { id: "used", is_active: true, last_login_at: "2026-11-30T23:01:01Z" };
    const strength: Record<string, number> = { empty: 3, used: 2 };
    expect(pickBestClinic([empty, used], { strengthOf: (c) => strength[c.id] })?.id).toBe("used");
  });

  it("duas clínicas em uso: fica a achada pela chave mais forte, mesmo com acesso mais antigo", () => {
    const byEmail = { id: "e", is_active: true, last_login_at: "2026-10-01T10:00:00Z" };
    const byPhone = { id: "p", is_active: true, last_login_at: "2026-12-01T10:00:00Z" };
    const strength: Record<string, number> = { e: 3, p: 2 };
    expect(pickBestClinic([byPhone, byEmail], { strengthOf: (c) => strength[c.id] })?.id).toBe("e");
  });

  it("empate completo mantém a clínica já vinculada, mesmo que a outra tenha mais uso", () => {
    const a = { id: "a", is_active: true, last_login_at: "2026-11-26T12:32:24Z", created_at: "2026-08-05T00:00:00Z" };
    const b = { id: "b", is_active: true, last_login_at: "2026-11-26T12:32:24Z", created_at: "2026-08-06T00:00:00Z" };
    const use: Record<string, number> = { a: 579, b: 71 };
    expect(pickBestClinic([a, b], { currentClinicId: "b", activityOf: (c) => use[c.id] })?.id).toBe("b");
    expect(pickBestClinic([a, b], { activityOf: (c) => use[c.id] })?.id).toBe("a");
  });

  it("um único cadastro é devolvido como está, mesmo inativo", () => {
    expect(pickBestClinic([old])?.id).toBe("old");
    expect(pickBestClinic([])).toBeNull();
  });
});

describe("addToIndex", () => {
  it("guarda todos os cadastros da mesma chave em vez de sobrescrever", () => {
    const index = new Map<string, any[]>();
    addToIndex(index, "x@y.com", old);
    addToIndex(index, "x@y.com", real);
    addToIndex(index, null, real);
    expect(index.get("x@y.com")).toHaveLength(2);
    expect(index.size).toBe(1);
  });
});
