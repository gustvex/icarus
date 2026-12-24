import { IcarusMark } from "./Brand";
import { SHORTCUTS, rotuloAtalho } from "./commands";
import { Botao } from "./ui";

type Props = {
  onOpenFolder: () => void;
  onOpenPalette: () => void;
};

/** Tela inicial, mostrada quando nenhuma pasta está aberta. */
export function Welcome({ onOpenFolder, onOpenPalette }: Props) {
  return (
    <section className="welcome" aria-label="Início">
      <IcarusMark size={160} />
      <h1>Comece seu voo.</h1>
      <p className="welcome-sub">Abra uma pasta e escreva o próximo projeto, sem distrações.</p>
      <div className="welcome-actions">
        <Botao variante="primario" tamanho="g" onClick={onOpenFolder}>
          Abrir pasta
        </Botao>
        <Botao tamanho="g" desativado dica="Abra uma pasta primeiro: o terminal começa dentro dela">
          Novo terminal
        </Botao>
        <Botao tamanho="g" onClick={onOpenPalette}>
          Comandos <kbd>{rotuloAtalho(SHORTCUTS.palette)}</kbd>
        </Botao>
      </div>
    </section>
  );
}
