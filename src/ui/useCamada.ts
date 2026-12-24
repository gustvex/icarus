import { useEffect, useRef, type RefObject } from "react";

/** Camadas abertas (modais e popovers), a de cima por último. Só ela reage ao Esc. */
const pilha: HTMLElement[] = [];

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * O WebKit (motor do app no Mac) não dá foco ao botão clicado, então `document.activeElement` não diz
 * de onde a camada foi aberta. Guardamos o último alvo do ponteiro; o teclado apaga esse registro.
 */
let ultimoClicado: HTMLElement | null = null;
window.addEventListener(
  "pointerdown",
  (e) => {
    ultimoClicado = e.target instanceof Element ? e.target.closest<HTMLElement>(FOCAVEIS) : null;
  },
  true,
);
window.addEventListener("keydown", () => (ultimoClicado = null), true);

/**
 * Comportamento comum de Modal e Popover: Esc fecha só a camada de cima, o foco entra na camada
 * e volta para o botão de origem ao fechar.
 */
export function useCamada(
  aberto: boolean,
  painel: RefObject<HTMLElement | null>,
  onFechar: () => void,
  opcoes: { prenderFoco?: boolean; fecharFora?: boolean; ancora?: RefObject<HTMLElement | null> } = {},
) {
  const origem = useRef<HTMLElement | null>(null);
  // Guarda a origem já na renderização: um campo com autoFocus roubaria o foco antes do efeito.
  if (!aberto) origem.current = null;
  else if (origem.current === null) {
    origem.current = ultimoClicado?.isConnected
      ? ultimoClicado
      : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
  }

  const fechar = useRef(onFechar);
  fechar.current = onFechar;
  const { prenderFoco, fecharFora, ancora } = opcoes;

  useEffect(() => {
    const el = painel.current;
    if (!aberto || !el) return;
    pilha.push(el);
    // Lida aqui: na renderização que fecha, a referência já foi zerada antes da limpeza.
    const voltar = origem.current;

    const inicial =
      el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>("input, textarea, select") ?? el;
    if (!el.contains(document.activeElement)) inicial.focus();

    const tecla = (e: KeyboardEvent) => {
      if (pilha[pilha.length - 1] !== el) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        fechar.current();
        return;
      }
      if (e.key !== "Tab" || !prenderFoco) return;
      const itens = Array.from(el.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (i) => !i.hasAttribute("disabled") && i.offsetParent !== null,
      );
      if (itens.length === 0) {
        e.preventDefault();
        return;
      }
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      const atual = document.activeElement;
      if (e.shiftKey && (atual === primeiro || atual === el)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && atual === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    };

    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (ancora?.current?.contains(alvo)) return;
      // Clique nesta camada ou em uma aberta por cima dela não fecha.
      if (pilha.slice(pilha.indexOf(el)).some((c) => c.contains(alvo))) return;
      fechar.current();
    };

    window.addEventListener("keydown", tecla, true);
    if (fecharFora) window.addEventListener("pointerdown", fora, true);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("pointerdown", fora, true);
      pilha.splice(pilha.indexOf(el), 1);
      // Só devolve o foco se ele ainda estava na camada (ou se perdeu); não rouba de um clique fora.
      const atual = document.activeElement;
      if (atual === null || atual === document.body || el.contains(atual)) voltar?.focus();
    };
  }, [aberto, painel, prenderFoco, fecharFora, ancora]);
}
