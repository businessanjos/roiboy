// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ACCOUNT = id(3);
async function fixture(role: string, periodStatus = "em_apuracao") {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated;CREATE ROLE service_role;CREATE ROLE anon;CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE TABLE accounts(id uuid PRIMARY KEY);
    CREATE TABLE deals(id uuid PRIMARY KEY,account_id uuid);
    CREATE TABLE users(id uuid PRIMARY KEY,auth_user_id uuid,account_id uuid,name text,role text,is_also_admin boolean DEFAULT false);
    CREATE FUNCTION get_current_user_id() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ SELECT id FROM users WHERE auth_user_id=auth.uid() $$;
    CREATE FUNCTION get_current_user_account_id() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ SELECT account_id FROM users WHERE auth_user_id=auth.uid() $$;
    CREATE FUNCTION can_manage_spiff_payments(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION can_view_pay_portfolio() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  `);
  await db.exec(readFileSync("drizzle/migrations/0132_cr_subscription_commissions.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0133_cr_commission_entry_adjustments.sql", "utf8"));
  await db.query("INSERT INTO accounts VALUES($1)", [ACCOUNT]);
  await db.query("INSERT INTO users VALUES($1,$2,$3,'TESTE QA',$4,false)", [id(1), id(2), ACCOUNT, role]);
  await db.query("INSERT INTO cr_commission_periods(account_id,recipient_key,recipient_name,month,active_clinics,rate_percent,base_cents,commission_cents,status) VALUES($1,'user:a','Ana','2026-11',2,3,500000,15000,$2)", [ACCOUNT, periodStatus]);
  await db.query(`INSERT INTO cr_commission_entries(id,account_id,charge_key,recipient_key,recipient_name,competence_month,clinic_name,payment_method,base_cents,rate_percent,commission_cents)
    VALUES($1,$3,'rykapay:m1:i1','user:a','Ana','2026-11','Clínica TESTE QA','boleto',250000,3,7500),($2,$3,'rykapay:m2:i2','user:a','Ana','2026-11','Clínica TESTE QA 2','boleto',250000,3,7500)`, [id(10), id(11), ACCOUNT]);
  await db.exec(`SET test.uid='${id(2)}'`);
  const adjust = (cents: number | null, reason: string) => db.query("SELECT cr_commission_adjust_entry($1,$2,$3)", [id(10), cents, reason]);
  const state = async () => ({
    entries: (await db.query<{ base_cents: string; commission_cents: string }>("SELECT base_cents,commission_cents FROM cr_commission_entries ORDER BY charge_key")).rows.map(r => [Number(r.base_cents), Number(r.commission_cents)]),
    period: (await db.query<{ base_cents: string; commission_cents: string }>("SELECT base_cents,commission_cents FROM cr_commission_periods")).rows.map(r => [Number(r.base_cents), Number(r.commission_cents)])[0],
    history: (await db.query<{ previous_base_cents: string; new_base_cents: string | null; reason: string; created_by_name: string }>("SELECT previous_base_cents,new_base_cents,reason,created_by_name FROM cr_commission_entry_adjustments ORDER BY created_at,id")).rows,
  });
  return { adjust, state };
}

describe("correção do valor de um lançamento de comissão", { timeout: 60_000 }, () => {
  it("administrador corrige com motivo: muda só aquele lançamento e o total do mês, e fica no histórico", async () => {
    const { adjust, state } = await fixture("admin");
    await adjust(150000, "Venda antiga: parte no Pix e parte no cartão");
    const after = await state();
    expect(after.entries).toEqual([[150000, 4500], [250000, 7500]]);
    expect(after.period).toEqual([400000, 12000]);
    expect(after.history).toEqual([{ previous_base_cents: 250000, new_base_cents: 150000, reason: "Venda antiga: parte no Pix e parte no cartão", created_by_name: "TESTE QA" }]);
    await adjust(null, "Voltar ao valor do RykaPay");
    const back = await state();
    expect(back.entries[0]).toEqual([250000, 7500]);
    expect(back.period).toEqual([500000, 15000]);
    expect(back.history).toHaveLength(2);
  });

  it("sem motivo não salva", async () => {
    const { adjust, state } = await fixture("admin");
    await expect(adjust(150000, "  ")).rejects.toThrow("motivo");
    expect((await state()).history).toEqual([]);
  });

  it("quem não é administrador não corrige, mesmo sendo gestor", async () => {
    const { adjust, state } = await fixture("gestor");
    await expect(adjust(150000, "Tentativa sem permissão")).rejects.toThrow("administradores");
    expect((await state()).entries[0]).toEqual([250000, 7500]);
  });

  it.each(["aprovada", "paga", "conciliada", "arquivado"])("mês %s não é alterado", async status => {
    const { adjust, state } = await fixture("admin", status);
    await expect(adjust(150000, "Caso antigo já fechado")).rejects.toThrow("fechado");
    const after = await state();
    expect(after.entries[0]).toEqual([250000, 7500]);
    expect(after.period).toEqual([500000, 15000]);
  });
});
