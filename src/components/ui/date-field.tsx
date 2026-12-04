import * as React from "react";
import { format, parse, isValid } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarDays, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { completeDateText, formatDateText, maskDateText, parseDateText } from "@/lib/dateInput";

type Props = Omit<React.ComponentProps<"input">, "type">;

function toDate(v: unknown): Date | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const d = parse(v.slice(0, 10), "yyyy-MM-dd", new Date());
  return isValid(d) ? d : undefined;
}

/**
 * Campo de data ROY: a pessoa digita dd/mm/aaaa direto no campo ou escolhe no calendário.
 * Mantém o contrato de `<input type="date">` (valor e onChange em yyyy-MM-dd).
 */
export const DateField = React.forwardRef<HTMLInputElement, Props>(
  ({ className, value, defaultValue, onChange, disabled, placeholder, id, min, max, required, name, readOnly, ...rest }, ref) => {
    const [open, setOpen] = React.useState(false);
    const [inner, setInner] = React.useState<string>(String(defaultValue ?? ""));
    const current = value !== undefined ? String(value ?? "") : inner;
    const selected = toDate(current);
    const formatted = formatDateText(selected);
    const [text, setText] = React.useState(formatted);
    const [month, setMonth] = React.useState<Date | undefined>(selected);
    const boxRef = React.useRef<HTMLDivElement>(null);
    const minD = toDate(min);
    const maxD = toDate(max);
    const outOfRange = (d: Date) => (minD ? d < minD : false) || (maxD ? d > maxD : false);

    React.useEffect(() => { setText(formatted); if (selected) setMonth(selected); }, [formatted]); // eslint-disable-line react-hooks/exhaustive-deps

    const emit = (next: string) => {
      if (next === current) return;
      if (value === undefined) setInner(next);
      const target = { value: next, name, id, type: "date", valueAsDate: toDate(next) ?? null } as any;
      onChange?.({ target, currentTarget: target } as React.ChangeEvent<HTMLInputElement>);
      // Campos que salvam "ao sair" (onBlur) também precisam receber a data escolhida.
      (rest as any).onBlur?.({ target, currentTarget: target } as React.FocusEvent<HTMLInputElement>);
    };

    /** Aceita o texto quando ele é uma data completa e permitida; devolve se aceitou. */
    const commit = (nextText: string): boolean => {
      if (!nextText) { emit(""); return true; }
      const date = parseDateText(nextText);
      if (!date || outOfRange(date)) return false;
      setMonth(date);
      emit(format(date, "yyyy-MM-dd"));
      return true;
    };

    const typed = parseDateText(text);
    const invalid = text.length === 10 && (!typed || outOfRange(typed));
    const locked = disabled || readOnly;

    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div
            ref={boxRef}
            className={cn(
              "group flex h-10 w-full items-center gap-2 rounded-md border border-input bg-background px-3 text-base ring-offset-background transition-colors hover:border-primary/50 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 md:text-sm",
              open && "border-primary ring-2 ring-primary/20",
              invalid && "border-destructive",
              disabled && "cursor-not-allowed opacity-50",
              className,
            )}
          >
            <button
              type="button"
              tabIndex={-1}
              disabled={locked}
              aria-label="Abrir calendário"
              className="shrink-0 text-primary disabled:cursor-not-allowed"
              onClick={() => setOpen((o) => !o)}
            >
              <CalendarDays className="h-4 w-4" />
            </button>
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={10}
              disabled={disabled}
              readOnly={readOnly}
              required={required}
              aria-label={rest["aria-label"]}
              aria-invalid={invalid}
              title={invalid ? "Data inválida" : undefined}
              placeholder={placeholder || "dd/mm/aaaa"}
              className="h-full min-w-0 flex-1 bg-transparent p-0 tabular-nums text-foreground outline-none [font-size:inherit] placeholder:text-muted-foreground disabled:cursor-not-allowed"
              value={text}
              onClick={() => { if (!locked) setOpen(true); }}
              onChange={(e) => {
                const next = maskDateText(e.target.value);
                setText(next);
                if (next.length === 10 || (!next && !required)) commit(next);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                const next = completeDateText(text);
                if (next === formatted && !open) return; // nada mudou: deixa o Enter enviar o formulário
                e.preventDefault();
                if (commit(next)) { setText(next); setOpen(false); }
              }}
              onBlur={() => {
                const next = completeDateText(text);
                if ((!next && required) || !commit(next)) setText(formatted);
                else setText(next);
              }}
            />
            {text && !locked && !required && (
              <button
                type="button"
                tabIndex={-1}
                aria-label="Limpar data"
                onClick={() => { setText(""); emit(""); }}
                className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </PopoverAnchor>
        <PopoverContent
          className="w-auto overflow-hidden rounded-xl border-border p-0 shadow-lg"
          align="start"
          // O foco continua no campo, para a pessoa seguir digitando com o calendário aberto.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => { if (boxRef.current?.contains(e.target as Node)) e.preventDefault(); }}
        >
          <Calendar
            mode="single"
            typeable={false}
            locale={ptBR}
            selected={selected}
            month={month}
            onMonthChange={setMonth}
            disabled={outOfRange}
            onSelect={(d) => { emit(d ? format(d, "yyyy-MM-dd") : ""); setOpen(false); }}
            className="pointer-events-auto"
          />
          <div className="flex items-center justify-between border-t border-border bg-muted/40 px-3 py-2">
            <button type="button" className="text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => { emit(""); setOpen(false); }}>
              Limpar
            </button>
            <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => { emit(format(new Date(), "yyyy-MM-dd")); setOpen(false); }}>
              Hoje
            </button>
          </div>
        </PopoverContent>
        <input ref={ref} type="hidden" name={name} value={current} readOnly />
      </Popover>
    );
  },
);
DateField.displayName = "DateField";
