import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dica } from "./Dica";
import "./ui.css";

export type ItemMenu<T extends string> = {
  id: T;
  rotulo: string;
  /** Usado quando os rótulos não cabem. Sem ícone em todos, o menu rola em vez de cortar. */
  icone?: ReactNode;
};

type Densidade = "normal" | "compacto" | "texto" | "icones";

type Props<T extends string> = {
  itens: ItemMenu<T>[];
  valor: T;
  onMudar: (id: T) => void;
  /** Nome do menu para leitor de tela. */
  rotulo: string;
  /** "g": pílula de 40 px (menu principal). "m": 36 px (menu dentro de painel). */
  tamanho?: "m" | "g";
  /** Os itens dividem a largura toda. */
  esticar?: boolean;
};

/**
 * Menu principal do Icarus: pílula com o item ativo afundado. Os rótulos nunca cortam nem quebram:
 * sem espaço (o do próprio menu, não o da janela) ele aperta o espaçamento, depois tira os ícones para
 * manter os nomes legíveis e, só então, mostra apenas ícones com o nome na Dica.
 */
export function MenuSegmentado<T extends string>({ itens, valor, onMudar, rotulo, tamanho = "g", esticar }: Props<T>) {
  const caixa = useRef<HTMLDivElement>(null);
  const reguaNormal = useRef<HTMLDivElement>(null);
  const reguaCompacta = useRef<HTMLDivElement>(null);
  const reguaTexto = useRef<HTMLDivElement>(null);
  const botoes = useRef(new Map<T, HTMLButtonElement>());
  const [densidade, setDensidade] = useState<Densidade>("normal");
  const temIcones = itens.every((i) => i.icone);
  const chave = itens.map((i) => i.rotulo).join("|");

  // Réguas invisíveis dão a largura natural de cada densidade, sem piscar nem entrar em laço.
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      const livre = el.clientWidth;
      if (livre === 0) return;
      if ((reguaNormal.current?.offsetWidth ?? 0) <= livre) setDensidade("normal");
      else if ((reguaCompacta.current?.offsetWidth ?? 0) <= livre || !temIcones) setDensidade("compacto");
      else if ((reguaTexto.current?.offsetWidth ?? 0) <= livre) setDensidade("texto");
      else setDensidade("icones");
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    document.fonts?.ready.then(medir);
    return () => observador.disconnect();
  }, [chave, temIcones, tamanho]);

  const teclas = (e: KeyboardEvent) => {
    const atual = itens.findIndex((i) => i.id === valor);
    let proximo: number;
    if (e.key === "ArrowRight") proximo = (atual + 1) % itens.length;
    else if (e.key === "ArrowLeft") proximo = (atual - 1 + itens.length) % itens.length;
    else if (e.key === "Home") proximo = 0;
    else if (e.key === "End") proximo = itens.length - 1;
    else return;
    e.preventDefault();
    const id = itens[proximo].id;
    onMudar(id);
    botoes.current.get(id)?.focus();
  };

  const conteudo = (i: ItemMenu<T>, d: Densidade) => (
    <>
      {i.icone && d !== "texto" && (
        <span className="ui-seg-icone" aria-hidden="true">
          {i.icone}
        </span>
      )}
      {d !== "icones" && <span>{i.rotulo}</span>}
    </>
  );

  const regua = (ref: typeof reguaNormal, d: Densidade) => (
    <div ref={ref} className={`ui-seg ui-seg-${tamanho} ui-seg-${d} ui-seg-regua`}>
      {itens.map((i) => (
        <span key={i.id} className="ui-seg-item">
          {conteudo(i, d)}
        </span>
      ))}
    </div>
  );

  return (
    <div ref={caixa} className="ui-seg-caixa">
      <div className="ui-seg-reguas" aria-hidden="true">
        {regua(reguaNormal, "normal")}
        {regua(reguaCompacta, "compacto")}
        {regua(reguaTexto, "texto")}
      </div>
      <div
        className={`ui-seg ui-seg-${tamanho} ui-seg-${densidade}${esticar ? " ui-seg-esticado" : ""}`}
        role="tablist"
        aria-label={rotulo}
        onKeyDown={teclas}
      >
        {itens.map((i) => {
          const ativo = i.id === valor;
          return (
            <Dica key={i.id} texto={densidade === "icones" ? i.rotulo : ""} className="ui-seg-vaga">
              <button
                type="button"
                role="tab"
                aria-selected={ativo}
                aria-label={i.rotulo}
                tabIndex={ativo ? 0 : -1}
                className={`ui-seg-item${ativo ? " ui-ativo" : ""}`}
                onClick={() => onMudar(i.id)}
                ref={(el) => {
                  if (el) botoes.current.set(i.id, el);
                  else botoes.current.delete(i.id);
                }}
              >
                {conteudo(i, densidade)}
              </button>
            </Dica>
          );
        })}
      </div>
    </div>
  );
}
