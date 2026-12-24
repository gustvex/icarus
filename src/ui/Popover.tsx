import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useCamada } from "./useCamada";
import "./ui.css";

type Props = {
  aberto: boolean;
  onFechar: () => void;
  /** Botão que abriu: o popover se alinha a ele e devolve o foco a ele. */
  ancora: RefObject<HTMLElement | null>;
  /** Nome para leitor de tela. */
  rotulo: string;
  alinhar?: "inicio" | "fim";
  largura?: number;
  children: ReactNode;
};

const MARGEM = 8;

/** Cartão flutuante opaco, preso a um botão. Abre abaixo; sobe quando não há espaço. */
export function Popover(props: Props) {
  // Montado só quando aberto, para medir e focar com o elemento já na tela.
  return props.aberto ? <Aberto {...props} /> : null;
}

function Aberto({ onFechar, ancora, rotulo, alinhar = "inicio", largura = 260, children }: Props) {
  const painel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const posicionar = () => {
      const a = ancora.current;
      const p = painel.current;
      if (!a || !p) return;
      const r = a.getBoundingClientRect();
      p.style.maxHeight = "";
      const abaixo = window.innerHeight - r.bottom - 2 * MARGEM;
      const acima = r.top - 2 * MARGEM;
      const paraCima = p.offsetHeight > abaixo && acima > abaixo;
      p.style.maxHeight = `${paraCima ? acima : abaixo}px`;
      const larg = p.offsetWidth;
      const x = alinhar === "fim" ? r.right - larg : r.left;
      p.style.left = `${Math.max(MARGEM, Math.min(x, window.innerWidth - larg - MARGEM))}px`;
      p.style.top = `${paraCima ? r.top - p.offsetHeight - MARGEM : r.bottom + MARGEM}px`;
    };
    posicionar();
    const observador = new ResizeObserver(posicionar);
    if (painel.current) observador.observe(painel.current);
    window.addEventListener("resize", posicionar);
    window.addEventListener("scroll", posicionar, true);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", posicionar);
      window.removeEventListener("scroll", posicionar, true);
    };
  }, [ancora, alinhar]);

  useCamada(true, painel, onFechar, { fecharFora: true, ancora });

  return createPortal(
    <div
      ref={painel}
      className="ui-popover"
      role="dialog"
      aria-label={rotulo}
      tabIndex={-1}
      style={{ width: largura }}
    >
      {children}
    </div>,
    document.body,
  );
}
