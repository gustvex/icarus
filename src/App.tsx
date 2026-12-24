import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ask, open as openDialog } from "@tauri-apps/plugin-dialog";
import CodeMirror from "@uiw/react-codemirror";
import { FileTree } from "./FileTree";
import { PrView, SidePanel, type PanelTab } from "./SidePanel";
import { BranchGraph } from "./BranchGraph";
import { TerminalLauncher, TerminalSurface, modelName, type Place, type TermInfo } from "./Terminals";
import { TerminalChooser } from "./TerminalChooser";
import { forgetTerm } from "./terminalBus";
import { languageFor } from "./languages";
import { Icon } from "./Icons";
import { COMMAND_GROUPS, SHORTCUTS, isShortcut, tooltip, type CommandId } from "./commands";
import "./App.css";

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

const readWidth = (key: string, fallback: number, min: number): number => {
  const n = parseInt(localStorage.getItem(key) ?? "", 10);
  return Number.isFinite(n) ? Math.max(n, min) : fallback;
};

export default function App() {
  const [root, setRoot] = useState<string | null>(null);
  const [files, setFiles] = useState<OpenFile[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [treeVersion, setTreeVersion] = useState(0);
  const [status, setStatus] = useState("Abra uma pasta para começar.");

  const [view, setView] = useState<View>("editor");
  const [terms, setTerms] = useState<TermInfo[]>([]);
  const [activeTerm, setActiveTerm] = useState<Record<Place, string | null>>({ tab: null, bottom: null });
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [askMode, setAskMode] = useState<AskMode>(readAskMode);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("git");
  const [dockHeight, setDockHeight] = useState(260);
  const mainRef = useRef<HTMLElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [colLeft, setColLeft] = useState(() => readWidth(COL_LEFT_KEY, 240, COL_LEFT_MIN));
  const [colRight, setColRight] = useState(() => readWidth(COL_RIGHT_KEY, 340, COL_RIGHT_MIN));

  // Refs para usar o valor mais recente dentro de atalhos e eventos.
  const filesRef = useRef(files);
  filesRef.current = files;
  const activeRef = useRef(activePath);
  activeRef.current = activePath;

  const active = files.find((f) => f.path === activePath) ?? null;

  const openPath = async (picked: string) => {
    try {
      const opened = await invoke<string>("open_workspace", { path: picked });
      setRoot(opened);
      setFiles([]);
      setActivePath(null);
      setTreeVersion((v) => v + 1);
      setStatus(`Pasta aberta: ${opened}`);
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

  const saveFile = useCallback(async (path: string) => {
    const file = filesRef.current.find((f) => f.path === path);
    if (!file) return;
    try {
      await invoke("write_file", { path, content: file.content });
      setFiles((prev) =>
        prev.map((f) => (f.path === path ? { ...f, saved: file.content } : f)),
      );
      setStatus(`Salvo: ${file.name}`);
    } catch (e) {
      setStatus(String(e));
    }
  }, []);

  const closeFile = async (path: string) => {
    const file = filesRef.current.find((f) => f.path === path);
    if (!file) return;
    if (file.content !== file.saved) {
      const discard = await ask(`"${file.name}" tem alterações não salvas. Descartar?`, {
        title: "Icarus",
        kind: "warning",
      });
      if (!discard) return;
    }
    setFiles((prev) => prev.filter((f) => f.path !== path));
    if (activeRef.current === path) {
      const rest = filesRef.current.filter((f) => f.path !== path);
      setActivePath(rest.length ? rest[rest.length - 1].path : null);
    }
  };

  // ----- Terminais -----

  const openTerminal = async (model: string, place: Place) => {
    setLauncherOpen(false);
    const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    try {
      await invoke("term_open", { id, model });
      setTerms((prev) => [...prev, { id, model, place, ended: false }]);
      setActiveTerm((prev) => ({ ...prev, [place]: id }));
      if (place === "tab") setView("terminals");
      setStatus(`Terminal aberto com ${modelName(model)}.`);
    } catch (e) {
      setStatus(String(e));
    }
  };

  // Abre o fluxo de perguntas conforme o ajuste: janela (modal) ou terminal (chooser).
  // Modelo e lugar são sempre perguntados, nos dois modos.
  const requestTerminal = useCallback(() => {
    if (!root) return;
    if (readAskMode() === "terminal") setChooserOpen(true);
    else setLauncherOpen(true);
  }, [root]);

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

  const closeTerminal = async (id: string) => {
    const closed = terms.find((t) => t.id === id);
    await invoke("term_close", { id }).catch(() => {});
    forgetTerm(id);
    if (closed) {
      const sameGroup = terms.filter((t) => t.id !== id && t.place === closed.place);
      setActiveTerm((prev) =>
        prev[closed.place] === id
          ? { ...prev, [closed.place]: sameGroup[sameGroup.length - 1]?.id ?? null }
          : prev,
      );
    }
    setTerms((prev) => prev.filter((t) => t.id !== id));
  };

  const selectTerminal = (place: Place) => (id: string) =>
    setActiveTerm((prev) => ({ ...prev, [place]: id }));

  // Marca o terminal como encerrado quando o processo do Claude Code termina.
  useEffect(() => {
    const unlisten = listen<string>("term-exit", (e) => {
      setTerms((prev) => prev.map((t) => (t.id === e.payload ? { ...t, ended: true } : t)));
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Arrastar a borda do painel de terminal de baixo.
  const startDockDrag = (e: ReactPointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const rect = mainRef.current?.getBoundingClientRect();
      if (!rect) return;
      const h = rect.bottom - ev.clientY;
      setDockHeight(Math.min(Math.max(h, 120), rect.height - 140));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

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
        document.querySelector(".prs-pane")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        break;
      case "settings":
        setSettingsOpen(true);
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

  const tabTerms = terms.filter((t) => t.place === "tab");
  const bottomTerms = terms.filter((t) => t.place === "bottom");

  return (
    <div className="app">
      <header className="topbar glass">
        <strong className="brand">Icarus</strong>
        <button onClick={openFolder} title={tooltip("Abrir pasta")}>Abrir pasta</button>
        <span className="root-path" title={root ?? ""}>
          {root ?? "Nenhuma pasta aberta"}
        </span>
      </header>

      <div
        className="workspace"
        ref={workspaceRef}
        style={{
          gridTemplateColumns: `${colLeft}px ${DIVIDER_PX}px minmax(${CENTER_MIN}px, 1fr) ${DIVIDER_PX}px ${colRight}px`,
        }}
      >
        <aside className="sidebar glass">
          <div className="files-pane">
            <div className="pane-title">Arquivos</div>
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
          <section className="prs-pane" aria-label="Pull requests">
            <div className="pane-title">Pull requests</div>
            <div className="prs-body">
              {root ? (
                <PrView root={root} version={treeVersion} onStatus={setStatus} />
              ) : (
                <p className="muted">Abra uma pasta para ver os PRs.</p>
              )}
            </div>
          </section>
        </aside>

        <div
          className="col-split"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar coluna da esquerda"
          onPointerDown={startColDrag("left")}
        />

        <main className="editor-area" ref={mainRef}>
          <div className="view-bar glass">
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
                  {v.id === "terminals" && tabTerms.length > 0
                    ? `${v.label} · ${tabTerms.length}`
                    : v.label}
                </button>
              ))}
            </div>
            <div className="bar-right">
              <button onClick={() => setPalette(true)} title={tooltip("Lista de comandos", SHORTCUTS.palette)}>
                Comandos
              </button>
              <button onClick={requestTerminal} disabled={!root} title={tooltip("Novo terminal", SHORTCUTS.newTerminal)}>
                <Icon name="plus" /> Terminal
              </button>
              <div className="settings-wrap" ref={settingsRef}>
                <button
                  className="icon-btn"
                  onClick={() => setSettingsOpen((v) => !v)}
                  aria-label="Ajustes"
                  aria-expanded={settingsOpen}
                  title={tooltip("Ajustes")}
                >
                  <Icon name="gear" />
                </button>
                {settingsOpen && (
                  <div className="popover glass" role="dialog" aria-label="Ajustes">
                    <div className="popover-title">Perguntas ao abrir terminal</div>
                    {(
                      [
                        ["tela", "Na tela", "Janela com botões para escolher"],
                        ["terminal", "No terminal", "Perguntas digitadas numa janela de terminal"],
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
                  </div>
                )}
              </div>
            </div>
          </div>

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
                  theme="dark"
                  extensions={languageFor(active.name)}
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
                place="tab"
                sessions={terms}
                activeId={activeTerm.tab}
                onSelect={selectTerminal("tab")}
                onAdd={requestTerminal}
                onClose={closeTerminal}
              />
            </div>

            <div className={`view ${view === "graph" ? "" : "hidden"}`}>
              {root ? (
                <BranchGraph root={root} version={treeVersion} />
              ) : (
                <div className="empty">
                  <p className="muted">Abra uma pasta para ver o grafo.</p>
                </div>
              )}
            </div>
          </div>

          {bottomTerms.length > 0 && (
            <>
              <div
                className="dock-handle"
                role="separator"
                aria-orientation="horizontal"
                onPointerDown={startDockDrag}
              />
              <div className="dock glass-solid" style={{ height: dockHeight }}>
                <TerminalSurface
                  place="bottom"
                  sessions={terms}
                  activeId={activeTerm.bottom}
                  onSelect={selectTerminal("bottom")}
                  onAdd={requestTerminal}
                  onClose={closeTerminal}
                />
              </div>
            </>
          )}
        </main>

        <div
          className="col-split"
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
        />
      </div>

      {palette && (
        <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && setPalette(false)}>
          <div className="modal palette" role="dialog" aria-label="Lista de comandos">
            <h2>Lista de comandos</h2>
            {COMMAND_GROUPS.map((g) => (
              <div key={g.group} className="palette-group">
                <div className="section-title">{g.group}</div>
                {g.items.map((c) => (
                  <button key={c.id} className="palette-item" onClick={() => runCommand(c.id)}>
                    <span>{c.label}</span>
                    {c.shortcut && <kbd>{c.shortcut}</kbd>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <footer className="statusbar glass">{status}</footer>

      {launcherOpen && (
        <TerminalLauncher onCancel={() => setLauncherOpen(false)} onConfirm={openTerminal} />
      )}
      {chooserOpen && (
        <TerminalChooser
          onCancel={() => setChooserOpen(false)}
          onDone={(model, place) => {
            setChooserOpen(false);
            openTerminal(model, place);
          }}
        />
      )}
    </div>
  );
}
