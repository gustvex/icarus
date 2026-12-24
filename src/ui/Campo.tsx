import { useId, type ComponentPropsWithRef } from "react";
import "./ui.css";

type Comum = {
  /** Nome do campo. Fica visível, a menos que `rotuloOculto`. */
  rotulo: string;
  rotuloOculto?: boolean;
  ajuda?: string;
  erro?: string;
};

type Linha = Comum & ComponentPropsWithRef<"input"> & { multilinha?: false; busca?: boolean };
type Varias = Comum & ComponentPropsWithRef<"textarea"> & { multilinha: true; busca?: never };

/** Campo de texto afundado, de 36 px (ou várias linhas com `multilinha`). */
export function Campo(props: Linha | Varias) {
  const gerado = useId();
  const { rotulo, rotuloOculto, ajuda, erro, className, id = gerado, ...resto } = props;
  const nota = erro ?? ajuda;
  const comum = {
    id,
    "aria-invalid": erro ? true : undefined,
    "aria-describedby": nota ? `${id}-nota` : undefined,
  };
  let controle;
  if (resto.multilinha) {
    const { multilinha: _m, busca: _b, ...area } = resto;
    controle = <textarea rows={2} {...area} {...comum} className="ui-campo ui-campo-area" />;
  } else {
    const { multilinha: _m, busca, ...entrada } = resto;
    controle = <input type="text" {...entrada} {...comum} className={`ui-campo${busca ? " ui-campo-busca" : ""}`} />;
  }
  return (
    <div className={`ui-campo-caixa${className ? ` ${className}` : ""}`}>
      <label htmlFor={id} className={rotuloOculto ? "ui-so-leitor" : "ui-rotulo"}>
        {rotulo}
      </label>
      {controle}
      {nota && (
        <p id={`${id}-nota`} className={erro ? "ui-nota ui-nota-erro" : "ui-nota"}>
          {nota}
        </p>
      )}
    </div>
  );
}
