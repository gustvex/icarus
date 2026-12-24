import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { saiuComErro, subscribeTerm, ultimaSaidaDe } from "./terminalBus";
import { currentTheme, subscribeTheme, terminalTheme } from "./themes";
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  EFFORTS,
  MODELS,
  SHELL_MODEL,
  isShell,
  modelName,
  sessionName,
} from "./claudeOptions";
import { ModelPicker } from "./ModelPicker";
import { DesignIcon } from "./DesignIcon";
import { Botao, BotaoIcone, Dica, ItemLista, Lista, Modal } from "./ui";
import { Mascote, type Estado, type Forma } from "./Mascote";
import "./Terminais.css";

/** `forma` é o mascote deste terminal. */
export type TermInfo = {
  id: string;
  model: string;
  effort: string;
  ended: boolean;
  forma: Forma;
  /** Pasta em que o processo roda (a que estava aberta quando ele nasceu). */
  pasta: string;
  /** Reabertura em andamento. */
  reabrindo?: boolean;
  /** Por que a última reabertura falhou. */
  erro?: string;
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
  onNovoComEscolha: () => void;
  onOpenSimples: () => void;
  onReopen: (id: string) => void;
  pastaAtual: string | null;
};

/* ----- Estado de cada terminal (design v2, itens 2 e 3) ----- */

/** Depois de saída recente (ms), o terminal ainda conta como trabalhando. */
const ATIVO_MS = 3000;
/** Quanto tempo o mascote fica "concluido" depois de voltar a ficar parado. */
const CONCLUIDO_MS = 4000;
/** Intervalo de atualização do estado. */
const TICK_MS = 500;

