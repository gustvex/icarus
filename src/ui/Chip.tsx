import type { ReactNode } from "react";
import { Dica } from "./Dica";
import "./ui.css";

type Props = {
  texto: string;
  tom?: "neutro" | "destaque" | "sucesso" | "erro";
  icone?: ReactNode;
};

/** Etiqueta de 28 px. Encolhe só quando falta espaço, e aí a dica mostra o texto inteiro. */
export function Chip({ texto, tom = "neutro", icone }: Props) {
  return (
    <Dica texto={texto} soCortado focavel>
      <span className={`ui-chip ui-chip-${tom}`}>
        {icone && (
          <span className="ui-botao-icone" aria-hidden="true">
            {icone}
          </span>
        )}
        <span className="ui-corte">{texto}</span>
      </span>
    </Dica>
  );
}
