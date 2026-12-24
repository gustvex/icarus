import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { MODELS, type Place } from "./Terminals";

// Modo "perguntas no terminal": as perguntas aparecem numa janela de terminal,
// e você responde digitando. Não abre o Claude Code até as três respostas estarem certas.
// Não é um processo real: é só uma tela que lê o que você digita.

type Props = {
  onDone: (model: string, place: Place) => void;
  onCancel: () => void;
};

const CYAN = "\x1b[36m";
const DIM = "\x1b[90m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";
const RED = "\x1b[31m";

export function TerminalChooser({ onDone, onCancel }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Callbacks em ref: o terminal não deve ser recriado (e a conversa apagada) a cada render.
  const cbRef = useRef({ onDone, onCancel });
  cbRef.current = { onDone, onCancel };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, Menlo, "SF Mono", monospace',
      fontSize: 13,
      theme: { background: "#16181d", foreground: "#d7dae0", cursor: "#7aa2f7", selectionBackground: "#3a4150" },
    });
    term.open(host);
    term.focus();

    // Estado da conversa, guardado fora do React para o handler de teclas.
    const st = { step: 0, line: "", model: "" as string, lastError: false };

    const write = (s: string) => term.write(s.replace(/\n/g, "\r\n"));

    const ask = () => {
      if (st.step === 0) {
        write(`${BOLD}Abrir um terminal com o Claude Code?${RESET} ${DIM}(s/n)${RESET}\n`);
      } else if (st.step === 1) {
        write(`\n${BOLD}Qual modelo?${RESET} ${DIM}Digite o número.${RESET}\n`);
        MODELS.forEach((m, i) => write(`  ${CYAN}${i + 1}${RESET}  ${m.name}  ${DIM}${m.id}${RESET}\n`));
      } else {
        write(`\n${BOLD}Onde abrir?${RESET} ${DIM}Digite o número.${RESET}\n`);
        write(`  ${CYAN}1${RESET}  Nova aba (terminais em pontinhos)\n`);
        write(`  ${CYAN}2${RESET}  Painel embaixo (como o VS Code)\n`);
      }
      write(`${CYAN}›${RESET} `);
    };

    const fail = (msg: string) => {
      write(`${RED}${msg}${RESET}\n`);
      ask();
    };

    const submit = () => {
      if (st.step === 3) return; // já respondeu tudo
      const answer = st.line.trim().toLowerCase();
      st.line = "";
      write("\n");
      if (st.step === 0) {
        if (answer === "s" || answer === "sim") {
          st.step = 1;
          return ask();
        }
        if (answer === "n" || answer === "não" || answer === "nao") return cbRef.current.onCancel();
        return fail("Digite s para continuar ou n para cancelar.");
      }
      if (st.step === 1) {
        const idx = Number(answer) - 1;
        if (!Number.isInteger(idx) || idx < 0 || idx >= MODELS.length) {
          return fail(`Digite um número de 1 a ${MODELS.length}.`);
        }
        st.model = MODELS[idx].id;
        st.step = 2;
        return ask();
      }
      if (answer === "1" || answer === "2") {
        st.step = 3;
        cbRef.current.onDone(st.model, answer === "1" ? "tab" : "bottom");
        return;
      }
      fail("Digite 1 para nova aba ou 2 para o painel embaixo.");
    };

    const input = term.onData((data) => {
      // Esc sozinho cancela; setas e outras teclas começam com Esc e são ignoradas.
      if (data === "\x1b") return cbRef.current.onCancel();
      for (const ch of data) {
        if (st.step === 3) return;
        if (ch === "\r" || ch === "\n") {
          submit();
        } else if (ch === "\x7f") {
          if (st.line.length) {
            st.line = st.line.slice(0, -1);
            write("\b \b");
          }
        } else if (ch >= " ") {
          st.line += ch;
          write(ch);
        }
      }
    });

    write(`${BOLD}minicode${RESET} ${DIM}· Esc cancela a qualquer momento${RESET}\n\n`);
    ask();

    return () => {
      input.dispose();
      term.dispose();
    };
  }, []);

  return (
    <div className="scrim chooser-scrim" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="chooser glass">
        <div className="chooser-head">
          <span className="muted small">Novo terminal · responda no teclado</span>
          <button className="pill-close" onClick={onCancel} aria-label="Cancelar">
            ×
          </button>
        </div>
        <div className="chooser-term" ref={hostRef} />
      </div>
    </div>
  );
}
