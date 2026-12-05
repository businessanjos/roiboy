import type { PGlite } from "@electric-sql/pglite";

type Result = { data: any; error: { message: string } | null; count?: number | null };

/**
 * Cliente mínimo no formato do supabase-js sobre um banco em memória, para os
 * testes rodarem os handlers reais do MCP com RLS de verdade.
 */
export function pgliteSupabase(db: PGlite) {
  class Query implements PromiseLike<Result> {
    private where: string[] = [];
    private params: unknown[] = [];
    private orders: string[] = [];
    private lim: number | undefined;
    private off = 0;
    private countMode: string | undefined;
    private head = false;
    constructor(private table: string) {}
    private p(value: unknown) {
      this.params.push(value);
      return `$${this.params.length}`;
    }
    private cmp(col: string, op: string, value: unknown) {
      this.where.push(`"${col}" ${op} ${this.p(value)}`);
      return this;
    }
    select(_cols?: string, opts?: { count?: string; head?: boolean }) {
      this.countMode = opts?.count;
      this.head = !!opts?.head;
      return this;
    }
    eq(col: string, value: unknown) { return this.cmp(col, "=", value); }
    gte(col: string, value: unknown) { return this.cmp(col, ">=", value); }
    lte(col: string, value: unknown) { return this.cmp(col, "<=", value); }
    lt(col: string, value: unknown) { return this.cmp(col, "<", value); }
    ilike(col: string, value: unknown) { return this.cmp(col, "ILIKE", value); }
    is(col: string, value: unknown) {
      if (value !== null) throw new Error("is() só com null neste teste");
      this.where.push(`"${col}" IS NULL`);
      return this;
    }
    in(col: string, values: unknown[]) {
      this.where.push(`"${col}"::text = ANY(${this.p(values.map(String))}::text[])`);
      return this;
    }
    not(col: string, op: string, value: string) {
      if (op !== "in") throw new Error(`not(${op}) não suportado neste teste`);
      const values = value.replace(/^\(|\)$/g, "").split(",").map((v) => v.replace(/^"|"$/g, ""));
      this.where.push(`"${col}"::text <> ALL(${this.p(values)}::text[])`);
      return this;
    }
    or(expr: string) {
      const parts = expr.split(",").map((part) => {
        const [col, op, ...rest] = part.split(".");
        if (op !== "ilike") throw new Error(`or(${op}) não suportado neste teste`);
        return `"${col}" ILIKE ${this.p(rest.join("."))}`;
      });
      this.where.push(`(${parts.join(" OR ")})`);
      return this;
    }
    order(col: string, opts: { ascending?: boolean; nullsFirst?: boolean } = {}) {
      const asc = opts.ascending !== false;
      const nullsFirst = opts.nullsFirst ?? !asc;
      this.orders.push(`"${col}" ${asc ? "ASC" : "DESC"} NULLS ${nullsFirst ? "FIRST" : "LAST"}`);
      return this;
    }
    limit(n: number) { this.lim = n; return this; }
    range(a: number, b: number) { this.off = a; this.lim = b - a + 1; return this; }
    private async run(): Promise<Result> {
      try {
        const where = this.where.length ? `WHERE ${this.where.join(" AND ")}` : "";
        let count: number | null = null;
        if (this.countMode) {
          const r = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${this.table}" ${where}`, this.params);
          count = r.rows[0].n;
        }
        if (this.head) return { data: null, error: null, count };
        const order = this.orders.length ? `ORDER BY ${this.orders.join(", ")}` : "";
        const limit = this.lim === undefined ? "" : `LIMIT ${this.lim} OFFSET ${this.off}`;
        const r = await db.query(`SELECT * FROM "${this.table}" ${where} ${order} ${limit}`, this.params);
        return { data: r.rows, error: null, count };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message }, count: null };
      }
    }
    then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
      return this.run().then(ok, fail);
    }
  }
  return {
    from: (table: string) => new Query(table),
    rpc: async (fn: string, args: Record<string, unknown> = {}): Promise<Result> => {
      try {
        const keys = Object.keys(args);
        const call = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
        const r = await db.query<{ r: unknown }>(`SELECT public.${fn}(${call}) AS r`, keys.map((k) => args[k]));
        return { data: r.rows[0]?.r ?? null, error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message } };
      }
    },
  };
}
