import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker, isMatch } from "react-day-picker";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { completeDateText, formatDateText, maskDateText, parseDateText } from "@/lib/dateInput";

export type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  /** Linha "digite a data" acima do calendário (padrão ligado para data única e período). */
  typeable?: boolean;
};

const typedInputClass =
  "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base tabular-nums text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 aria-[invalid=true]:border-destructive md:text-sm";

function TypedDate({
  value, onDate, isDisabled, label, autoFocus,
}: { value?: Date; onDate: (date: Date) => void; isDisabled: (date: Date) => boolean; label: string; autoFocus?: boolean }) {
  const formatted = formatDateText(value);
  const [text, setText] = React.useState(formatted);
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { setText(formatted); }, [formatted]);
  React.useEffect(() => {
    if (!autoFocus) return;
    // Em telas de toque não abrimos o teclado sozinho.
    if (typeof window !== "undefined" && window.matchMedia && !window.matchMedia("(pointer: fine)").matches) return;
    const t = setTimeout(() => { ref.current?.focus(); ref.current?.select(); }, 0);
    return () => clearTimeout(t);
  }, [autoFocus]);

  const tryCommit = (next: string) => {
    const date = parseDateText(next);
    if (date && !isDisabled(date) && next !== formatted) onDate(date);
  };
  const parsed = parseDateText(text);
  const invalid = text.length === 10 && (!parsed || isDisabled(parsed));

  return (
    <input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={10}
      placeholder="dd/mm/aaaa"
      aria-label={label}
      aria-invalid={invalid}
      title={invalid ? "Data inválida" : undefined}
      className={typedInputClass}
      value={text}
      onChange={(e) => { const next = maskDateText(e.target.value); setText(next); tryCommit(next); }}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const next = completeDateText(text); setText(next); tryCommit(next);
      }}
      onBlur={() => {
        const next = completeDateText(text);
        if (parseDateText(next)) { setText(next); tryCommit(next); } else setText(formatted);
      }}
    />
  );
}

function Calendar({ className, classNames, showOutsideDays = true, typeable = true, ...props }: CalendarProps) {
  const p = props as any;
  const single = p.mode === "single";
  const range = p.mode === "range";
  const canType = typeable && (single || range) && typeof p.onSelect === "function";

  // Seletores de mês e ano no topo, para não precisar clicar nas setas até chegar no ano.
  const hasBounds = ["captionLayout", "fromYear", "toYear", "fromDate", "toDate", "fromMonth", "toMonth"].some((k) => p[k] !== undefined);
  const caption = hasBounds ? {} : { captionLayout: "dropdown-buttons" as const, fromYear: 1920, toYear: new Date().getFullYear() + 10 };

  const selFrom: Date | undefined = single ? p.selected : p.selected?.from;
  const selTo: Date | undefined = range ? p.selected?.to : undefined;
  const [innerMonth, setInnerMonth] = React.useState<Date | undefined>(p.defaultMonth ?? selFrom);
  const isDisabled = (date: Date) => (p.disabled ? isMatch(date, Array.isArray(p.disabled) ? p.disabled : [p.disabled]) : false);
  const goTo = (date: Date) => { setInnerMonth(date); p.onMonthChange?.(date); };
  // Digitar o início começa um período novo, como o clique; guardamos esse início porque
  // várias telas só registram o período quando ele está completo.
  // Início digitado que a tela ainda não guardou (várias só guardam o período quando ele está completo).
  const typedFrom = React.useRef<Date | undefined>(undefined);
  const fromKey = selFrom?.getTime();
  React.useEffect(() => { typedFrom.current = undefined; }, [fromKey]);

  const picker = (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-3",
        caption: "flex justify-center pt-1 relative items-center h-8",
        caption_label: "text-sm font-semibold capitalize text-foreground",
        caption_dropdowns: "flex items-center gap-1.5",
        dropdown:
          "appearance-none rounded-md border border-input bg-background px-2 py-1 text-sm font-semibold capitalize text-foreground hover:border-primary/50 focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer",
        dropdown_month: "relative [&>span]:hidden [&>div]:hidden",
        dropdown_year: "relative [&>span]:hidden [&>div]:hidden",
        vhidden: "sr-only",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          buttonVariants({ variant: "ghost" }),
          "h-7 w-7 rounded-full p-0 text-muted-foreground hover:bg-primary/10 hover:text-primary",
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell: "text-muted-foreground rounded-md w-9 font-medium text-[0.7rem] uppercase tracking-wide",
        row: "flex w-full mt-1.5",
        cell: "h-9 w-9 text-center text-sm p-0 relative [&:has([aria-selected].day-range-end)]:rounded-r-full [&:has([aria-selected].day-outside)]:bg-primary/5 [&:has([aria-selected])]:bg-primary/10 first:[&:has([aria-selected])]:rounded-l-full last:[&:has([aria-selected])]:rounded-r-full focus-within:relative focus-within:z-20",
        day: cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 w-9 rounded-full p-0 font-normal hover:bg-primary/10 hover:text-primary aria-selected:opacity-100",
        ),
        day_range_end: "day-range-end",
        day_selected:
          "bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
        day_today: "font-semibold text-primary ring-1 ring-inset ring-primary/40",
        day_outside:
          "day-outside text-muted-foreground opacity-40 aria-selected:bg-primary/5 aria-selected:text-muted-foreground aria-selected:opacity-30",
        day_disabled: "text-muted-foreground opacity-30",
        day_range_middle: "aria-selected:bg-accent aria-selected:text-accent-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: ({ ..._props }) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }) => <ChevronRight className="h-4 w-4" />,
      }}
      {...caption}
      {...props}
      {...(canType
        ? {
            month: p.month ?? innerMonth,
            onMonthChange: goTo,
            // O foco inicial vai para o campo de digitar, não para o dia.
            initialFocus: false,
          }
        : {})}
    />
  );

  if (!canType) return picker;

  const fire = (value: unknown, day: Date) => p.onSelect(value, day, {}, { type: "typed" });

  return (
    <div className="pointer-events-auto">
      <div className="flex items-center gap-1.5 px-3 pt-3">
        {single ? (
          <TypedDate
            label="Digitar a data"
            value={selFrom}
            autoFocus={!!p.initialFocus}
            isDisabled={isDisabled}
            onDate={(date) => { goTo(date); fire(date, date); }}
          />
        ) : (
          <>
            <TypedDate
              label="Digitar a data inicial"
              value={selFrom}
              autoFocus={!!p.initialFocus}
              isDisabled={isDisabled}
              onDate={(date) => { typedFrom.current = date; goTo(date); fire({ from: date, to: undefined }, date); }}
            />
            <span className="shrink-0 text-xs text-muted-foreground">até</span>
            <TypedDate
              label="Digitar a data final"
              value={selTo}
              isDisabled={isDisabled}
              onDate={(date) => { const from = typedFrom.current ?? selFrom; fire({ from: from && from <= date ? from : date, to: date }, date); }}
            />
          </>
        )}
      </div>
      {picker}
    </div>
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
