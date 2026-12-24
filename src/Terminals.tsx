import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { subscribeTerm } from "./terminalBus";
import { currentTheme, subscribeTheme, terminalTheme } from "./themes";
import { DEFAULT_EFFORT, DEFAULT_MODEL, EFFORTS, MODELS, isShell, modelName, sessionName } from "./claudeOptions";
import { ModelPicker } from "./ModelPicker";
import { Mascote, type Estado, type Forma } from "./Mascote";
import "./Terminais.css";

/** `forma` é o mascote deste terminal; `papel` marca o orquestrador (um só por vez, na primeira aba). */
export type TermInfo = {
  id: string;
  model: string;
  effort: string;
  ended: boolean;
  forma: Forma;
  papel?: "orquestrador";
};

export function TerminalPane({ id, active }: { id: string; active: boolean }) {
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
  onOpenOrquestrador: () => void;
  onOpenSimples: () => void;
  /** Estado de cada terminal (trabalhando, parado, erro); padrão: parado. */
  estados?: Record<string, Estado>;
};

/** Estado vazio (tela 09 com os botões da 11b): terminal de traço, mascote e as duas ações. */
function TerminalVazio({ onOrquestrador, onSimples }: { onOrquestrador: () => void; onSimples: () => void }) {
  return (
    <div className="term-vazio">
      <svg className="term-vazio-icone" width={112} height={112} viewBox="0 0 112 112" fill="none" aria-hidden="true">
        <rect x={6} y={6} width={100} height={100} rx={14} stroke="currentColor" strokeWidth={2.5} />
        <path d="M34 42 L50 56 L34 70" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        <path d="M58 72 H80" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
      </svg>
      <Mascote forma="quadrado-grafite" tamanho={96} />
      <h2>Nenhum terminal aberto</h2>
      <p className="muted small">
        O orquestrador divide a tarefa e abre os terminais filhos aqui embaixo.
        <br />
        Você acompanha cada um pelas abas e pelo editor ao lado.
      </p>
      <div className="term-vazio-acoes">
        <button className="term-vazio-principal" onClick={onOrquestrador}>
          Abrir orquestrador
        </button>
        <button onClick={onSimples}>Terminal simples</button>
      </div>
    </div>
  );
}

/**
 * Abas (uma por terminal) e os terminais lado a lado: cada um com cabeçalho próprio.
 * O terminal Claude traz o seletor de modelo e esforço no cabeçalho; o terminal comum não.
 */
export function TerminalSurface({
  sessions,
  activeId,
  onSelect,
  onAdd,
  onClose,
  onChangeModel,
  onChangeEffort,
  onOpenOrquestrador,
  onOpenSimples,
  estados = {},
}: SurfaceProps) {
  // Terminais comuns à esquerda e Claude à direita, na mesma faixa; dentro de cada grupo segue a criação.
  const panes = [
    ...sessions.filter((s) => isShell(s.model)),
    ...sessions.filter((s) => !isShell(s.model)),
  ];

  return (
    <div className="term-surface">
      <div className="term-bar">
        <div className="term-pills" role="tablist">
          {sessions.map((s) => {
            const name = sessionName(s.model);
            return (
              <div
                key={s.id}
                role="tab"
                aria-selected={s.id === activeId}
                className={`term-pill ${s.id === activeId ? "active" : ""}`}
                onClick={() => onSelect(s.id)}
              >
                <Mascote forma={s.forma} tamanho={20} variante="aba" estado={estados[s.id] ?? "parado"} />
                <span className={`dot ${s.ended ? "ended" : "live"}`} />
                <span>{name}</span>
                <button
                  className="pill-close"
                  aria-label={`Fechar ${name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(s.id);
                  }}
                >
                  ×
                </button>
              </div>
            );
          })}
          <button className="pill-add" onClick={onAdd} aria-label="Novo terminal" title="Novo terminal">
            +
          </button>
        </div>
      </div>
      <div className="term-body">
        {sessions.length === 0 && (
          <TerminalVazio onOrquestrador={onOpenOrquestrador} onSimples={onOpenSimples} />
        )}
        {sessions.length > 0 && (
          <div className="term-row">
            {panes.map((s) => {
              const name = sessionName(s.model);
              const isActive = s.id === activeId;
              return (
                <section
                  key={s.id}
                  className={`term-pane ${isActive ? "active" : ""}`}
                  aria-label={name}
                  onMouseDown={() => onSelect(s.id)}
                >
                  <header className="term-pane-head">
                    <Mascote forma={s.forma} tamanho={24} estado={estados[s.id] ?? "parado"} />
                    <span className={`dot ${s.ended ? "ended" : "live"}`} />
                    <span className="term-pane-title">{name}</span>
                    {!isShell(s.model) && (
                      <ModelPicker
                        key={s.id}
                        model={s.model}
                        effort={s.effort}
                        onModel={(model) => onChangeModel(s.id, model)}
                        onEffort={(effort) => onChangeEffort(s.id, effort)}
                      />
                    )}
                    <button
                      className="pill-close"
                      aria-label={`Fechar ${name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onClose(s.id);
                      }}
                    >
                      ×
                    </button>
                  </header>
                  <div className="term-slot">
                    <TerminalPane id={s.id} active={isActive} />
                  </div>
                </section>
              );
            })}
          </div>
        )}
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
