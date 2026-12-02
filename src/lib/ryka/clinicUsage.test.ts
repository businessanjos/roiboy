import { describe, it, expect } from "vitest";
import { hasRecentActivity } from "../../../supabase/functions/sync-ryka-clinics/activity";
import { clinicUsageLevel, inUseByActivity, lastUseAt, formatLastAccess, matchesClinicUsageFilter, usageBucket, usageScore, usageScoreBreakdown, usesClinicRyka } from "./clinicUsage";
const now = Date.parse("2026-11-10T12:00:00Z");
const ago = (d: number) => new Date(now - d * 86_400_000).toISOString();
describe("uso das clínicas Ryka", () => {
  it("sem acesso liberado", () => expect(usageBucket({ hasAccess: false, lastLoginAt: null }, now)).toBe("sem_acesso"));
  it("liberada e nunca entrou", () => expect(usageBucket({ hasAccess: true, lastLoginAt: null }, now)).toBe("nunca"));
  it("login há 7 dias conta como ativa na semana", () => expect(usageBucket({ hasAccess: true, lastLoginAt: ago(7) }, now)).toBe("ativa_7d"));
  it("login há 31 dias é parada", () => expect(usageBucket({ hasAccess: true, lastLoginAt: ago(31) }, now)).toBe("parada_30d"));
  it("pontuação máxima 100", () => expect(usageScore({ hasAccess: true, lastLoginAt: ago(0), activeUsers30d: 9, leads30d: 99, appointments30d: 50, hasActionPlan: true, modulesCount: 4 }, now)).toBe(100));
  it("sem acesso pontua zero", () => expect(usageScore({ hasAccess: false, lastLoginAt: ago(0) }, now)).toBe(0));
  it("sem módulos e sem plano perde 25 pontos", () => expect(usageScore({ hasAccess: true, lastLoginAt: ago(0), activeUsers30d: 9, leads30d: 99, appointments30d: 50 }, now)).toBe(75));
  it("equipe parcial: 2 de 4 ativos vale 9 pontos", () => expect(usageScoreBreakdown({ hasAccess: true, lastLoginAt: null, activeUsers30d: 2, usersTotal: 4 }, now).equipe).toBe(9));
});

describe("uso do Clínica Ryka pelo último acesso", () => {
  const at = (d: number | null) => ({ hasAccess: true, lastLoginAt: d === null ? null : ago(d) });
  it("amarelo a partir de 15 dias e vermelho com mais de 1 mês sem acesso", () => {
    expect(clinicUsageLevel(at(14), now)).toBe("em_uso");
    expect(clinicUsageLevel(at(15), now)).toBe("atencao");
    expect(clinicUsageLevel(at(30), now)).toBe("atencao");
    expect(clinicUsageLevel(at(31), now)).toBe("parada");
  });
  it("quem nunca acessou fica como sem uso, e sem liberação como sem acesso", () => {
    expect(clinicUsageLevel(at(null), now)).toBe("sem_uso");
    expect(clinicUsageLevel({ hasAccess: false, lastLoginAt: ago(1) }, now)).toBe("sem_acesso");
    expect(clinicUsageLevel(undefined, now)).toBe("sem_acesso");
  });
  it("mais de 1 mês sem acesso deixa de contar como quem usa", () => {
    expect(usesClinicRyka(at(30), now)).toBe(true);
    expect(usesClinicRyka(at(31), now)).toBe(false);
    expect(usesClinicRyka(at(null), now)).toBe(false);
    expect(usesClinicRyka(undefined, now)).toBe(false);
  });
  it("filtros de uso: em uso, mais de 1 semana, mais de 1 mês e sem uso", () => {
    const pick = (d: number | null) => (["using", "week", "month", "never", "all"] as const).filter(f => matchesClinicUsageFilter(at(d), f, now));
    expect(pick(3)).toEqual(["using", "all"]);
    expect(pick(8)).toEqual(["using", "week", "all"]);
    expect(pick(31)).toEqual(["week", "month", "all"]);
    expect(pick(null)).toEqual(["never", "all"]);
    expect(matchesClinicUsageFilter(undefined, "never", now)).toBe(true);
  });
  it("mostra o último acesso exato no horário de Brasília", () => {
    expect(formatLastAccess("2026-11-28T17:32:00Z")).toBe("28/11/2026 às 14:32");
    expect(formatLastAccess(null)).toBeNull();
  });
});

describe("uso do Clínica Ryka pela movimentação, sem novo login", () => {
  const quiet = { hasAccess: true, lastLoginAt: ago(71) };
  it("agenda ou leads nos últimos 30 dias contam como em uso mesmo com login antigo", () => {
    const active = { ...quiet, activeAt: ago(0) };
    expect(clinicUsageLevel(quiet, now)).toBe("parada");
    expect(clinicUsageLevel(active, now)).toBe("em_uso");
    expect(usesClinicRyka(active, now)).toBe(true);
    expect(matchesClinicUsageFilter(active, "using", now)).toBe(true);
    expect(matchesClinicUsageFilter(active, "month", now)).toBe(false);
    expect(inUseByActivity(active, now)).toBe(true);
  });
  it("movimentação sem nenhum login registrado também conta", () => {
    expect(clinicUsageLevel({ hasAccess: true, lastLoginAt: null, activeAt: ago(1) }, now)).toBe("em_uso");
    expect(matchesClinicUsageFilter({ hasAccess: true, lastLoginAt: null, activeAt: ago(1) }, "never", now)).toBe(false);
  });
  it("sem movimentação continua valendo só o último acesso", () => {
    expect(clinicUsageLevel({ ...quiet, activeAt: null }, now)).toBe("parada");
    expect(lastUseAt({ lastLoginAt: ago(3), activeAt: ago(10) })).toBe(ago(3));
    expect(inUseByActivity({ lastLoginAt: ago(3), activeAt: ago(0) }, now)).toBe(false);
  });
  it("sem liberação não vira uso por movimentação", () => expect(clinicUsageLevel({ hasAccess: false, lastLoginAt: null, activeAt: ago(0) }, now)).toBe("sem_acesso"));
  it("painel de uso: login parado com agenda ativa sai de parada", () => {
    expect(usageBucket({ hasAccess: true, lastLoginAt: ago(71), appointments30d: 66 }, now)).toBe("ativa_30d");
    expect(usageBucket({ hasAccess: true, lastLoginAt: ago(71), appointments30d: 0, leads30d: 0 }, now)).toBe("parada_30d");
  });
  it("a sincronização reconhece agenda, consultas, leads ou pessoas ativas", () => {
    expect(hasRecentActivity({ appointments_30d: 66, leads_30d: 1, active_users_30d: 0 })).toBe(true);
    expect(hasRecentActivity({ leads_30d: 2 })).toBe(true);
    expect(hasRecentActivity({ appointments_30d: 0, leads_30d: 0, consultations_30d: 0, active_users_30d: 0 })).toBe(false);
    expect(hasRecentActivity(null)).toBe(false);
  });
});
