import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Plus, Search } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { PortfolioClinic } from "@/lib/sales/payPortfolio";
import type { CommissionAssignmentRow, CommissionSellerRow } from "@/hooks/useCrCommissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

const OWN = "__own__";

/** Nomes criados só para pagamento de comissão e o vínculo das vendas a eles. O negócio e o painel não mudam. */
export function CommissionRecipientsDialog({ open, onOpenChange, clinics, sellers, assignments, saveSeller, assign }: {
  open: boolean; onOpenChange: (open: boolean) => void; clinics: PortfolioClinic[];
  sellers: CommissionSellerRow[]; assignments: CommissionAssignmentRow[];
  saveSeller: UseMutationResult<void, Error, { id?: string; name: string; contact?: string | null; is_active?: boolean }>;
  assign: UseMutationResult<void, Error, { dealIds: string[]; sellerId: string | null }>;
}) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [owner, setOwner] = useState("todos");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<string>("");

  const sellerName = useMemo(() => new Map(sellers.map(s => [s.id, s.name])), [sellers]);
  const linked = useMemo(() => new Map(assignments.filter(a => a.external_seller_id).map(a => [a.deal_id, a.external_seller_id as string])), [assignments]);
  const paying = useMemo(() => clinics.filter(c => c.contracts.length > 0).sort((a, b) => a.name.localeCompare(b.name)), [clinics]);
  const owners = useMemo(() => [...new Set(paying.map(c => c.sellerName?.trim() || "Sem vendedor"))].sort(), [paying]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return paying.filter(c => (owner === "todos" || (c.sellerName?.trim() || "Sem vendedor") === owner) && (!term || c.name.toLowerCase().includes(term)));
  }, [paying, owner, search]);
  const linkedCount = (id: string) => [...linked.values()].filter(v => v === id).length;
  const allPicked = rows.length > 0 && rows.every(r => picked.has(r.dealId));

  const addSeller = async () => {
    if (name.trim().length < 2) return;
    try {
      await saveSeller.mutateAsync({ name, contact });
      toast.success("Recebedor criado."); setName(""); setContact("");
    } catch (e) { toast.error((e as Error).message); }
  };
  const apply = async () => {
    if (!target || !picked.size) return;
    try {
      await assign.mutateAsync({ dealIds: [...picked], sellerId: target === OWN ? null : target });
      toast.success(picked.size === 1 ? "Venda vinculada." : `${picked.size} vendas vinculadas.`);
      setPicked(new Set());
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 p-0">
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>Recebedores de comissão</DialogTitle>
          <DialogDescription>Crie um nome só para pagamento e vincule as vendas dele. No negócio, no funil e no painel o responsável continua o mesmo.</DialogDescription>
        </DialogHeader>

        <div className="shrink-0 space-y-3 border-b px-6 py-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[12rem] flex-1 text-xs font-medium text-muted-foreground">Nome
              <Input className="mt-1" value={name} maxLength={120} onChange={e => setName(e.target.value)} placeholder="Ex.: Parceiro Sul" onKeyDown={e => { if (e.key === "Enter") void addSeller(); }} />
            </label>
            <label className="min-w-[10rem] flex-1 text-xs font-medium text-muted-foreground">Contato (opcional)
              <Input className="mt-1" value={contact} maxLength={200} onChange={e => setContact(e.target.value)} placeholder="Telefone ou Pix" />
            </label>
            <Button onClick={() => void addSeller()} disabled={name.trim().length < 2 || saveSeller.isPending}>
              {saveSeller.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" strokeWidth={1.5} />} Criar
            </Button>
          </div>
          {sellers.length > 0 && (
            <ul className="max-h-28 divide-y overflow-auto rounded-md border text-sm">
              {sellers.map(s => (
                <li key={s.id} className="flex h-10 items-center gap-3 px-3">
                  <span className={s.is_active ? "min-w-0 flex-1 truncate font-medium" : "min-w-0 flex-1 truncate text-muted-foreground line-through"}>{s.name}</span>
                  {s.contact && <span className="hidden max-w-[12rem] truncate text-xs text-muted-foreground sm:block">{s.contact}</span>}
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{linkedCount(s.id)} {linkedCount(s.id) === 1 ? "venda" : "vendas"}</span>
                  <Switch checked={s.is_active} aria-label={`${s.name} ativo`} onCheckedChange={v => saveSeller.mutate({ id: s.id, name: s.name, contact: s.contact, is_active: v }, { onError: e => toast.error(e.message) })} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 px-6 pt-4">
          <Select value={owner} onValueChange={v => { setOwner(v); setPicked(new Set()); }}>
            <SelectTrigger className="h-9 w-56" aria-label="Vendedor do negócio"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Vendas de todos</SelectItem>
              {owners.map(o => <SelectItem key={o} value={o}>Vendas de {o}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative min-w-[10rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
            <Input className="h-9 pl-8" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar clínica" aria-label="Buscar clínica" />
          </div>
          <span className="text-xs tabular-nums text-muted-foreground">{rows.length} de {paying.length}</span>
        </div>

        <div className="mx-6 mt-3 min-h-0 flex-1 overflow-auto rounded-md border">
          <div className="sticky top-0 z-10 grid h-9 grid-cols-[2rem_minmax(0,1fr)_minmax(0,9rem)_minmax(0,10rem)] items-center gap-2 border-b bg-card px-3 text-xs uppercase tracking-wider text-muted-foreground">
            <Checkbox checked={allPicked} aria-label="Selecionar todas" onCheckedChange={v => setPicked(v ? new Set(rows.map(r => r.dealId)) : new Set())} />
            <span>Clínica</span><span>Vendedor do negócio</span><span>Comissão para</span>
          </div>
          {rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma venda paga neste filtro.</p> : rows.map(c => {
            const ext = linked.get(c.dealId);
            return (
              <label key={c.dealId} className="grid h-10 cursor-pointer grid-cols-[2rem_minmax(0,1fr)_minmax(0,9rem)_minmax(0,10rem)] items-center gap-2 border-b px-3 text-sm last:border-0 hover:bg-muted/40">
                <Checkbox checked={picked.has(c.dealId)} aria-label={`Selecionar ${c.name}`} onCheckedChange={v => setPicked(prev => { const next = new Set(prev); if (v) next.add(c.dealId); else next.delete(c.dealId); return next; })} />
                <span className="truncate font-medium" title={c.name}>{c.name}</span>
                <span className="truncate text-muted-foreground">{c.sellerName?.trim() || "Sem vendedor"}</span>
                <span className={ext ? "truncate font-medium" : "truncate text-muted-foreground"}>{ext ? sellerName.get(ext) ?? "Externo" : "Vendedor do negócio"}</span>
              </label>
            );
          })}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-6 py-4">
          <span className="mr-auto text-sm text-muted-foreground">{picked.size} {picked.size === 1 ? "selecionada" : "selecionadas"}</span>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="h-9 w-56" aria-label="Comissão para"><SelectValue placeholder="Comissão para…" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={OWN}>Vendedor do negócio</SelectItem>
              {sellers.filter(s => s.is_active).map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button onClick={() => void apply()} disabled={!target || !picked.size || assign.isPending}>
            {assign.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Vincular
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