/** Estado de cada terminal, recalculado a cada 500 ms. Só atualiza a tela quando algo muda de fato. */
function useEstados(sessions: TermInfo[]): Record<string, Estado> {
  const [estados, setEstados] = useState<Record<string, Estado>>({});
  const sessoesRef = useRef(sessions);
  const anteriorRef = useRef<Record<string, Estado>>({});
  const concluidoAteRef = useRef<Record<string, number>>({});

  useEffect(() => {
    sessoesRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    const tick = () => {
      const agora = Date.now();
      const proximo: Record<string, Estado> = {};

      for (const s of sessoesRef.current) {
        let estado: Estado;
        if (s.ended) {
          estado = s.erro || saiuComErro(s.id) ? "erro" : "parado";
        } else if (agora - ultimaSaidaDe(s.id) < ATIVO_MS) {
          estado = "trabalhando";
        } else {
          // Acabou de parar: mostra "concluido" por alguns segundos.
          if (anteriorRef.current[s.id] === "trabalhando") {
            concluidoAteRef.current[s.id] = agora + CONCLUIDO_MS;
          }
          estado = (concluidoAteRef.current[s.id] ?? 0) > agora ? "concluido" : "parado";
        }
        proximo[s.id] = estado;
      }

      anteriorRef.current = proximo;
      setEstados((antes) => (JSON.stringify(antes) === JSON.stringify(proximo) ? antes : proximo));
    };

    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, []);

  return estados;
}

const nomePasta = (caminho: string) => caminho.split("/").filter(Boolean).pop() ?? caminho;

/** Faixa sob o cabeçalho: terminal rodando em outra pasta (M8) e sessão encerrada, com reabrir (B5). */
function AvisoPainel({ s, pastaAtual, onReopen }: { s: TermInfo; pastaAtual: string | null; onReopen: (id: string) => void }) {
  const outra = s.pasta !== pastaAtual;
  if (!outra && !s.ended) return null;
  const texto = !outra
    ? "Sessão encerrada."
    : `${s.ended ? "Encerrado. Rodava" : "Rodando"} em outra pasta: ${nomePasta(s.pasta)}`;
  return (
    <div className="term-aviso">
      {s.erro ? (
        // O motivo da falha aparece inteiro, quebrando linha.
        <span className="term-aviso-texto erro ui-nota-erro" role="alert">
          Não reabriu: {s.erro}
        </span>
      ) : (
        <span className="term-aviso-texto">
          <Dica texto={outra ? `${texto}\n${s.pasta}` : texto} focavel bloco>
            <span className="ui-corte">{texto}</span>
          </Dica>
        </span>
      )}
      {s.ended && (
        <Botao tamanho="p" desativado={s.reabrindo} onClick={() => onReopen(s.id)}>
          {s.reabrindo ? "Reabrindo…" : outra ? "Reabrir aqui" : "Reabrir"}
        </Botao>
      )}
    </div>
  );
}

/** Estado vazio (tela 09): o mascote, o texto e as duas ações. */
function TerminalVazio({ onNovo, onSimples }: { onNovo: () => void; onSimples: () => void }) {
  return (
    <div className="term-vazio">
      <Mascote forma="quadrado-grafite" tamanho={96} />
      <h2 className="ui-titulo">Nenhum terminal aberto</h2>
      <p>Abra o Claude Code ou um terminal simples.</p>
      <div className="term-vazio-acoes">
        <Botao variante="primario" tamanho="g" onClick={onNovo}>
          Novo terminal
        </Botao>
        <Botao tamanho="g" onClick={onSimples}>
          Terminal simples
        </Botao>
      </div>
    </div>
  );
}

/** Conteúdo do cabeçalho de um painel: mascote, bolinha de estado, nome, seletor (Claude) e fechar. */
function CabecalhoPainel({
  s,
  estado,
  onChangeModel,
  onChangeEffort,
  onClose,
}: {
  s: TermInfo;
  estado: Estado;
  onChangeModel: (id: string, model: string) => void;
  onChangeEffort: (id: string, effort: string) => void;
  onClose: (id: string) => void;
}) {
  const name = sessionName(s.model);
  return (
    <>
      <Mascote forma={s.forma} tamanho={24} estado={estado} />
      <span className={`estado-dot ${estado}`} aria-hidden="true" />
      <span className="term-pane-nome">
        <Dica texto={name} soCortado focavel bloco>
          <span className="term-pane-title ui-corte">{name}</span>
        </Dica>
      </span>
      {!isShell(s.model) && (
        <ModelPicker
          key={s.id}
          model={s.model}
          effort={s.effort}
          onModel={(model) => onChangeModel(s.id, model)}
          onEffort={(effort) => onChangeEffort(s.id, effort)}
        />
      )}
      <BotaoIcone
        tamanho="p"
        rotulo={`Fechar ${name}`}
        icone={<DesignIcon name="fechar" size={14} />}
        onClick={(e) => {
          e.stopPropagation();
          onClose(s.id);
        }}
      />
    </>
  );
}

/**
 * Abas dos terminais, na linguagem do menu principal (pílula de 40 px, ativa afundada).
 * Os nomes nunca cortam: sem espaço, as abas paradas ficam só com o mascote (nome na Dica).
 */
function AbasTerminais({
  abas,
  visivelId,
  estados,
  pastaAtual,
  onEscolher,
  onClose,
}: {
  pastaAtual: string | null;
  abas: TermInfo[];
  visivelId: string | null;
  estados: Record<string, Estado>;
  onEscolher: (id: string) => void;
  onClose: (id: string) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const regua = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [compacta, setCompacta] = useState(false);
  const chave = abas.map((s) => sessionName(s.model)).join("|");

  // A régua invisível tem as abas completas: diz se os nomes cabem sem depender do que está na tela.
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      if (el.clientWidth > 0) setCompacta((regua.current?.offsetWidth ?? 0) > el.clientWidth);
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [chave]);

  // Com muitas abas a pílula rola; a ativa fica sempre à vista.
  useEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [visivelId, compacta]);

  const teclas = (e: ReactKeyboardEvent) => {
    if (!(e.target as HTMLElement).matches('[role="tab"]')) return;
    const atual = abas.findIndex((s) => s.id === visivelId);
    let proximo: number;
    if (e.key === "ArrowRight") proximo = (atual + 1) % abas.length;
    else if (e.key === "ArrowLeft") proximo = (atual - 1 + abas.length) % abas.length;
    else if (e.key === "Home") proximo = 0;
    else if (e.key === "End") proximo = abas.length - 1;
    else return;
    e.preventDefault();
    onEscolher(abas[proximo].id);
    lista.current?.querySelectorAll<HTMLElement>('[role="tab"]')[proximo]?.focus();
  };

  return (
    <div ref={caixa} className="term-abas-caixa">
      <div className="term-abas-reguas" aria-hidden="true">
        <div ref={regua} className="term-abas term-abas-regua">
          {abas.map((s) => (
            <span key={s.id} className="term-aba">
              <span className="term-aba-nome">
                <Mascote forma={s.forma} tamanho={20} variante="aba" />
                <span>{sessionName(s.model)}</span>
              </span>
              <span className="term-aba-fechar" />
            </span>
          ))}
        </div>
      </div>
      {abas.length > 0 && (
        <div ref={lista} className="term-abas" role="tablist" aria-label="Terminais" onKeyDown={teclas}>
          {abas.map((s) => {
            const name = sessionName(s.model);
            const ativa = s.id === visivelId;
            const soIcone = compacta && !ativa;
            return (
              <span key={s.id} role="presentation" className={`term-aba${ativa ? " ativa" : ""}`}>
                <Dica texto={s.pasta !== pastaAtual ? `${name}\nRodando em ${s.pasta}` : soIcone ? name : ""}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ativa}
                    aria-label={name}
                    tabIndex={ativa ? 0 : -1}
                    className="term-aba-nome"
                    onClick={() => onEscolher(s.id)}
                  >
                    <Mascote forma={s.forma} tamanho={20} variante="aba" estado={estados[s.id] ?? "parado"} />
                    {!soIcone && <span>{name}</span>}
                  </button>
                </Dica>
                {!soIcone && (
                  <button type="button" className="term-aba-fechar" aria-label={`Fechar ${name}`} onClick={() => onClose(s.id)}>
                    <DesignIcon name="fechar" size={12} />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Abas (uma por terminal) e, abaixo delas, um terminal por vez. */
export function TerminalSurface({
  sessions,
  activeId,
  onSelect,
  onAdd,
  onClose,
  onChangeModel,
  onChangeEffort,
  onNovoComEscolha,
  onOpenSimples,
  onReopen,
  pastaAtual,
}: SurfaceProps) {
  const estados = useEstados(sessions);
  // Um terminal visível por vez: o da aba ativa (ou o primeiro, se nenhum estiver ativo).
  const visivelId = (sessions.find((s) => s.id === activeId) ?? sessions[0])?.id ?? null;

  return (
    <div className="term-surface">
      <div className="term-bar">
        <AbasTerminais
          abas={sessions}
          visivelId={visivelId}
          estados={estados}
          pastaAtual={pastaAtual}
          onEscolher={onSelect}
          onClose={onClose}
        />
        <BotaoIcone rotulo="Novo terminal" icone={<span className="term-mais">+</span>} onClick={onAdd} />
      </div>
      <div className="term-body">
        {sessions.length === 0 && <TerminalVazio onNovo={onNovoComEscolha} onSimples={onOpenSimples} />}

        {/* Todos os terminais ficam montados (o xterm guarda a tela); só o visível aparece. */}
        {sessions.length > 0 && (
          <div className="term-row">
            {sessions.map((s) => {
              const visivel = s.id === visivelId;
              return (
                <section
                  key={s.id}
                  className={`term-pane ${visivel ? "active" : ""}`}
                  aria-label={sessionName(s.model)}
                  style={visivel ? undefined : { display: "none" }}
                  onMouseDown={() => onSelect(s.id)}
                >
                  <header className="term-pane-head">
                    <CabecalhoPainel
                      s={s}
                      estado={estados[s.id] ?? "parado"}
                      onChangeModel={onChangeModel}
                      onChangeEffort={onChangeEffort}
                      onClose={onClose}
                    />
                  </header>
                  <AvisoPainel s={s} pastaAtual={pastaAtual} onReopen={onReopen} />
                  <div className="term-slot">
                    <TerminalPane id={s.id} active={visivel} />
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
  onPick: (i: number) => void;
};

/** Lista de opções com a linha atual destacada. Teclado é tratado pelo dono do componente. */
function ChoiceList<T extends { id: string; name: string }>({ items, index, defaultId, onPick }: ListProps<T>) {
  return (
    <Lista className="choice-list">
      {items.map((it, i) => (
        <ItemLista
          key={it.id}
          titulo={it.name}
          fim={it.id === defaultId ? "predefinido" : undefined}
          selecionado={i === index}
          onClick={() => onPick(i)}
        />
      ))}
    </Lista>
  );
}

type LauncherProps = {
  onCancel: () => void;
  onConfirm: (model: string, effort: string) => void;
};

const OPCOES = [...MODELS, { id: SHELL_MODEL, name: "Terminal simples" }];

/**
 * Modal com duas listas: modelo (ou terminal simples, que abre direto), depois esforço. Setas movem a linha destacada,
 * Enter confirma e segue; Esc cancela. Nada é digitado.
 */
export function TerminalLauncher({ onCancel, onConfirm }: LauncherProps) {
  const [step, setStep] = useState<0 | 1>(0);
  const [index, setIndex] = useState(() => Math.max(0, MODELS.findIndex((m) => m.id === DEFAULT_MODEL)));
  const [model, setModel] = useState("");

  const items = step === 0 ? OPCOES : EFFORTS;

  const pick = (i: number) => {
    if (step === 0) {
      // O terminal simples não tem modelo nem esforço: abre direto.
      if (isShell(OPCOES[i].id)) return onConfirm(SHELL_MODEL, "");
      setModel(OPCOES[i].id);
      setStep(1);
      setIndex(Math.max(0, EFFORTS.findIndex((e) => e.id === DEFAULT_EFFORT)));
    } else {
      onConfirm(model, EFFORTS[i].id);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc é do Modal. Enter num botão focado é o clique normal dele.
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => (i + 1) % items.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => (i - 1 + items.length) % items.length);
      } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        pick(index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // pick depende de step/model; a lista de dependências cobre o estado usado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, index, model]);

  return (
    <Modal
      aberto
      titulo="Novo terminal"
      onFechar={onCancel}
      rodape={
        <>
          <span className="ui-nota launch-teclas">↑ ↓ escolhem · Enter confirma · Esc cancela</span>
          <Botao onClick={onCancel}>Cancelar</Botao>
        </>
      }
    >
      <div className="launch-corpo">
        <p className="ui-nota">
          {step === 0 ? "Escolha um modelo do Claude Code ou o terminal simples." : `2 de 2 · Escolha o esforço para ${modelName(model)}.`}
        </p>
        <ChoiceList
          items={items}
          index={index}
          defaultId={step === 0 ? DEFAULT_MODEL : undefined}
          onPick={pick}
        />
      </div>
    </Modal>
  );
}
