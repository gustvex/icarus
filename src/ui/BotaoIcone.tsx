import type { ComponentPropsWithRef, ReactNode } from "react";
import { BotaoBase, type Tamanho } from "./Botao";
import "./ui.css";

type Props = Omit<ComponentPropsWithRef<"button">, "disabled" | "aria-label" | "children"> & {
  /** Nome do botão: vira o rótulo de acessibilidade e a dica. */
  rotulo: string;
  icone: ReactNode;
  tamanho?: Tamanho;
  /** Marcado (afundado, no acento). Passar o valor também anuncia `aria-pressed`. */
  ativo?: boolean;
  desativado?: boolean;
  /** Texto da dica, quando for diferente do rótulo. */
  dica?: string;
};

export function BotaoIcone({ rotulo, icone, tamanho = "m", ativo, dica, className, ...resto }: Props) {
  return (
    <BotaoBase
      {...resto}
      dica={dica ?? rotulo}
      aria-label={rotulo}
      aria-pressed={ativo}
      className={`ui-botao ui-botao-icone-so ui-${tamanho} ui-botao-padrao${ativo ? " ui-ativo" : ""}${className ? ` ${className}` : ""}`}
    >
      <span className="ui-botao-icone" aria-hidden="true">
        {icone}
      </span>
    </BotaoBase>
  );
}
