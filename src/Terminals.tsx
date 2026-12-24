import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { atividadeDe, saiuComErro, subscribeTerm } from "./terminalBus";
import { currentTheme, subscribeTheme, terminalTheme } from "./themes";
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  EFFORTS,
  MODELS,
  SHELL_MODEL,
  effortName,
  isShell,
  modelName,
  sessionName,
} from "./claudeOptions";
import { ModelPicker } from "./ModelPicker";
import { DesignIcon } from "./DesignIcon";
import { Botao, BotaoIcone, Chip, Dica, ItemLista, Lista, Modal } from "./ui";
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
  onOpenOrquestrador: () => void;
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

type Vida = {
  estados: Record<string, Estado>;
  tempos: Record<string, string>;
  linhas: Record<string, string>;
};

const VAZIA: Vida = { estados: {}, tempos: {}, linhas: {} };

function rotuloTempo(ultimaSaida: number, agora: number): string {
  if (ultimaSaida === 0) return "sem saída";
  const min = Math.floor((agora - ultimaSaida) / 60000);
  return min < 1 ? "há menos de 1 min" : `há ${min} min`;
}

/**
 * Estado, última linha e tempo de cada terminal, recalculados a cada 500 ms.
 * Só atualiza a tela quando algo muda de fato.
 */
