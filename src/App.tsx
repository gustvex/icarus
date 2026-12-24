import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ask, open as openDialog } from "@tauri-apps/plugin-dialog";
import CodeMirror from "@uiw/react-codemirror";
import { FileTree } from "./FileTree";
import { SidePanel, type PanelTab } from "./SidePanel";
import { PainelIcon } from "./PainelIcone";
import { UsageRing } from "./UsagePanel";
import { BranchGraph } from "./BranchGraph";
import { TerminalLauncher, TerminalSurface, type TermInfo } from "./Terminals";
import { formaPadrao } from "./Mascote";
import { TerminalChooser } from "./TerminalChooser";
import { SHELL_MODEL, effortName, isShell, loadChoice, modelName, saveChoice } from "./claudeOptions";
import { forgetTerm } from "./terminalBus";
import { languageFor } from "./languages";
import { editorExtensions } from "./editorTheme";
import { ThemesScreen } from "./ThemesScreen";
import { useThemeState } from "./themes";
import { IcarusMark } from "./Brand";
import { Welcome } from "./Welcome";
import { Icon } from "./Icons";
import { SHORTCUTS, isShortcut, tooltip, type CommandId } from "./commands";
import { CommandPalette } from "./CommandPalette";
import { gravarArquivo, naoSalvos } from "./arquivosAbertos";
import { useModalNaoSalvo } from "./ModalNaoSalvo";
import "./App.css";
import "./Arquivos.css";
import "./PainelDireito.css";

type OpenFile = { path: string; name: string; content: string; saved: string };
type View = "editor" | "terminals" | "graph";
/** "terminal" (padrão): as perguntas aparecem dentro de um terminal. "tela": janela com botões, só em Ajustes. */
type AskMode = "tela" | "terminal";

const VIEWS: { id: View; label: string }[] = [
  { id: "editor", label: "Editor" },
  { id: "terminals", label: "Terminais" },
  { id: "graph", label: "Grafo" },
];

const ASK_MODE_KEY = "minicode.askMode";
// Padrão: perguntas no terminal. Só vira "tela" se o usuário escolher isso em Ajustes.
const readAskMode = (): AskMode => (localStorage.getItem(ASK_MODE_KEY) === "tela" ? "tela" : "terminal");

// Colunas laterais: larguras em pixels, guardadas entre aberturas do app.
const COL_LEFT_KEY = "minicode.colLeft";
const COL_RIGHT_KEY = "minicode.colRight";
const COL_LEFT_MIN = 200;
const COL_RIGHT_MIN = 260;
const CENTER_MIN = 320;
const DIVIDER_PX = 6;

// Barras laterais recolhíveis (design v3, telas 12 e 12b): recolhida fica com 48 px, só com ícones.
const RAIL_PX = 48;
const SIDEBAR_KEY = "minicode.sidebarCollapsed";
const PANEL_KEY = "minicode.panelCollapsed";

const readWidth = (key: string, fallback: number, min: number): number => {
  const n = parseInt(localStorage.getItem(key) ?? "", 10);
  return Number.isFinite(n) ? Math.max(n, min) : fallback;
};

// Id único de terminal (letras e números, aceito pelo backend).
const makeTermId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Orquestrador: Claude Opus 5.6 com esforço Muito alto (xhigh), o mesmo do predefinido "Opus 5.6 · Muito alto". */
const ORQUESTRADOR_MODEL = "claude-opus-5-6";
const ORQUESTRADOR_EFFORT = "xhigh";

