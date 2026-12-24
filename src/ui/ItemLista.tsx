import type { ComponentPropsWithRef, ReactNode } from "react";
import { Dica } from "./Dica";
import "./ui.css";

export function Lista({ className, ...resto }: ComponentPropsWithRef<"ul">) {
  return <ul {...resto} className={`ui-lista${className ? ` ${className}` : ""}`} />;
}

type Props = {
  /** Texto principal (conteúdo do usuário: branch, commit, arquivo, título de PR). */
  titulo: string;
  /** Segunda linha, menor. */
  sub?: string;
  /** Ícone, bolinha ou selo à esquerda. */
  inicio?: ReactNode;
  /** Dados ou botões à direita. Nunca são cortados. */
  fim?: ReactNode;
  /** Torna a linha clicável. */
  onClick?: () => void;
  selecionado?: boolean;
  /** Texto da dica quando cortar; por padrão, título e segunda linha. */
  textoCompleto?: string;
};

/** Linha de lista: o texto usa todo o espaço livre; só corta quando não cabe, e a dica mostra tudo. */
export function ItemLista({ titulo, sub, inicio, fim, onClick, selecionado, textoCompleto }: Props) {
  const miolo = (
    <>
      {inicio && <span className="ui-item-inicio">{inicio}</span>}
      <span className="ui-item-textos">
        <span className="ui-item-titulo ui-corte">{titulo}</span>
        {sub && <span className="ui-item-sub ui-corte">{sub}</span>}
      </span>
    </>
  );
  return (
    <li className={`ui-item${selecionado ? " ui-ativo" : ""}${onClick ? " ui-clicavel" : ""}`}>
      <Dica
        texto={textoCompleto ?? (sub ? `${titulo} · ${sub}` : titulo)}
        soCortado
        focavel={!onClick}
        className="ui-item-ancora"
      >
        {onClick ? (
          <button type="button" className="ui-item-principal" aria-current={selecionado || undefined} onClick={onClick}>
            {miolo}
          </button>
        ) : (
          <span className="ui-item-principal">{miolo}</span>
        )}
      </Dica>
      {fim && <span className="ui-item-fim">{fim}</span>}
    </li>
  );
}
