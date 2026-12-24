import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { subscribeTerm } from "./terminalBus";

export type Place = "tab" | "bottom";
export type TermInfo = { id: string; model: string; place: Place; ended: boolean };

// Modelos oferecidos no modal. O ID vai direto para `claude --model <id>`.
export const MODELS = [
  { id: "claude-opus-5-6", name: "Opus 5.6" },
  { id: "claude-sonnet-5-6", name: "Sonnet 5.6" },
  { id: "claude-haiku-5-5", name: "Haiku 5.5" },
  { id: "claude-fable-5-2", name: "Fable 5.2" },
];

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id;

function TerminalPane({ id, active }: { id: string; active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      cursorBlink: true,
      fontFamily: 'ui-monospace, Menlo, "SF Mono", monospace',
      fontSize: 13,
      scrollback: 5000,
      theme: {
        background: "#16181d",
        foreground: "#d7dae0",
        cursor: "#7aa2f7",
        selectionBackground: "#3a4150",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;

    const unsub = subscribeTerm(id, {
      data: (bytes) => term.write(bytes),
      exit: () => term.write("\r\n\x1b[90m[sessão encerrada]\x1b[0m\r\n"),
    });

    const input = term.onData((data) => {
      invoke("term_write", { id, data }).catch(() => {});
    });

    // Ajusta o tamanho do terminal quando a área muda (janela, painel, aba escondida).
    const sync = () => {
      if (host.offsetWidth === 0 || host.offsetHeight === 0) return;
      try {
        fit.fit();
      } catch {
        return;
      }
      invoke("term_resize", { id, cols: term.cols, rows: term.rows }).catch(() => {});
    };
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    sync();

    return () => {
      observer.disconnect();
      input.dispose();
      unsub();
      term.dispose();
      termRef.current = null;
    };
  }, [id]);

  useEffect(() => {
    if (active) termRef.current?.focus();
  }, [active]);

  return <div className="term-host" ref={hostRef} />;
}

type SurfaceProps = {
  place: Place;
  sessions: TermInfo[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
};

/** Pontinhos (uma pílula por terminal), botão + e o terminal ativo. */
export function TerminalSurface({ place, sessions, activeId, onSelect, onAdd, onClose }: SurfaceProps) {
  const mine = sessions.filter((s) => s.place === place);
  return (
    <div className="term-surface">
      <div className="term-pills" role="tablist">
        {mine.map((s) => (
          <div
            key={s.id}
            role="tab"
            aria-selected={s.id === activeId}
            className={`term-pill ${s.id === activeId ? "active" : ""}`}
            onClick={() => onSelect(s.id)}
          >
            <span className={`dot ${s.ended ? "ended" : "live"}`} />
            <span>{modelName(s.model)}</span>
            <button
              className="pill-close"
              aria-label={`Fechar terminal ${modelName(s.model)}`}
              onClick={(e) => {
                e.stopPropagation();
                onClose(s.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        <button className="pill-add" onClick={onAdd} aria-label="Novo terminal" title="Novo terminal">
          +
        </button>
      </div>
      <div className="term-body">
        {mine.length === 0 && (
          <div className="empty">
            <p>Nenhum terminal aberto.</p>
            <p className="muted small">Clique em + para abrir o Claude Code num terminal.</p>
          </div>
        )}
        {mine.map((s) => (
          <div key={s.id} className={`term-slot ${s.id === activeId ? "active" : ""}`}>
            <TerminalPane id={s.id} active={s.id === activeId} />
          </div>
        ))}
      </div>
    </div>
  );
}

type LauncherProps = {
  onCancel: () => void;
  onConfirm: (model: string, place: Place) => void;
};

/** Modal que sempre pergunta o modelo e onde abrir. Nada é pré-selecionado. */
export function TerminalLauncher({ onCancel, onConfirm }: LauncherProps) {
  const [model, setModel] = useState<string | null>(null);
  const [place, setPlace] = useState<Place | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const ready = model !== null && place !== null;

  return (
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal glass" role="dialog" aria-modal="true" aria-labelledby="launch-title">
        <div>
          <h2 id="launch-title">Novo terminal com Claude Code</h2>
          <p className="muted small">Escolha o modelo e onde o terminal abre.</p>
        </div>

        <section className="modal-section">
          <div className="step-label">
            <span>1</span> Modelo
          </div>
          <div className="choice-grid models">
            {MODELS.map((m) => (
              <button
                key={m.id}
                role="radio"
                aria-checked={model === m.id}
                className={`choice ${model === m.id ? "picked" : ""}`}
                onClick={() => setModel(m.id)}
              >
                <span className="choice-title">{m.name}</span>
                <code className="choice-sub">{m.id}</code>
              </button>
            ))}
          </div>
        </section>

        <section className="modal-section">
          <div className="step-label">
            <span>2</span> Onde abrir
          </div>
          <div className="choice-grid places">
            <button
              role="radio"
              aria-checked={place === "tab"}
              className={`choice ${place === "tab" ? "picked" : ""}`}
              onClick={() => setPlace("tab")}
            >
              <span className="choice-title">Nova aba</span>
              <span className="choice-sub">Uma aba só de terminais, com um ponto por sessão</span>
            </button>
            <button
              role="radio"
              aria-checked={place === "bottom"}
              className={`choice ${place === "bottom" ? "picked" : ""}`}
              onClick={() => setPlace("bottom")}
            >
              <span className="choice-title">Painel embaixo</span>
              <span className="choice-sub">Como o VS Code, ao lado do editor</span>
            </button>
          </div>
        </section>

        <footer className="modal-foot">
          <button onClick={onCancel}>Cancelar</button>
          <button
            className="primary"
            disabled={!ready}
            onClick={() => {
              if (model && place) onConfirm(model, place);
            }}
          >
            Abrir terminal
          </button>
        </footer>
      </div>
    </div>
  );
}