function useVida(sessions: TermInfo[]): Vida {
  const [vida, setVida] = useState<Vida>(VAZIA);
  const sessoesRef = useRef(sessions);
  const anteriorRef = useRef<Record<string, Estado>>({});
  const concluidoAteRef = useRef<Record<string, number>>({});

  useEffect(() => {
    sessoesRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    const tick = () => {
      const agora = Date.now();
      const estados: Record<string, Estado> = {};
      const tempos: Record<string, string> = {};
      const linhas: Record<string, string> = {};

      for (const s of sessoesRef.current) {
        const { ultimaSaida, ultimaLinha } = atividadeDe(s.id);
        let estado: Estado;
        if (s.ended) {
          estado = s.erro || saiuComErro(s.id) ? "erro" : "parado";
        } else if (agora - ultimaSaida < ATIVO_MS) {
          estado = "trabalhando";
        } else {
          // Acabou de parar: mostra "concluido" por alguns segundos.
          if (anteriorRef.current[s.id] === "trabalhando") {
            concluidoAteRef.current[s.id] = agora + CONCLUIDO_MS;
          }
          estado = (concluidoAteRef.current[s.id] ?? 0) > agora ? "concluido" : "parado";
        }
        estados[s.id] = estado;
        tempos[s.id] = rotuloTempo(ultimaSaida, agora);
        linhas[s.id] = ultimaLinha;
      }

      anteriorRef.current = estados;
      const proximo: Vida = { estados, tempos, linhas };
      setVida((antes) => (JSON.stringify(antes) === JSON.stringify(proximo) ? antes : proximo));
    };

    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, []);

  return vida;
}

const ROTULO_ESTADO: Record<Estado, string> = {
  trabalhando: "Trabalhando",
  parado: "Parado",
  concluido: "Concluído",
  erro: "Erro",
};

/** Cores da bolinha dos cartões dos filhos, em ordem. */
const CORES_FILHOS = ["var(--info)", "var(--success)", "var(--accent)", "var(--neo-texto-2)"];

const nomeDe = (s: TermInfo) => (s.papel === "orquestrador" ? "orquestrador" : sessionName(s.model));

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

/** Estado vazio (tela 09 com os botões da 11b): só o mascote, o texto e as duas ações. */
function TerminalVazio({ onOrquestrador, onSimples }: { onOrquestrador: () => void; onSimples: () => void }) {
  return (
    <div className="term-vazio">
      <Mascote forma="quadrado-grafite" tamanho={96} />
      <h2 className="ui-titulo">Nenhum terminal aberto</h2>
      <p>
        O orquestrador divide a tarefa e abre os terminais filhos aqui embaixo. Você acompanha cada um pelas abas e
        pelo editor ao lado.
      </p>
      <div className="term-vazio-acoes">
        <Botao variante="primario" tamanho="g" className="term-vazio-principal" onClick={onOrquestrador}>
          Abrir orquestrador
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
  const name = nomeDe(s);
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
  const chave = abas.map(nomeDe).join("|");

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
                <span>{nomeDe(s)}</span>
              </span>
              <span className="term-aba-fechar" />
            </span>
          ))}
        </div>
      </div>
      {abas.length > 0 && (
        <div ref={lista} className="term-abas" role="tablist" aria-label="Terminais" onKeyDown={teclas}>
          {abas.map((s) => {
            const name = nomeDe(s);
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

/**
 * Abas (uma por terminal) e os terminais. Sem orquestrador: lado a lado, cada um com cabeçalho.
 * Com orquestrador: a primeira aba, o orquestrador no centro e os filhos em cartões embaixo.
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
  onReopen,
  pastaAtual,
}: SurfaceProps) {
  const vida = useVida(sessions);
  const orquestrador = sessions.find((s) => s.papel === "orquestrador");
  const [centroId, setCentroId] = useState<string | null>(null);
  // Com orquestrador, o centro é o terminal escolhido (padrão: o orquestrador).
  const centro = orquestrador ? (sessions.find((s) => s.id === centroId) ?? orquestrador) : undefined;
  // Regra: um terminal visível por vez. Sem orquestrador, é o da aba ativa (ou o primeiro, se nenhum estiver ativo).
  const visivelId = centro ? centro.id : (sessions.find((s) => s.id === activeId) ?? sessions[0])?.id ?? null;

  const escolher = (id: string) => {
    if (orquestrador) setCentroId(id);
    onSelect(id);
  };

  // Com orquestrador, ele é sempre a primeira aba.
  const abas = orquestrador ? [orquestrador, ...sessions.filter((s) => s !== orquestrador)] : sessions;
  const filhos = centro ? sessions.filter((s) => s.id !== centro.id) : [];

  return (
    <div className="term-surface">
      <div className="term-bar">
        <AbasTerminais
          abas={abas}
          visivelId={visivelId}
          estados={vida.estados}
          pastaAtual={pastaAtual}
          onEscolher={escolher}
          onClose={onClose}
        />
        <BotaoIcone rotulo="Novo terminal" icone={<span className="term-mais">+</span>} onClick={onAdd} />
      </div>
      <div className="term-body">
        {sessions.length === 0 && (
          <TerminalVazio onOrquestrador={onOpenOrquestrador} onSimples={onOpenSimples} />
        )}

        {/* Todos os terminais ficam montados (o xterm guarda a tela); só o visível aparece. */}
        {sessions.length > 0 && (
          <div className={orquestrador ? "orq" : "term-row"}>
            {sessions.map((s) => {
              const visivel = s.id === visivelId;
              return (
                <section
                  key={s.id}
                  className={`term-pane ${visivel ? "active" : ""} ${visivel && orquestrador ? "orq-centro" : ""}`}
                  aria-label={nomeDe(s)}
                  style={visivel ? undefined : { display: "none" }}
                  onMouseDown={() => onSelect(s.id)}
                >
                  <header className="term-pane-head">
                    <CabecalhoPainel
                      s={s}
                      estado={vida.estados[s.id] ?? "parado"}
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

            {centro && (
            <div className="orq-filhos">
              <div className="orq-filhos-cab">
                <span className="orq-filhos-titulo">Terminais filhos · {filhos.length}</span>
                <span className="ui-nota">Clique num cartão para trazê-lo ao centro</span>
              </div>
              <div className="orq-cartoes">
                {filhos.map((s, i) => {
                  const estado = vida.estados[s.id] ?? "parado";
                  const linha = vida.linhas[s.id] ?? "";
                  return (
                    <div
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      className="orq-cartao"
                      onClick={() => escolher(s.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          escolher(s.id);
                        }
                      }}
                    >
                      <Mascote forma={s.forma} tamanho={24} estado={estado} />
                      <div className="orq-cartao-corpo">
                        <div className="orq-cartao-topo">
                          <span className="orq-cartao-cor" style={{ background: CORES_FILHOS[i % CORES_FILHOS.length] }} aria-hidden="true" />
                          <span className="orq-cartao-nome">{nomeDe(s)}</span>
                          <Chip
                            texto={ROTULO_ESTADO[estado]}
                            tom={estado === "erro" ? "erro" : estado === "parado" ? "neutro" : "sucesso"}
                          />
                        </div>
                        <div className="orq-cartao-modelo">
                          {isShell(s.model) ? "Sem modelo" : effortName(s.effort)}
                          {s.pasta !== pastaAtual && ` · em ${nomePasta(s.pasta)}`}
                        </div>
                        <Dica texto={linha} soCortado bloco>
                          <span className="orq-ultima ui-corte">{linha || "Sem saída ainda"}</span>
                        </Dica>
                        <div className="orq-cartao-rodape">
                          <span>{vida.tempos[s.id] ?? "sem saída"}</span>
                          <span>Arquivo: não detectado</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            )}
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

const OPCOES = [...MODELS, { id: SHELL_MODEL, name: "Terminal comum" }];

/**
 * Modal com duas listas: modelo (ou terminal comum, que abre direto), depois esforço. Setas movem a linha destacada,
 * Enter confirma e segue; Esc cancela. Nada é digitado.
 */
export function TerminalLauncher({ onCancel, onConfirm }: LauncherProps) {
  const [step, setStep] = useState<0 | 1>(0);
  const [index, setIndex] = useState(() => Math.max(0, MODELS.findIndex((m) => m.id === DEFAULT_MODEL)));
  const [model, setModel] = useState("");

  const items = step === 0 ? OPCOES : EFFORTS;

  const pick = (i: number) => {
    if (step === 0) {
      // O terminal comum não tem modelo nem esforço: abre direto.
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
          {step === 0 ? "Escolha um modelo do Claude Code ou o terminal comum." : `2 de 2 · Escolha o esforço para ${modelName(model)}.`}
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
