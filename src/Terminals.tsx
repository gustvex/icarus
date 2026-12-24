import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { subscribeTerm } from "./terminalBus";
import { currentTheme, subscribeTheme, terminalTheme } from "./themes";
import { DEFAULT_EFFORT, DEFAULT_MODEL, EFFORTS, MODELS, modelName } from "./claudeOptions";
import { ModelPicker } from "./ModelPicker";

export type TermInfo = { id: string; model: string; effort: string; ended: boolean };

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
      theme: terminalTheme(currentTheme().colors),
    });
    const unsubTheme = subscribeTheme(() => {
      term.options.theme = terminalTheme(currentTheme().colors);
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
      unsubTheme();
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
  sessions: TermInfo[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
  onChangeModel: (id: string, model: string) => void;
  onChangeEffort: (id: string, effort: string) => void;
};

/** Pontinhos (uma pílula por terminal), seletor de modelo do terminal ativo e o terminal. */
export function TerminalSurface({
  sessions,
  activeId,
  onSelect,
  onAdd,
  onClose,
  onChangeModel,
  onChangeEffort,
}: SurfaceProps) {
  const active = sessions.find((s) => s.id === activeId) ?? null;
  return (
    <div className="term-surface">
      <div className="term-bar">
        <div className="term-pills" role="tablist">
          {sessions.map((s) => (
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
        {active && (
          <ModelPicker
            key={active.id}
            model={active.model}
            effort={active.effort}
            onModel={(model) => onChangeModel(active.id, model)}
            onEffort={(effort) => onChangeEffort(active.id, effort)}
          />
        )}
      </div>
      <div className="term-body">
        {sessions.length === 0 && (
          <div className="empty">
            <p>Nenhum terminal aberto.</p>
            <p className="muted small">Clique em + para abrir o Claude Code num terminal.</p>
          </div>
        )}
        {sessions.map((s) => (
          <div key={s.id} className={`term-slot ${s.id === activeId ? "active" : ""}`}>
            <TerminalPane id={s.id} active={s.id === activeId} />
          </div>
        ))}
      </div>
    </div>
  );
}

type ListProps<T extends { id: string; name: string }> = {
  items: T[];
  index: number;
  defaultId?: string;
  onHover: (i: number) => void;
  onPick: (i: number) => void;
};

/** Lista de opções com a linha atual destacada. Teclado é tratado pelo dono do componente. */
function ChoiceList<T extends { id: string; name: string }>({ items, index, defaultId, onHover, onPick }: ListProps<T>) {
  return (
    <div className="choice-list" role="listbox">
      {items.map((it, i) => (
        <button
          key={it.id}
          role="option"
          aria-selected={i === index}
          className={`choice-row ${i === index ? "active" : ""}`}
          onMouseEnter={() => onHover(i)}
          onClick={() => onPick(i)}
        >
          <span className="choice-row-name">{it.name}</span>
          {it.id === defaultId && <span className="model-tag">predefinido</span>}
        </button>
      ))}
    </div>
  );
}

type LauncherProps = {
  onCancel: () => void;
  onConfirm: (model: string, effort: string) => void;
};

/**
 * Modal com duas listas: modelo, depois esforço. Setas movem a linha destacada,
 * Enter confirma e segue; Esc cancela. Nada é digitado.
 */
export function TerminalLauncher({ onCancel, onConfirm }: LauncherProps) {
  const [step, setStep] = useState<0 | 1>(0);
  const [index, setIndex] = useState(() => Math.max(0, MODELS.findIndex((m) => m.id === DEFAULT_MODEL)));
  const [model, setModel] = useState("");

  const items = step === 0 ? MODELS : EFFORTS;

  const pick = (i: number) => {
    if (step === 0) {
      setModel(MODELS[i].id);
      setStep(1);
      setIndex(Math.max(0, EFFORTS.findIndex((e) => e.id === DEFAULT_EFFORT)));
    } else {
      onConfirm(model, EFFORTS[i].id);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => (i + 1) % items.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => (i - 1 + items.length) % items.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        pick(index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // pick depende de step/model; a lista de dependências cobre o estado usado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCancel, step, index, model]);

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
          <p className="muted small">
            {step === 0 ? "Escolha o modelo." : `Escolha o esforço para ${modelName(model)}.`}
          </p>
        </div>

        <section className="modal-section">
          <div className="step-label">
            <span>{step + 1}</span> {step === 0 ? "Modelo" : "Esforço"}
          </div>
          <ChoiceList
            items={step === 0 ? MODELS : EFFORTS}
            index={index}
            defaultId={step === 0 ? DEFAULT_MODEL : undefined}
            onHover={setIndex}
            onPick={pick}
          />
        </section>

        <footer className="modal-foot">
          <span className="muted small">↑ ↓ escolhem · Enter confirma · Esc cancela</span>
          <button onClick={onCancel}>Cancelar</button>
        </footer>
      </div>
    </div>
  );
}
