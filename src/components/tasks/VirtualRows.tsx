import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { MAIN_SCROLL_ID } from "@/lib/navigation/scrollMain";

export interface VirtualRowProps {
  ref: (el: Element | null) => void;
  "data-index": number;
}

interface VirtualRowsProps<T> {
  items: T[];
  getKey: (item: T) => string;
  /** Altura aproximada de uma linha; a real é medida depois de desenhada. */
  estimateSize: number;
  /** "tr" dentro de <tbody>, "li" dentro de <ul>. */
  spacer: "tr" | "li";
  colSpan?: number;
  /** Espalhe `rowProps` no elemento da linha (ref + data-index). */
  renderRow: (item: T, rowProps: VirtualRowProps) => ReactNode;
}

const getScroller = () => (typeof document === "undefined" ? null : document.getElementById(MAIN_SCROLL_ID));

/**
 * Desenha só as linhas perto da área visível da rolagem principal do app; o
 * restante vira um espaço vazio da mesma altura. Assim uma lista com milhares
 * de itens pesa o mesmo que uma de poucas dezenas.
 */
export function VirtualRows<T>({ items, getKey, estimateSize, spacer, colSpan, renderRow }: VirtualRowsProps<T>) {
  const anchorRef = useRef<HTMLElement | null>(null);
  const [margin, setMargin] = useState(0);

  // Distância do início da lista até o topo do conteúdo que rola.
  useLayoutEffect(() => {
    const scroller = getScroller();
    const anchor = anchorRef.current;
    if (!scroller || !anchor) return;
    const next = anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    setMargin((prev) => (Math.abs(prev - next) > 1 ? next : prev));
  });

  // Identidade estável enquanto a lista é a mesma: a biblioteca refaz as
  // medidas (e pede novo desenho) toda vez que esta função muda.
  const getKeyRef = useRef(getKey);
  getKeyRef.current = getKey;
  const getItemKey = useCallback((index: number) => getKeyRef.current(items[index]), [items]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: getScroller,
    estimateSize: () => estimateSize,
    overscan: 8,
    scrollMargin: margin,
    getItemKey,
  });

  // Fora do layout principal (sem a área de rolagem) desenha tudo.
  if (!getScroller()) {
    return <>{items.map((item, index) => renderRow(item, { ref: () => {}, "data-index": index }))}</>;
  }

  const rows = virtualizer.getVirtualItems();
  const padTop = rows.length ? Math.max(0, rows[0].start - margin) : 0;
  const padBottom = rows.length ? Math.max(0, virtualizer.getTotalSize() - (rows[rows.length - 1].end - margin)) : 0;
  const setAnchor = (el: HTMLElement | null) => { anchorRef.current = el; };

  const gap = (height: number, key: string, isAnchor = false) =>
    spacer === "tr" ? (
      <tr key={key} ref={isAnchor ? setAnchor : undefined} aria-hidden style={{ height, border: 0 }}>
        <td colSpan={colSpan} style={{ height, padding: 0, border: 0 }} />
      </tr>
    ) : (
      <li key={key} ref={isAnchor ? setAnchor : undefined} aria-hidden style={{ height, border: 0 }} />
    );

  return (
    <>
      {gap(padTop, "__top", true)}
      {rows.map((row) => renderRow(items[row.index], { ref: virtualizer.measureElement, "data-index": row.index }))}
      {gap(padBottom, "__bottom")}
    </>
  );
}
