import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import "./ui.css";

/** Há texto cortado dentro do elemento? Só olha quem tem a classe `ui-corte` (o próprio ou os filhos). */
export function estaCortado(raiz: HTMLElement): boolean {
  const alvos = Array.from(raiz.querySelectorAll<HTMLElement>(".ui-corte"));
  if (raiz.classList.contains("ui-corte")) alvos.push(raiz);
  return alvos.some((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1);
}

type DicaProps = {
  /** Texto completo que a dica mostra. Vazio: sem dica. */
  texto: string;
  children: ReactNode;
  /** Só mostra quando algum `.ui-corte` estiver cortado. */
  soCortado?: boolean;
  /** Com `soCortado`: o texto cortado passa a receber foco pelo teclado (para itens sem botão). */
  focavel?: boolean;
  /** Ocupa a largura toda do pai. */
  bloco?: boolean;
  className?: string;
};

const ESPERA_MS = 300;
const MARGEM = 8;

/**
 * Dica opaca, desenhada no <body> (nenhum painel a corta). Abre com o mouse e com o foco do teclado.
 * Em botão desativado, use `desativado` do Botao/BotaoIcone: ele continua focável.
 */
export function Dica({ texto, children, soCortado, focavel, bloco, className }: DicaProps) {
  const [aberta, setAberta] = useState(false);
  const [cortado, setCortado] = useState(false);
  const ancora = useRef<HTMLSpanElement>(null);
  const balao = useRef<HTMLSpanElement>(null);
  const espera = useRef<number | undefined>(undefined);
  const id = useId();

  const fechar = useCallback(() => {
    window.clearTimeout(espera.current);
    setAberta(false);
  }, []);

  const abrir = (atraso: number) => {
    const el = ancora.current;
    if (!el || !texto || (soCortado && !estaCortado(el))) return;
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setAberta(true), atraso);
  };

  useEffect(() => () => window.clearTimeout(espera.current), []);

  // Acompanha o tamanho para saber se o texto cortado precisa entrar na ordem do teclado.
  useLayoutEffect(() => {
    const el = ancora.current;
    if (!el || !soCortado || !focavel) return;
    const medir = () => setCortado(estaCortado(el));
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [soCortado, focavel, texto]);

  useEffect(() => {
    if (!aberta) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("scroll", fechar, true);
    window.addEventListener("resize", fechar);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", fechar, true);
      window.removeEventListener("resize", fechar);
    };
  }, [aberta, fechar]);

  // Posição: acima da âncora; se não couber, abaixo; sempre dentro da janela.
  useLayoutEffect(() => {
    const a = ancora.current;
    const b = balao.current;
    if (!aberta || !a || !b) return;
    const r = a.getBoundingClientRect();
    const larg = b.offsetWidth;
    const alt = b.offsetHeight;
    let topo = r.top - alt - MARGEM;
    if (topo < MARGEM) topo = Math.min(r.bottom + MARGEM, window.innerHeight - alt - MARGEM);
    const centro = r.left + r.width / 2 - larg / 2;
    const esquerda = Math.max(MARGEM, Math.min(centro, window.innerWidth - larg - MARGEM));
    b.style.top = `${topo}px`;
    b.style.left = `${esquerda}px`;
  }, [aberta, texto]);

  const filho =
    aberta && isValidElement(children)
      ? cloneElement(children as ReactElement<{ "aria-describedby"?: string }>, { "aria-describedby": id })
      : children;

  return (
    <span
      ref={ancora}
      role="presentation"
      className={`ui-dica-ancora${bloco ? " ui-bloco" : ""}${className ? ` ${className}` : ""}`}
      tabIndex={soCortado && focavel && cortado ? 0 : undefined}
      onMouseEnter={() => abrir(ESPERA_MS)}
      onMouseLeave={fechar}
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) abrir(0);
      }}
      onBlur={fechar}
      onPointerDown={fechar}
    >
      {filho}
      {aberta &&
        createPortal(
          <span ref={balao} id={id} role="tooltip" className="ui-dica">
            {texto}
          </span>,
          document.body,
        )}
    </span>
  );
}

/** Texto de uma linha que usa o espaço livre; só corta quando não cabe, e a dica mostra tudo. */
export function TextoCortavel({ texto, className }: { texto: string; className?: string }) {
  return (
    <Dica texto={texto} soCortado focavel bloco>
      <span className={`ui-corte${className ? ` ${className}` : ""}`}>{texto}</span>
    </Dica>
  );
}
