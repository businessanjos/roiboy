import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useCsProcessAccess } from "@/hooks/useCsProcessAccess";
import { CS_GOAL_NOTIFICATION_DEFAULTS, useCsGoalNotificationSettings, type CsGoalNotificationSettings } from "@/hooks/useCsClinicGoals";

const TOGGLES: { key: keyof Pick<CsGoalNotificationSettings, "notify_reached_consultant" | "notify_reached_managers" | "notify_near_consultant" | "notify_near_managers">; label: string }[] = [
  { key: "notify_reached_consultant", label: "Meta batida · consultora da cliente" },
  { key: "notify_reached_managers", label: "Meta batida · gestores" },
  { key: "notify_near_consultant", label: "Perto da meta · consultora da cliente" },
  { key: "notify_near_managers", label: "Perto da meta · gestores" },
];

export function CsGoalNotificationSettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { canEdit } = useCsProcessAccess();
  const { settings, people, save } = useCsGoalNotificationSettings(open);
  const [draft, setDraft] = useState<CsGoalNotificationSettings>(CS_GOAL_NOTIFICATION_DEFAULTS);
  const [search, setSearch] = useState("");
  useEffect(() => { if (open && settings.data) setDraft(settings.data); }, [open, settings.data]);

  const term = search.trim().toLocaleLowerCase("pt-BR");
  const list = (people.data ?? []).filter(p => p.name.toLocaleLowerCase("pt-BR").includes(term));
  const chosen = new Set(draft.manager_user_ids);
  const toggleManager = (id: string) => setDraft(d => ({ ...d, manager_user_ids: chosen.has(id) ? d.manager_user_ids.filter(x => x !== id) : [...d.manager_user_ids, id] }));
  const submit = async () => {
    try {
      await save.mutateAsync(draft);
      toast.success("Avisos de metas atualizados");
      onOpenChange(false);
    } catch {
      toast.error("Não foi possível salvar. Tente novamente.");
    }
  };
  const loading = settings.isLoading || people.isLoading;

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[86vh] flex-col gap-3 sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Avisos de metas</DialogTitle>
        <DialogDescription>Quem é avisado quando uma cliente chega perto da meta ou bate a meta do mês.{!canEdit && " Só gestores alteram."}</DialogDescription>
      </DialogHeader>
      {loading ? <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : settings.isError ? <p role="alert" className="py-6 text-sm text-destructive">Não foi possível carregar a configuração.</p> : <>
        <div className="space-y-1">
          {TOGGLES.map(t => <div key={t.key} className="flex min-h-10 items-center justify-between gap-3">
            <Label htmlFor={`cs-goal-${t.key}`} className="text-sm font-normal">{t.label}</Label>
            <Switch id={`cs-goal-${t.key}`} disabled={!canEdit} checked={draft[t.key]} onCheckedChange={v => setDraft(d => ({ ...d, [t.key]: v }))} />
          </div>)}
          <div className="flex min-h-10 items-center justify-between gap-3">
            <Label className="text-sm font-normal">Avisar "perto da meta" quando faltar</Label>
            <Select disabled={!canEdit} value={String(draft.near_percent)} onValueChange={v => setDraft(d => ({ ...d, near_percent: Number(v) }))}>
              <SelectTrigger className="h-9 w-[110px]" aria-label="Quanto falta para avisar"><SelectValue /></SelectTrigger>
              <SelectContent>{[5, 10, 20, 50].map(n => <SelectItem key={n} value={String(n)}>{n}%</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t pt-3">
          <p className="text-sm font-medium">Gestores que recebem</p>
          <span className="text-xs text-muted-foreground">{draft.manager_user_ids.length ? `${draft.manager_user_ids.length} escolhido(s)` : "Ninguém escolhido: só as consultoras recebem"}</span>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input aria-label="Buscar pessoa" placeholder="Buscar pessoa" className="h-9 pl-9" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto rounded-md border">
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma pessoa encontrada.</li>}
          {list.map(person => <li key={person.id} className="border-b last:border-b-0">
            <label className="flex h-[46px] cursor-pointer items-center gap-3 px-3 text-sm hover:bg-muted/50">
              <Checkbox disabled={!canEdit} checked={chosen.has(person.id)} onCheckedChange={() => toggleManager(person.id)} />
              <span className="truncate">{person.name}</span>
            </label>
          </li>)}
        </ul>
      </>}
      <div className="flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" onClick={() => onOpenChange(false)}>{canEdit ? "Cancelar" : "Fechar"}</Button>
        {canEdit && <Button onClick={submit} disabled={loading || settings.isError || save.isPending} className="gap-2">{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}

/** Atalho discreto nas preferências de notificação, só para quem pode alterar os avisos do CS. */
export function CsGoalNotificationSettingsEntry() {
  const { canEdit } = useCsProcessAccess();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return <div className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
    <div className="min-w-0"><p className="text-sm font-medium">Avisos de metas do CS</p><p className="text-xs text-muted-foreground">Meta batida e perto da meta: quem recebe e quando.</p></div>
    <Button variant="outline" className="h-9 shrink-0" onClick={() => setOpen(true)}>Configurar</Button>
    <CsGoalNotificationSettingsDialog open={open} onOpenChange={setOpen} />
  </div>;
}
