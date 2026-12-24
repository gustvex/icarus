import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { DEFAULT_EFFORT, DEFAULT_MODEL, EFFORTS, MODELS, modelName } from "./claudeOptions";
import { currentTheme, terminalTheme } from "./themes";

// Modo "perguntas no terminal": as opções aparecem numa tela de terminal.
// Setas ↑ ↓ movem a linha destacada, Enter confirma e segue, Esc cancela.
// Não é um processo real: é só uma tela que lê as teclas.

type Props = {
  onDone: (model: string, effort: string) => void;
  onCancel: () => void;
};

const DIM = "\x1b[90m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";
const REVERSE = "\x1b[7m";

export function TerminalChooser({ onDone, onCancel }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Callbacks em ref: o terminal não deve ser recriado a cada render.
  const cbRef = useRef({ onDone, onCancel });
  cbRef.current = { onDone, onCancel };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      cursorBlink: false,
      fontFamily: 'ui-monospace, Menlo, "SF Mono", monospace',
      fontSize: 13,
      theme: terminalTheme(currentTheme().colors),
    });
    term.open(host);
    term.focus();

    // Estado da escolha, guardado fora do React para o handler de teclas.
    const st = {
      step: 0 as 0 | 1,
      index: Math.max(0, MODELS.findIndex((m) => m.id === DEFAULT_MODEL)),
      model: "",
      done: false,
    };

    const items = () => (st.step === 0 ? MODELS : EFFORTS);

    // Redesenha a tela inteira a cada tecla: simples e sem resíduos de linhas anteriores.
    const draw = () => {
      const list = items();
      let out = "\x1b[2J\x1b[H";
      out += `${BOLD}Icarus${RESET} ${DIM}· ↑ ↓ escolhem · Enter confirma · Esc cancela${RESET}\r\n\r\n`;
      if (st.step === 0) {
        out += `${BOLD}Qual modelo?${RESET}\r\n\r\n`;
      } else {
        out += `${BOLD}Qual esforço?${RESET} ${DIM}para ${modelName(st.model)}${RESET}\r\n\r\n`;
      }
      list.forEach((it, i) => {
        const tag = st.step === 0 && it.id === DEFAULT_MODEL ? `  ${DIM}predefinido${RESET}` : "";
        if (i === st.index) {
          out += `${REVERSE}  ${it.name}  ${RESET}${tag}\r\n`;
        } else {
          out += `  ${it.name}${tag}\r\n`;
        }
      });
      term.write(out);
    };

    const pick = () => {
      if (st.step === 0) {
        st.model = MODELS[st.index].id;
        st.step = 1;
        st.index = Math.max(0, EFFORTS.findIndex((e) => e.id === DEFAULT_EFFORT));
        return draw();
      }
      st.done = true;
      cbRef.current.onDone(st.model, EFFORTS[st.index].id);
    };

    const input = term.onData((data) => {
      if (st.done) return;
      // Esc sozinho (sem sequência depois) cancela.
      if (data === "\x1b") return cbRef.current.onCancel();
      if (data === "\x1b[A" || data === "\x1bOA") {
        const n = items().length;
        st.index = (st.index - 1 + n) % n;
        return draw();
      }
      if (data === "\x1b[B" || data === "\x1bOB") {
        st.index = (st.index + 1) % items().length;
        return draw();
      }
      if (data === "\r" || data === "\n") return pick();
    });

    draw();

    return () => {
      input.dispose();
      term.dispose();
    };
  }, []);

  return (
    <div className="scrim chooser-scrim" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="chooser glass">
        <div className="chooser-head">
          <span className="muted small">Novo terminal · escolha com as setas</span>
          <button className="pill-close" onClick={onCancel} aria-label="Cancelar">
            ×
          </button>
        </div>
        <div className="chooser-term" ref={hostRef} />
      </div>
    </div>
  );
}
