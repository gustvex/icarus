import type { ComponentPropsWithRef, ReactNode } from "react";
import { Dica } from "./Dica";
import "./ui.css";

export type Tamanho = "p" | "m" | "g";

type BaseProps = Omit<ComponentPropsWithRef<"button">, "disabled"> & {
  /** Desativado. Com `dica`, o botão segue focável para a dica explicar o motivo. */
  desativado?: boolean;
  dica?: string;
};

/** Botão nativo comum a Botao e BotaoIcone: cuida do desativado e da dica. */
export function BotaoBase({ desativado, dica, onClick, type = "button", bloco, ...resto }: BaseProps & { bloco?: boolean }) {
  const botao = (
    <button
      {...resto}
      type={type}
      disabled={desativado && !dica}
      aria-disabled={desativado || undefined}
      onClick={(e) => {
        if (desativado) e.preventDefault();
        else onClick?.(e);
      }}
    />
  );
  if (!dica) return botao;
  return (
    <Dica texto={dica} bloco={bloco}>
      {botao}
    </Dica>
  );
}

type Props = BaseProps & {
  variante?: "padrao" | "primario" | "fantasma" | "perigo";
  /** Altura: p 28, m 36, g 40. */
  tamanho?: Tamanho;
  icone?: ReactNode;
  /** Ocupa a largura toda. */
  bloco?: boolean;
};

export function Botao({ variante = "padrao", tamanho = "m", icone, bloco, className, children, ...resto }: Props) {
  return (
    <BotaoBase
      {...resto}
      bloco={bloco}
      className={`ui-botao ui-${tamanho} ui-botao-${variante}${bloco ? " ui-bloco" : ""}${className ? ` ${className}` : ""}`}
    >
      {icone && (
        <span className="ui-botao-icone" aria-hidden="true">
          {icone}
        </span>
      )}
      {children}
    </BotaoBase>
  );
}