/** Nome da branch atual, lido da primeira linha de `git status --branch` ("## main...origin/main"). */
function parseBranch(raw: string): string | null {
  const first = raw.split("\n")[0] ?? "";
  if (!first.startsWith("## ")) return null;
  const body = first.slice(3);
  if (body.startsWith("No commits yet on ")) return body.slice("No commits yet on ".length).trim();
  if (body.startsWith("HEAD")) return "HEAD (sem branch)";
  return body.split(/\.\.\.| \[/)[0].trim() || null;
}

/** Último pedaço do caminho: o nome da pasta aberta. */
function folderNameOf(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}

/** Dica de um botão: balão próprio na barra recolhida; título nativo nos outros casos. */
const dicaDe = (compacta: boolean, texto: string) => (compacta ? { "data-tip": texto } : { title: texto });

export default function App() {
  const [root, setRoot] = useState<string | null>(null);
  const [files, setFiles] = useState<OpenFile[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [treeVersion, setTreeVersion] = useState(0);
  const [status, setStatus] = useState("Abra uma pasta para começar.");

  const [view, setView] = useState<View>("editor");
  // Tela cheia do Grafo: esconde as duas barras só na aba Grafo. Sai sozinha ao trocar de aba.
  const [graphFull, setGraphFull] = useState(false);
  const fullGraph = graphFull && view === "graph";
  const [terms, setTerms] = useState<TermInfo[]>([]);
  const [activeTermId, setActiveTermId] = useState<string | null>(null);
  // Perguntas de modelo e esforço abertas: sem escolha salva, ou quando o usuário pede outra.
  const [asking, setAsking] = useState(false);
  const [askMode, setAskMode] = useState<AskMode>(readAskMode);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [themesOpen, setThemesOpen] = useState(false);
  const theme = useThemeState();
  const editorExt = useMemo(() => editorExtensions(theme.colors), [theme]);
  const [panelTab, setPanelTab] = useState<PanelTab>("git");
  const settingsRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [colLeft, setColLeft] = useState(() => readWidth(COL_LEFT_KEY, 280, COL_LEFT_MIN));
  const [colRight, setColRight] = useState(() => readWidth(COL_RIGHT_KEY, 340, COL_RIGHT_MIN));
  // Barra de arquivos recolhida ou aberta; a última escolha fica salva.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "1");
  const [panelCollapsed, setPanelCollapsed] = useState(() => localStorage.getItem(PANEL_KEY) === "1");

  // Refs para usar o valor mais recente dentro de atalhos e eventos.
  const filesRef = useRef(files);
  filesRef.current = files;
  const activeRef = useRef(activePath);
  activeRef.current = activePath;

  const active = files.find((f) => f.path === activePath) ?? null;
  const rootName = root ? folderNameOf(root) : null;

  // Nome da branch atual, mostrado no topo. Atualiza ao trocar de pasta e quando arquivos mudam.
  const [branch, setBranch] = useState<string | null>(null);
  useEffect(() => {
    if (!root) {
      setBranch(null);
      return;
    }
    invoke<string>("git_status")
      .then((raw) => setBranch(parseBranch(raw)))
      .catch(() => setBranch(null));
  }, [root, treeVersion]);

  // Perguntas sobre edições não salvas (trocar de pasta, fechar e conflito com o disco).
  const { perguntar, modal: modalNaoSalvo } = useModalNaoSalvo(root);

  const openPath = async (picked: string) => {
    if (!(await liberarPendentes("trocar"))) return;
    try {
      const opened = await invoke<string>("open_workspace", { path: picked });
      setRoot(opened);
      setFiles([]);
      setActivePath(null);
      setTreeVersion((v) => v + 1);
      setStatus("Pasta aberta.");
    } catch (e) {
      setStatus(String(e));
    }
  };

  const openFolder = async () => {
    const picked = await openDialog({ directory: true, multiple: false });
    if (typeof picked === "string") await openPath(picked);
  };

  // Se o app foi aberto com uma pasta na linha de comando, abre essa pasta.
  useEffect(() => {
    invoke<string | null>("startup_folder")
      .then((path) => {
        if (path) openPath(path);
      })
      .catch(() => {});
    // Só na primeira abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openFile = async (path: string) => {
    setView("editor");
    if (filesRef.current.some((f) => f.path === path)) {
      setActivePath(path);
      return;
    }
    try {
      const content = await invoke<string>("read_file", { path });
      const name = path.split("/").pop() ?? path;
      setFiles((prev) => [...prev, { path, name, content, saved: content }]);
      setActivePath(path);
      setStatus(`Aberto: ${name}`);
    } catch (e) {
      setStatus(String(e));
    }
  };

  const updateContent = (path: string, content: string) => {
    setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content } : f)));
  };

  const removeTab = useCallback((path: string) => {
    setFiles((prev) => prev.filter((f) => f.path !== path));
    if (activeRef.current === path) {
      const rest = filesRef.current.filter((f) => f.path !== path);
      setActivePath(rest.length ? rest[rest.length - 1].path : null);
    }
  }, []);

  // Salva conferindo o disco. Devolve true quando não sobra edição pendente naquela aba.
  const saveFile = useCallback(
    async (path: string) => {
      // Com uma pergunta na tela, Cmd+S não grava por trás dela.
      if (perguntar.aberta()) return false;
      const file = filesRef.current.find((f) => f.path === path);
      if (!file) return true;
      const result = await gravarArquivo(file, (conflito, denovo) => perguntar.conflito(file, conflito, denovo));
      if (result.tipo === "salvo") {
        setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, saved: result.conteudo } : f)));
        setStatus(`Salvo: ${file.name}`);
        return true;
      }
      if (result.tipo === "disco") {
        const disco = result.conteudo;
        if (disco === null) removeTab(path);
        else setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content: disco, saved: disco } : f)));
        setStatus(`Ficou a versão do disco: ${file.name}`);
        return true;
      }
      setStatus(result.tipo === "erro" ? `Não salvei ${file.name}: ${result.mensagem}` : `${file.name} não foi salvo.`);
      return false;
    },
    [perguntar, removeTab],
  );

  // Antes de trocar de pasta ou fechar a janela: salvar, descartar ou cancelar. false = parar.
  const liberarPendentes = async (motivo: "trocar" | "janela") => {
    const pendentes = naoSalvos(filesRef.current);
    if (!pendentes.length) return true;
    const escolha = await perguntar.pendentes(pendentes, motivo);
    if (escolha !== "salvar") return escolha === "descartar";
    // Se um salvamento falhar, para aqui: nada é descartado.
    for (const file of pendentes) {
      if (!(await saveFile(file.path))) return false;
    }
    return true;
  };

  // Fechar a janela (botão vermelho, Cmd+W ou Cmd+Q) com edição pendente pergunta antes.
  const liberarRef = useRef(liberarPendentes);
  liberarRef.current = liberarPendentes;
  useEffect(() => {
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await liberarRef.current("janela"))) event.preventDefault();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  const closeFile = async (path: string) => {
    const file = filesRef.current.find((f) => f.path === path);
    if (!file) return;
    if (file.content !== file.saved) {
      const escolha = await perguntar.pendentes([file], "aba");
      if (escolha === "cancelar") return;
      if (escolha === "salvar" && !(await saveFile(path))) return;
    }
    removeTab(path);
  };

  // ----- Terminais -----

  // Abre um terminal ao lado do editor, com o modelo e o esforço dados.
  const openTerminal = useCallback(async (model: string, effort: string, papel?: "orquestrador") => {
    const id = makeTermId();
    const forma = papel ? formaPadrao("orquestrador") : formaPadrao(isShell(model) ? "shell" : "claude");
    try {
      await invoke("term_open", { id, model, effort });
      setTerms((prev) => [...prev, { id, model, effort, ended: false, forma, papel, pasta: root ?? "" }]);
      // O terminal novo entra como aba em segundo plano; a tela só muda quando o usuário clica nela.
      setActiveTermId((cur) => cur ?? id);
      setView("terminals");
      setStatus(
        isShell(model) ? "Terminal comum aberto." : `Terminal aberto com Claude ${modelName(model)} · ${effortName(effort)}.`,
      );
    } catch (e) {
      setStatus(String(e));
    }
  }, [root]);

  // "+" e Ctrl+`: usam a escolha salva. Sem escolha salva, pergunta antes de abrir.
  const requestTerminal = useCallback(() => {
    if (!root) return;
    const choice = loadChoice();
    if (choice) openTerminal(choice.model, choice.effort);
    else setAsking(true);
  }, [root, openTerminal]);

  // Pergunta de novo (comando "Novo terminal com outra escolha..."). Só abre com resposta.
  const askNewChoice = useCallback(() => {
    if (root) setAsking(true);
  }, [root]);

  // Resposta das perguntas: guarda a escolha e abre o terminal.
  const confirmChoice = useCallback(
    (model: string, effort: string) => {
      saveChoice({ model, effort });
      setAsking(false);
      openTerminal(model, effort);
    },
    [openTerminal],
  );

  const chooseMode = (mode: AskMode) => {
    localStorage.setItem(ASK_MODE_KEY, mode);
    setAskMode(mode);
    setSettingsOpen(false);
  };

  // Popover de ajustes: fecha com Esc e com clique fora do botão/popover.
  useEffect(() => {
    if (!settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSettingsOpen(false);
    };
    const onPointer = (e: PointerEvent) => {
      if (!settingsRef.current?.contains(e.target as Node)) setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [settingsOpen]);

  // Atalho: Ctrl+` (o mesmo de VS Code) abre o fluxo de novo terminal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "newTerminal")) {
        e.preventDefault();
        requestTerminal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestTerminal]);

  // Fecha a sessão e tira da lista. Se era a ativa, a última que sobrou vira a ativa.
  const closeTerminal = async (id: string) => {
    await invoke("term_close", { id }).catch(() => {});
    forgetTerm(id);
    const rest = terms.filter((t) => t.id !== id);
    setTerms(rest);
    setActiveTermId((cur) => (cur === id ? rest[rest.length - 1]?.id ?? null : cur));
  };

  // Fecha o terminal e abre outro com a configuração nova, no mesmo lugar da lista.
  const reopenTerminal = async (term: TermInfo, model: string, effort: string) => {
    const newId = makeTermId();
    await invoke("term_close", { id: term.id }).catch(() => {});
    forgetTerm(term.id);
    try {
      await invoke("term_open", { id: newId, model, effort });
    } catch (e) {
      setStatus(String(e));
      setTerms((prev) => prev.filter((t) => t.id !== term.id));
      setActiveTermId((cur) => (cur === term.id ? null : cur));
      return;
    }
    setTerms((prev) => prev.map((t) => (t.id === term.id ? { ...t, id: newId, model, effort, ended: false, pasta: root ?? t.pasta } : t)));
    setActiveTermId((cur) => (cur === term.id ? newId : cur));
    setStatus(
      isShell(model) ? "Terminal comum reaberto." : `Terminal reaberto com Claude ${modelName(model)} · ${effortName(effort)}.`,
    );
  };

  // Troca o modelo. Com a sessão aberta, envia "/model <id>": a conversa continua.
  const changeModel = async (id: string, model: string) => {
    const term = terms.find((t) => t.id === id);
    if (!term || term.model === model) return;
    if (term.ended) return reopenTerminal(term, model, term.effort);
    try {
      await invoke("term_write", { id, data: `/model ${model}\r` });
      setTerms((prev) => prev.map((t) => (t.id === id ? { ...t, model } : t)));
      setStatus(`Modelo trocado para ${modelName(model)}.`);
    } catch (e) {
      setStatus(String(e));
    }
  };

  // Troca o esforço. Esta versão do Claude Code não tem comando de barra confirmado para isso,
  // então o terminal é reaberto com --effort. A conversa atual se perde: pede confirmação.
  const changeEffort = async (id: string, effort: string) => {
    const term = terms.find((t) => t.id === id);
    if (!term || term.effort === effort) return;
    if (!term.ended) {
      const sure = await ask(
        `Trocar o esforço para ${effortName(effort)} reabre este terminal${term.pasta !== root ? " na pasta aberta agora" : ""}. A conversa atual será perdida. Continuar?`,
        { title: "Icarus", kind: "warning" },
      );
      if (!sure) return;
    }
    await reopenTerminal(term, term.model, effort);
  };

  // Terminal encerrado: abre de novo, com o mesmo modelo e esforço, no mesmo lugar.
  const reopenEnded = (id: string) => {
    const term = terms.find((t) => t.id === id);
    if (term?.ended) reopenTerminal(term, term.model, term.effort);
  };

  // Marca o terminal como encerrado quando o processo do Claude Code termina.
  useEffect(() => {
    const unlisten = listen<string>("term-exit", (e) => {
      setTerms((prev) => prev.map((t) => (t.id === e.payload ? { ...t, ended: true } : t)));
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Divisórias entre as colunas: arrastar muda a largura, respeitando os mínimos
  // e deixando o centro com pelo menos CENTER_MIN. A largura final é guardada.
  const startColDrag = (side: "left" | "right") => (e: ReactPointerEvent) => {
    e.preventDefault();
    const ws = workspaceRef.current?.getBoundingClientRect();
    if (!ws) return;
    const other = side === "left" ? colRight : colLeft;
    const min = side === "left" ? COL_LEFT_MIN : COL_RIGHT_MIN;
    const maxWidth = ws.width - other - CENTER_MIN - DIVIDER_PX * 2;
    let width = side === "left" ? colLeft : colRight;
    const move = (ev: PointerEvent) => {
      const raw = side === "left" ? ev.clientX - ws.left : ws.right - ev.clientX;
      width = Math.round(Math.min(Math.max(raw, min), Math.max(maxWidth, min)));
      if (side === "left") setColLeft(width);
      else setColRight(width);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      localStorage.setItem(side === "left" ? COL_LEFT_KEY : COL_RIGHT_KEY, String(width));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Recolhe ou abre a barra de arquivos e guarda a escolha.
  const toggleSidebar = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
  };

  // Recolhe ou abre o painel Git e Claude e guarda a escolha.
  const togglePanel = () => {
    const next = !panelCollapsed;
    setPanelCollapsed(next);
    localStorage.setItem(PANEL_KEY, next ? "1" : "0");
  };

  // Clicar num ícone da faixa recolhida abre o painel já na aba escolhida.
  const abrirAbaDoPainel = (tab: PanelTab) => {
    setPanelTab(tab);
    setPanelCollapsed(false);
    localStorage.setItem(PANEL_KEY, "0");
  };

  // Executa um comando da lista (também usado pelo painel de comandos).
  const runCommand = (id: CommandId) => {
    setPalette(false);
    switch (id) {
      case "openFolder":
        openFolder();
        break;
      case "save":
        if (activeRef.current) saveFile(activeRef.current);
        break;
      case "newTerminal":
        requestTerminal();
        break;
      case "newTerminalChoice":
        askNewChoice();
        break;
      case "viewTerminals":
        setView("terminals");
        break;
      case "viewEditor":
        setView("editor");
        break;
      case "viewGraph":
        setView("graph");
        break;
      case "panelGit":
        setPanelTab("git");
        break;
      case "panelClaude":
        setPanelTab("claude");
        break;
      case "focusPrs":
        // Os PRs ficam na aba Grafo, à direita do gráfico.
        setView("graph");
        break;
      case "settings":
        setSettingsOpen(true);
        break;
      case "themes":
        setThemesOpen(true);
        break;
      case "palette":
        break;
    }
  };

  // Atalho da lista de comandos (Cmd+Shift+P) abre e fecha; Esc fecha.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "palette")) {
        e.preventDefault();
        setPalette((v) => !v);
      } else if (e.key === "Escape") {
        setPalette(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ao sair da aba Grafo, a tela cheia desliga.
  useEffect(() => {
    if (view !== "graph") setGraphFull(false);
  }, [view]);

  // Esc sai da tela cheia do Grafo (o Esc que fecha o detalhe do grafo para antes daqui).
  useEffect(() => {
    if (!fullGraph) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGraphFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullGraph]);

  // Cmd+S salva o arquivo aberto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "save")) {
        e.preventDefault();
        if (activeRef.current) saveFile(activeRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveFile]);

  // Quando algo muda no disco (você ou um agente), atualiza a árvore
  // e recarrega abas abertas que não têm edições pendentes.
  useEffect(() => {
    const unlisten = listen<string[]>("fs-changed", async (event) => {
      setTreeVersion((v) => v + 1);
      for (const file of filesRef.current) {
        if (!event.payload.includes(file.path)) continue;
        if (file.content !== file.saved) continue;
        try {
          const fresh = await invoke<string>("read_file", { path: file.path });
          if (fresh !== file.content) {
            setFiles((prev) =>
              prev.map((f) =>
                f.path === file.path && f.content === file.saved
                  ? { ...f, content: fresh, saved: fresh }
                  : f,
              ),
            );
          }
        } catch {
          // Arquivo removido ou não é mais texto: mantém a aba como está.
        }
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Ajustes na base da barra lateral; em tela cheia do Grafo, que oculta a barra, na base da própria aba.
  const renderSettingsFoot = (extra: string, compacta = false) => (
    <div className={`sidebar-foot ${extra}${compacta ? " compact" : ""}`.trim()}>
      <button
        className="icon-btn"
        onClick={() => setPalette(true)}
        aria-label="Lista de comandos"
        {...dicaDe(compacta, tooltip("Lista de comandos", SHORTCUTS.palette))}
      >
        <Icon name="command" />
      </button>
      <button
        className="icon-btn"
        onClick={requestTerminal}
        disabled={!root}
        aria-label="Novo terminal"
        {...dicaDe(compacta, tooltip("Novo terminal", SHORTCUTS.newTerminal))}
      >
        <Icon name="plus" />
      </button>
      <div className="settings-wrap" ref={settingsRef}>
        <button
          className="icon-btn"
          onClick={() => setSettingsOpen((v) => !v)}
          aria-label="Ajustes"
          aria-expanded={settingsOpen}
          {...dicaDe(compacta, tooltip("Ajustes"))}
        >
          <Icon name="gear" />
        </button>
        {settingsOpen && (
          <div className="popover" role="dialog" aria-label="Ajustes">
            <div className="popover-title">Perguntas ao abrir terminal</div>
            {(
              [
                ["tela", "Na tela", "Janela com lista para escolher"],
                ["terminal", "No terminal", "Lista com setas dentro de um terminal"],
              ] as [AskMode, string, string][]
            ).map(([mode, label, sub]) => (
              <button
                key={mode}
                role="radio"
                aria-checked={askMode === mode}
                className={`popover-choice ${askMode === mode ? "picked" : ""}`}
                onClick={() => chooseMode(mode)}
              >
                <span className="choice-title">{label}</span>
                <span className="choice-sub">{sub}</span>
              </button>
            ))}
            <button
              className="popover-choice"
              onClick={() => {
                setSettingsOpen(false);
                setThemesOpen(true);
              }}
            >
              <span className="choice-title">Temas...</span>
              <span className="choice-sub">Cores do app, do editor e do terminal</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // Largura da coluna esquerda: 48 px recolhida (sem divisória arrastável), senão a largura escolhida.
  const leftPx = sidebarCollapsed ? RAIL_PX : colLeft;
  const splitLeftPx = sidebarCollapsed ? 0 : DIVIDER_PX;
  const rightPx = panelCollapsed ? RAIL_PX : colRight;
  const splitRightPx = panelCollapsed ? 0 : DIVIDER_PX;

  return (
    <div className="app">
      <header className="topbar glass">
        <strong className="brand">
          <IcarusMark size={24} />
          Icarus
        </strong>
        <button onClick={openFolder} title={tooltip("Abrir pasta")}>Abrir pasta</button>
        {root ? (
          <span className="root-name" title={root}>
            {rootName}
          </span>
        ) : (
          <span className="root-name muted">Nenhuma pasta aberta</span>
        )}
        {root && branch && (
          <span className="root-branch" title={`Branch atual: ${branch}`}>
            <Icon name="graph" />
            {branch}
          </span>
        )}
      </header>

      {!root && <Welcome onOpenFolder={openFolder} onOpenPalette={() => setPalette(true)} />}

      <div
        className={`${root ? "workspace" : "workspace hidden"}${fullGraph ? " workspace-full" : ""}`}
        ref={workspaceRef}
        style={{
          gridTemplateColumns:
            fullGraph
              ? "minmax(0, 1fr)"
              : `${leftPx}px ${splitLeftPx}px minmax(${CENTER_MIN}px, 1fr) ${splitRightPx}px ${rightPx}px`,
        }}
      >
        <aside className={`sidebar glass${sidebarCollapsed ? " collapsed" : ""}`}>
          <div className="sidebar-top">
            {!sidebarCollapsed && <div className="pane-title">Arquivos</div>}
            <button
              className="icon-btn sidebar-toggle"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? "Abrir barra de arquivos" : "Minimizar barra de arquivos"}
              aria-expanded={!sidebarCollapsed}
              {...dicaDe(sidebarCollapsed, sidebarCollapsed ? "Abrir barra de arquivos" : "Minimizar barra de arquivos")}
            >
              <PainelIcon />
            </button>
          </div>
          {!sidebarCollapsed && (
            <div className="files-pane">
              {root ? (
                <FileTree
                  root={root}
                  version={treeVersion}
                  activePath={activePath}
                  onOpenFile={openFile}
                />
              ) : (
                <p className="muted">Abra uma pasta para ver os arquivos.</p>
              )}
            </div>
          )}
          {renderSettingsFoot("", sidebarCollapsed)}
        </aside>

        <div
          className={`col-split${sidebarCollapsed ? " col-split-off" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar coluna da esquerda"
          onPointerDown={startColDrag("left")}
        />

        <main className="editor-area">
          <div className="view-switch">
            <div className="seg" role="tablist">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  role="tab"
                  aria-selected={view === v.id}
                  className={view === v.id ? "active" : ""}
                  onClick={() => setView(v.id)}
                  title={tooltip(v.label)}
                >
                  <Icon name={v.id === "editor" ? "editor" : v.id === "terminals" ? "terminal" : "graph"} />
                  {v.id === "terminals" && terms.length > 0 ? `${v.label} · ${terms.length}` : v.label}
                </button>
              ))}
            </div>
          </div>
          <div className="view-bar glass" />

          <div className="view-body">
            <div className={`view ${view === "editor" ? "" : "hidden"}`}>
              {files.length > 0 && (
                <div className="tabs">
                  {files.map((f) => (
                    <div
                      key={f.path}
                      className={`tab ${f.path === activePath ? "tab-active" : ""}`}
                      onClick={() => setActivePath(f.path)}
                    >
                      <span>
                        {f.name}
                        {f.content !== f.saved ? " ●" : ""}
                      </span>
                      <button
                        className="tab-close"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeFile(f.path);
                        }}
                        aria-label={`Fechar ${f.name}`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {active ? (
                <CodeMirror
                  key={active.path}
                  className="editor"
                  value={active.content}
                  height="100%"
                  theme="none"
                  extensions={[...languageFor(active.name), ...editorExt]}
                  onChange={(value) => updateContent(active.path, value)}
                />
              ) : (
                <div className="empty">
                  <p>Escolha um arquivo na árvore para editar.</p>
                  <p className="muted">Cmd+S salva o arquivo aberto.</p>
                </div>
              )}
            </div>

            <div className={`view ${view === "terminals" ? "" : "hidden"}`}>
              <TerminalSurface
                sessions={terms}
                activeId={activeTermId}
                onSelect={setActiveTermId}
                onAdd={requestTerminal}
                onClose={closeTerminal}
                onChangeModel={changeModel}
                onChangeEffort={changeEffort}
                onOpenOrquestrador={() => openTerminal(ORQUESTRADOR_MODEL, ORQUESTRADOR_EFFORT, "orquestrador")}
                onOpenSimples={() => openTerminal(SHELL_MODEL, "")}
                onReopen={reopenEnded}
                pastaAtual={root}
              />
            </div>

            <div className={`view ${view === "graph" ? "" : "hidden"}`}>
              {root ? (
                <BranchGraph
                  root={root}
                  version={treeVersion}
                  full={fullGraph}
                  onToggleFull={() => setGraphFull((v) => !v)}
                />
              ) : (
                <div className="empty">
                  <p className="muted">Abra uma pasta para ver o grafo.</p>
                </div>
              )}
              {root && fullGraph && renderSettingsFoot("graph-foot")}
            </div>
          </div>

        </main>

        <div
          className={`col-split${panelCollapsed ? " col-split-off" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar coluna da direita"
          onPointerDown={startColDrag("right")}
        />

        <SidePanel
          root={root}
          version={treeVersion}
          activeFile={active}
          onStatus={setStatus}
          tab={panelTab}
          onTab={setPanelTab}
          recolhido={panelCollapsed}
          onRecolher={togglePanel}
          onAbrirAba={abrirAbaDoPainel}
        />
      </div>

      {themesOpen && <ThemesScreen onClose={() => setThemesOpen(false)} />}
      {palette && <CommandPalette onRun={runCommand} onClose={() => setPalette(false)} />}
      {modalNaoSalvo}

      <footer className="statusbar glass">
        <span className="statusbar-text">{status}</span>
        <UsageRing />
      </footer>

      {asking &&
        (askMode === "tela" ? (
          <TerminalLauncher onCancel={() => setAsking(false)} onConfirm={confirmChoice} />
        ) : (
          <TerminalChooser onCancel={() => setAsking(false)} onDone={confirmChoice} />
        ))}
    </div>
  );
}
