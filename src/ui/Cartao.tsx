import type { ComponentPropsWithRef, ReactNode } from "react";
import "./ui.css";

type Props = Omit<ComponentPropsWithRef<"section">, "title"> & {
  titulo?: string;
  /** Botão ou texto à direita do título. */
  acao?: ReactNode;
  variante?: "elevado" | "afundado";
};

export function Cartao({ titulo, acao, variante = "elevado", className, children, ...resto }: Props) {
  return (
    <section {...resto} className={`ui-cartao ui-cartao-${variante}${className ? ` ${className}` : ""}`}>
      {(titulo || acao) && (
        <header className="ui-cartao-topo">
          {titulo && <h3 className="ui-titulo">{titulo}</h3>}
          {acao}
        </header>
      )}
      {children}
    </section>
  );
}
