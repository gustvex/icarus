import { useRef } from "react";
import { SHORTCUTS, tooltip } from "./commands";
import { Icon } from "./Icons";
import { Botao, BotaoIcone, MenuSegmentado, Popover } from "./ui";

/** "terminal" (padrão): as perguntas aparecem dentro de um terminal. "tela": janela com botões, só em Ajustes. */
export type AskMode = "tela" | "terminal";

const MODOS: { id: AskMode; rotulo: string }[] = [
  { id: "tela", rotulo: "Na tela" },
  { id: "terminal", rotulo: "No terminal" },
];

const EXPLICACAO: Record<AskMode, string> = {
  tela: "Janela com lista para escolher",
  terminal: "Lista com setas dentro de um terminal",
};

type Props = {
  /** Classe extra da faixa (tela cheia do Grafo). */
  className?: string;
  compacta?: boolean;
  aberto: boolean;
  onAlternar: () => void;
  onFechar: () => void;
  podeTerminal: boolean;
  onComandos: () => void;
  onNovoTerminal: () => void;
  modo: AskMode;
  onModo: (modo: AskMode) => void;
  onTemas: () => void;
};

/** Comandos, Novo terminal e Ajustes, na base da barra lateral (ou da aba Grafo em tela cheia). */
export function RodapeAjustes({
  className,
  compacta,
  aberto,
  onAlternar,
  onFechar,
  podeTerminal,
  onComandos,
  onNovoTerminal,
  modo,
  onModo,
  onTemas,
}: Props) {
  const botaoAjustes = useRef<HTMLButtonElement>(null);
  return (
    <div className={`sidebar-foot${className ? ` ${className}` : ""}${compacta ? " compact" : ""}`}>
      <BotaoIcone
        rotulo="Lista de comandos"
        dica={tooltip("Lista de comandos", SHORTCUTS.palette)}
        tamanho="g"
        icone={<Icon name="command" />}
        onClick={onComandos}
      />
      <BotaoIcone
        rotulo="Novo terminal"
        dica={podeTerminal ? tooltip("Novo terminal", SHORTCUTS.newTerminal) : "Abra uma pasta primeiro"}
        tamanho="g"
        icone={<Icon name="plus" />}
        desativado={!podeTerminal}
        onClick={onNovoTerminal}
      />
      <BotaoIcone
        ref={botaoAjustes}
        rotulo="Ajustes"
        tamanho="g"
        icone={<Icon name="gear" />}
        aria-expanded={aberto}
        onClick={onAlternar}
      />
      <Popover aberto={aberto} onFechar={onFechar} ancora={botaoAjustes} rotulo="Ajustes" largura={280}>
        <div className="ajustes">
          <span className="ajustes-titulo">Perguntas ao abrir terminal</span>
          <MenuSegmentado rotulo="Perguntas ao abrir terminal" itens={MODOS} valor={modo} onMudar={onModo} esticar />
          <p className="ui-nota">{EXPLICACAO[modo]}</p>
          <Botao bloco dica="Cores do app, do editor e do terminal" onClick={onTemas}>
            Temas...
          </Botao>
        </div>
      </Popover>
    </div>
  );
}
