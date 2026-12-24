import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { PRESETS } from "./claudeOptions";
import { currentTheme, terminalTheme } from "./themes";

// Seletor do "+" (modo "perguntas no terminal"): uma lista com 4 opções.
// Setas ↑ ↓ movem a linha destacada, Enter abre, Esc cancela.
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

    // Fundo sólido do seletor (mesma variável dos modais). O xterm precisa de um valor literal, então lê a variável.
    const solido = getComputedStyle(host).getPropertyValue("--modal-solid").trim() || "#2a2c33";
    const term = new Terminal({
      cursorBlink: false,
      fontFamily: 'ui-monospace, Menlo, "SF Mono", monospace',
      fontSize: 13,
      theme: { ...terminalTheme(currentTheme().colors), background: solido, cursorAccent: solido },
    });
    term.open(host);
    term.focus();

    // Estado da escolha, guardado fora do React para o handler de teclas. A primeira opção é a padrão.
    const st = { index: 0, done: false };

    // Redesenha a tela inteira a cada tecla: simples e sem resíduos de linhas anteriores.
    const draw = () => {
      let out = "\x1b[2J\x1b[H";
      out += `${BOLD}Abrir com${RESET} ${DIM}· ↑ ↓ escolhem · Enter abre · Esc cancela${RESET}\r\n\r\n`;
      PRESETS.forEach((p, i) => {
        const tag = i === 0 ? `  ${DIM}predefinido${RESET}` : "";
        if (i === st.index) {
          out += `${REVERSE}  ${p.label}  ${RESET}${tag}\r\n`;
        } else {
          out += `  ${p.label}${tag}\r\n`;
        }
      });
      term.write(out);
    };

    const input = term.onData((data) => {
      if (st.done) return;
      // Esc sozinho (sem sequência depois) cancela.
      if (data === "\x1b") return cbRef.current.onCancel();
      if (data === "\x1b[A" || data === "\x1bOA") {
        st.index = (st.index - 1 + PRESETS.length) % PRESETS.length;
        return draw();
      }
      if (data === "\x1b[B" || data === "\x1bOB") {
        st.index = (st.index + 1) % PRESETS.length;
        return draw();
      }
      if (data === "\r" || data === "\n") {
        const p = PRESETS[st.index];
        st.done = true;
        cbRef.current.onDone(p.model, p.effort);
      }
    });

    draw();

    return () => {
      input.dispose();
      term.dispose();
    };
  }, []);

  return (
    <div className="scrim chooser-scrim" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="chooser">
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
