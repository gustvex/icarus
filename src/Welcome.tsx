import { IcarusMark } from "./Brand";
import { SHORTCUTS, tooltip } from "./commands";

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
        <button className="primary" onClick={onOpenFolder} title={tooltip("Abrir pasta")}>
          Abrir pasta
        </button>
        <button
          disabled
          title="Abra uma pasta primeiro: o terminal começa dentro dela"
        >
          Novo terminal
        </button>
        <button onClick={onOpenPalette} title={tooltip("Lista de comandos", SHORTCUTS.palette)}>
          Comandos <kbd>{SHORTCUTS.palette}</kbd>
        </button>
      </div>
    </section>
  );
}
