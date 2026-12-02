import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, ChevronDown, Loader2, Plus, Search, Users, Wallet, X } from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import type { PortfolioClinic } from "@/lib/sales/payPortfolio";
import type { CommissionAssignmentRow, CommissionSellerRow } from "@/hooks/useCrCommissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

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
  const [createOpen, setCreateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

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
      toast.success("Recebedor criado."); setName(""); setContact(""); setCreateOpen(false); setManageOpen(true);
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
      <DialogContent className="flex h-[min(820px,90dvh)] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-0 overflow-hidden rounded-lg p-0">
        <DialogHeader className="shrink-0 border-b px-4 py-5 text-left sm:px-6">
          <div className="flex items-center gap-3 pr-6">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Wallet className="h-5 w-5" strokeWidth={1.5} /></div>
            <div className="space-y-1"><DialogTitle className="text-lg">Recebedores de comissão</DialogTitle>
              <DialogDescription>Vínculos de pagamento · o responsável do negócio permanece o mesmo.</DialogDescription></div>
          </div>
        </DialogHeader>

        <div className="shrink-0 space-y-3 border-b bg-muted/20 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" className="h-11 gap-2 px-0 text-muted-foreground" onClick={() => setManageOpen(v => !v)} aria-expanded={manageOpen}>
              <Users className="h-4 w-4" /> {sellers.length} {sellers.length === 1 ? "recebedor" : "recebedores"}
              <ChevronDown className={cn("h-4 w-4 transition-transform", manageOpen && "rotate-180")} />
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setCreateOpen(v => !v)} aria-expanded={createOpen}><Plus className="h-4 w-4" /> Novo recebedor</Button>
          </div>
          {createOpen && <div className="flex flex-wrap items-end gap-3 pb-1">
            <label className="min-w-0 basis-full text-xs font-medium sm:basis-0 sm:flex-1">Nome
              <Input autoFocus className="mt-1.5 h-11 text-base sm:text-sm" value={name} maxLength={120} onChange={e => setName(e.target.value)} placeholder="Nome do recebedor" onKeyDown={e => { if (e.key === "Enter") void addSeller(); }} />
            </label>
            <label className="min-w-0 flex-1 text-xs font-medium">Contato <span className="font-normal text-muted-foreground">(opcional)</span>
              <Input className="mt-1.5 h-11 text-base sm:text-sm" value={contact} maxLength={200} onChange={e => setContact(e.target.value)} placeholder="Telefone ou Pix" />
            </label>
            <Button className="h-11" onClick={() => void addSeller()} disabled={name.trim().length < 2 || saveSeller.isPending}>
              {saveSeller.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" strokeWidth={1.5} />} Criar
            </Button>
          </div>}
          {manageOpen && sellers.length === 0 && <p className="pb-2 text-sm text-muted-foreground">Nenhum recebedor cadastrado.</p>}
          {manageOpen && sellers.length > 0 && (
            <ul className="max-h-28 divide-y overflow-auto text-sm">
              {sellers.map(s => (
                <li key={s.id} className="flex h-11 items-center gap-3">
                  <span className={s.is_active ? "min-w-0 flex-1 truncate font-medium" : "min-w-0 flex-1 truncate text-muted-foreground line-through"}>{s.name}</span>
                  {s.contact && <span className="hidden max-w-[12rem] truncate text-xs text-muted-foreground sm:block">{s.contact}</span>}
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{linkedCount(s.id)} {linkedCount(s.id) === 1 ? "venda" : "vendas"}</span>
                  <Switch checked={s.is_active} aria-label={`${s.name} ativo`} onCheckedChange={v => saveSeller.mutate({ id: s.id, name: s.name, contact: s.contact, is_active: v }, { onError: e => toast.error(e.message) })} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 py-3 sm:px-6">
          <div className="relative min-w-0 basis-full sm:order-2 sm:basis-0 sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
            <Input className="h-11 pl-9 pr-11 text-base sm:text-sm" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar clínica" aria-label="Buscar clínica" />
            {search && <Button variant="ghost" size="icon" className="absolute right-0 top-0 h-11 w-11" aria-label="Limpar busca" onClick={() => setSearch("")}><X className="h-4 w-4" /></Button>}
          </div>
          <Select value={owner} onValueChange={v => { setOwner(v); setPicked(new Set()); }}>
            <SelectTrigger className="h-11 w-auto min-w-0 flex-1 sm:order-1 sm:w-56 sm:flex-none" aria-label="Vendedor do negócio"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Vendas de todos</SelectItem>
              {owners.map(o => <SelectItem key={o} value={o}>Vendas de {o}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground sm:order-3">{rows.length} de {paying.length}</span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto border-t">
          <div className="sticky top-0 z-10 grid h-11 grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,7rem)] items-center gap-3 border-b bg-muted px-4 text-[11px] font-medium uppercase text-muted-foreground sm:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,10rem)_minmax(0,11rem)] sm:px-6">
            <Checkbox checked={allPicked} aria-label="Selecionar todas" onCheckedChange={v => setPicked(v ? new Set(rows.map(r => r.dealId)) : new Set())} />
            <span>Clínica</span><span className="hidden sm:block">Vendedor do negócio</span><span>Recebedor</span>
          </div>
          {rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma venda paga neste filtro.</p> : rows.map(c => {
            const ext = linked.get(c.dealId);
            return (
              <label key={c.dealId} className={cn("grid h-[60px] cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,7rem)] items-center gap-3 border-b border-border/60 px-4 text-sm transition-colors last:border-0 hover:bg-muted/40 sm:grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,10rem)_minmax(0,11rem)] sm:px-6", picked.has(c.dealId) && "bg-primary/5")}>
                <Checkbox checked={picked.has(c.dealId)} aria-label={`Selecionar ${c.name}`} onCheckedChange={v => setPicked(prev => { const next = new Set(prev); if (v) next.add(c.dealId); else next.delete(c.dealId); return next; })} />
                <span className="flex min-w-0 items-center gap-3"><span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground sm:flex" aria-hidden="true">{c.name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span><span className="min-w-0"><span className="block truncate font-medium" title={c.name}>{c.name}</span><span className="block truncate text-xs text-muted-foreground sm:hidden">{c.sellerName?.trim() || "Sem vendedor"}</span></span></span>
                <span className="hidden truncate text-muted-foreground sm:block">{c.sellerName?.trim() || "Sem vendedor"}</span>
                <span className="min-w-0"><span className={cn("block truncate", ext ? "font-medium" : "text-muted-foreground")}>{ext ? sellerName.get(ext) ?? "Externo" : c.sellerName?.trim() || "Sem vendedor"}</span>{ext && <Badge variant="outline" className="mt-0.5 border-primary/20 bg-primary/5 text-[10px] font-normal">Externo</Badge>}</span>
              </label>
            );
          })}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-muted/20 px-4 py-4 sm:px-6">
          <div className="mr-auto flex basis-full items-center gap-2 sm:basis-auto"><span className="flex h-8 min-w-8 items-center justify-center rounded-md bg-primary/10 px-2 text-sm font-semibold tabular-nums text-primary">{picked.size}</span><span className="text-xs text-muted-foreground">{picked.size === 1 ? "venda selecionada" : "vendas selecionadas"}</span>{picked.size > 0 && <Button variant="ghost" size="sm" className="h-11 text-muted-foreground" onClick={() => setPicked(new Set())}>Limpar</Button>}</div>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="h-11 min-w-0 flex-1 sm:w-56 sm:flex-none" aria-label="Comissão para"><SelectValue placeholder="Escolher recebedor" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={OWN}>Vendedor do negócio</SelectItem>
              {sellers.filter(s => s.is_active).map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button className="h-11" onClick={() => void apply()} disabled={!target || !picked.size || assign.isPending}>
            {assign.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />} Vincular{picked.size > 0 ? ` (${picked.size})` : ""}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
