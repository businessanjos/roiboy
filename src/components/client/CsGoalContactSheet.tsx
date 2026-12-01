import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCreateCheckin } from "@/hooks/useClientCheckins";
import { clinicContactMarker, clinicContactUrl } from "@/lib/cs/clinicGoalMetrics";

export interface CsGoalContact {
  id: string;
  name: string;
  phone: string;
  month: string;
  contacted: boolean;
  conversationId?: string;
}

export function CsGoalContactSheet({ contact, onClose, onConfirmed }: { contact: CsGoalContact; onClose: () => void; onConfirmed: () => void }) {
  const create = useCreateCheckin();
  const [confirmed, setConfirmed] = useState(contact.contacted);
  const confirm = async () => {
    if (confirmed || create.isPending) return;
    try {
      await create.mutateAsync({ clientId: contact.id, happenedAt: new Date().toISOString(), initiatedBy: "consultor", channel: "whatsapp", kind: "contato", summary: `Acompanhamento de meta e faturamento da clínica — ${contact.month}. ${clinicContactMarker(contact.month)}` });
      setConfirmed(true);
      onConfirmed();
      toast.success("Contato registrado");
    } catch {
      toast.error("Não foi possível registrar o contato. Tente novamente.");
    }
  };
  return <Sheet open onOpenChange={open => { if (!open) onClose(); }}>
    <SheetContent side="right" className="flex h-dvh w-full flex-col gap-0 p-0 sm:max-w-[min(980px,95vw)] [&>button]:top-5">
      <SheetHeader className="shrink-0 border-b px-5 py-4 pr-12 text-left">
        <SheetTitle>{contact.name}</SheetTitle>
        <SheetDescription>RoyZapp · Customer Success · {contact.phone}</SheetDescription>
      </SheetHeader>
      <iframe title={`Conversa com ${contact.name} no RoyZapp`} src={clinicContactUrl(contact.id, contact.name, contact.phone, contact.conversationId)} allow="microphone; camera; clipboard-write" className="min-h-0 w-full flex-1 border-0" />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-background p-4">
        <Button variant="outline" onClick={onClose} className="h-11">Voltar à lista</Button>
        <Button onClick={confirm} disabled={confirmed || create.isPending} className="h-11 gap-2">
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {confirmed ? "Contato realizado" : "Confirmar contato realizado"}
        </Button>
      </div>
    </SheetContent>
  </Sheet>;
}