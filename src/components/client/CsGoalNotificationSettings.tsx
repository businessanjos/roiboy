import { useEffect, useState } from "react";
import { ChevronDown, Loader2, Target } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useCsProcessAccess } from "@/hooks/useCsProcessAccess";
import { CS_GOAL_NOTIFICATION_DEFAULTS, useCsGoalNotificationSettings, type CsGoalNotificationSettings } from "@/hooks/useCsClinicGoals";
import { cn } from "@/lib/utils";

type ToggleKey = "notify_reached_consultant" | "notify_reached_managers" | "notify_near_consultant" | "notify_near_managers";
const GROUPS: { title: string; toggles: { key: ToggleKey; label: string }[] }[] = [
  { title: "Meta batida", toggles: [{ key: "notify_reached_consultant", label: "Consultora da cliente" }, { key: "notify_reached_managers", label: "Gestores de CS" }] },
  { title: "Perto da meta", toggles: [{ key: "notify_near_consultant", label: "Consultora da cliente" }, { key: "notify_near_managers", label: "Gestores de CS" }] },
];

/** Avisos de metas do CS dentro das preferências de notificação; aparece só para quem pode alterá-los. */
export function CsGoalNotificationSettingsEntry() {
  const { canEdit } = useCsProcessAccess();
  const [open, setOpen] = useState(false);
  const { settings, people, save } = useCsGoalNotificationSettings(canEdit && open);
  const [draft, setDraft] = useState<CsGoalNotificationSettings>(CS_GOAL_NOTIFICATION_DEFAULTS);
  useEffect(() => { if (settings.data) setDraft(settings.data); }, [settings.data]);
  if (!canEdit) return null;

  const chosen = new Set(draft.manager_user_ids);
  // Só o time de CS/CX; quem já estava marcado continua visível para poder ser desmarcado.
  const list = (people.data ?? []).filter(person => person.isCs || chosen.has(person.id));
  const toggleManager = (id: string) => setDraft(d => ({ ...d, manager_user_ids: chosen.has(id) ? d.manager_user_ids.filter(x => x !== id) : [...d.manager_user_ids, id] }));
  const dirty = !!settings.data && JSON.stringify(settings.data) !== JSON.stringify(draft);
  const loading = settings.isLoading || people.isLoading;
  const submit = async () => {
    try {
      await save.mutateAsync(draft);
      toast.success("Avisos de metas atualizados");
    } catch {
      toast.error("Não foi possível salvar. Tente novamente.");
    }
  };

  return <section className="rounded-lg border bg-card" aria-label="Avisos de metas do CS">
    <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-4 py-3 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Target className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">Avisos de metas do CS</span><span className="block text-xs text-muted-foreground">Meta batida e perto da meta: quem recebe e quando.</span></span>
      <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} />
    </button>
    {open && <div className="space-y-4 border-t px-4 py-4">
      {loading ? <p role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Carregando…</p> : settings.isError || people.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar a configuração.</p> : <>
        {GROUPS.map(group => <div key={group.title}>
          <p className="mb-1 text-xs font-medium text-muted-foreground">{group.title}</p>
          {group.toggles.map(t => <div key={t.key} className="flex min-h-11 items-center justify-between gap-3">
            <Label htmlFor={`cs-goal-${t.key}`} className="text-sm font-normal">{t.label}</Label>
            <Switch id={`cs-goal-${t.key}`} checked={draft[t.key]} onCheckedChange={v => setDraft(d => ({ ...d, [t.key]: v }))} />
          </div>)}
          {group.title === "Perto da meta" && <div className="flex min-h-11 items-center justify-between gap-3">
            <Label className="text-sm font-normal">Avisar quando faltar</Label>
            <Select value={String(draft.near_percent)} onValueChange={v => setDraft(d => ({ ...d, near_percent: Number(v) }))}>
              <SelectTrigger className="h-11 w-[104px] sm:h-9" aria-label="Quanto falta para avisar"><SelectValue /></SelectTrigger>
              <SelectContent>{[5, 10, 20, 50].map(n => <SelectItem key={n} value={String(n)}>{n}%</SelectItem>)}</SelectContent>
            </Select>
          </div>}
        </div>)}
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-xs font-medium text-muted-foreground">Gestores de CS/CX que recebem</p>
            <span className="text-xs text-muted-foreground">{draft.manager_user_ids.length ? `${draft.manager_user_ids.length} escolhido(s)` : "Ninguém escolhido: só as consultoras recebem"}</span>
          </div>
          <ul className="max-h-60 overflow-y-auto rounded-md border">
            {list.length === 0 && <li className="px-3 py-5 text-center text-sm text-muted-foreground">Nenhuma pessoa de CS/CX encontrada.</li>}
            {list.map(person => <li key={person.id} className="border-b last:border-b-0">
              <label className="flex h-11 cursor-pointer items-center gap-3 px-3 text-sm hover:bg-muted/50">
                <Checkbox checked={chosen.has(person.id)} onCheckedChange={() => toggleManager(person.id)} />
                <span className="truncate">{person.name}</span>
              </label>
            </li>)}
          </ul>
        </div>
        {dirty && <div className="flex justify-end gap-2">
          <Button variant="outline" className="h-11 sm:h-9" onClick={() => settings.data && setDraft(settings.data)}>Descartar</Button>
          <Button onClick={submit} disabled={save.isPending} className="h-11 gap-2 sm:h-9">{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Salvar</Button>
        </div>}
      </>}
    </div>}
  </section>;
}
