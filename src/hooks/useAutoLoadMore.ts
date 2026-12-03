import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Chama `onReachEnd` enquanto o marcador do fim da lista estiver na tela.
 * `onReachEnd` é chamado de novo a cada mudança de `tick` (ex.: quantidade
 * exibida ou carregada), então a lista segue crescendo até o marcador sair da
 * tela. `scrolledRef` informa se a pessoa rolou desde a última chamada.
 */
export function useAutoLoadMore(opts: { enabled: boolean; busy: boolean; tick: unknown; onReachEnd: (scrolledSinceLast: boolean) => void }) {
  const { enabled, busy, tick, onReachEnd } = opts;
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [atEnd, setAtEnd] = useState(false);
  const scrolledRef = useRef(false);
  const callbackRef = useRef(onReachEnd);
  callbackRef.current = onReachEnd;

  const ref = useCallback((el: HTMLElement | null) => setNode(el), []);

  useEffect(() => {
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => setAtEnd(entries.some((e) => e.isIntersecting)));
    observer.observe(node);
    return () => { observer.disconnect(); setAtEnd(false); };
  }, [node]);

  // Rolagem de qualquer área (a página rola dentro do layout, não na janela).
  useEffect(() => {
    const onScroll = () => { scrolledRef.current = true; };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true } as EventListenerOptions);
  }, []);

  useEffect(() => {
    if (!enabled || busy || !atEnd || !node) return;
    // O aviso do navegador chega com atraso: confere a posição real antes de agir.
    const rect = node.getBoundingClientRect();
    if (rect.top > window.innerHeight || rect.bottom < 0) return;
    const scrolled = scrolledRef.current;
    scrolledRef.current = false;
    callbackRef.current(scrolled);
  }, [enabled, busy, atEnd, tick, node]);

  return ref;
}
