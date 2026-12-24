import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { UsageCard } from "./UsagePanel";

type ActiveFile = { path: string; name: string; content: string };

export type PanelTab = "git" | "claude";

type Props = {
  root: string | null;
  version: number;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
};

/** Coluna da direita: Git e Claude. Pull requests ficam na aba Grafo. */
export function SidePanel({ root, activeFile, onStatus, tab, onTab }: Props) {
  return (
    <aside className="panel">
      <nav className="seg panel-tabs" role="tablist">
        {(["git", "claude"] as PanelTab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? "active" : ""}
            onClick={() => onTab(t)}
          >
            {t === "git" ? "Git" : "Claude"}
          </button>
        ))}
      </nav>
      <div className="panel-body">
        {!root && <p className="muted">Abra uma pasta para usar este painel.</p>}
        {root && tab === "git" && (
          <GitView root={root} activeFile={activeFile} onStatus={onStatus} />
        )}
        {root && tab === "claude" && (
          <ClaudeView root={root} activeFile={activeFile} onStatus={onStatus} />
        )}
      </div>
    </aside>
  );
}

function GitView({
  activeFile,
  onStatus,
}: {
  root: string;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
}) {
  const [output, setOutput] = useState("");
  const [title, setTitle] = useState("");

  const show = async (label: string, cmd: string, args?: Record<string, unknown>) => {
    try {
      const text = await invoke<string>(cmd, args);
      setTitle(label);
      setOutput(text.trim() || "(sem saída)");
    } catch (e) {
      setTitle(label);
      setOutput(String(e));
      onStatus(String(e));
    }
  };

  return (
    <div className="stack">
      <div className="row-buttons">
        <button onClick={() => show("Status", "git_status")}>Status</button>
        <button onClick={() => show("Branches", "git_branches")}>Branches</button>
        <button onClick={() => show("Histórico", "git_log")}>Histórico</button>
        <button onClick={() => show("Diff da worktree", "git_diff")}>Diff</button>
        {activeFile && (
          <button
            onClick={() =>
              show(`Diff de ${activeFile.name}`, "git_diff", { path: activeFile.path })
            }
          >
            Diff do arquivo
          </button>
        )}
      </div>
      {title && <div className="section-title">{title}</div>}
      <pre className="output">{output || "Escolha uma visão acima."}</pre>
    </div>
  );
}

const CLAUDE_HINT =
  "Sem API: o texto é copiado e você cola no terminal do Claude Code, que usa o seu plano.";

function ClaudeView({
  activeFile,
  onStatus,
}: {
  root: string;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
}) {
  const [includeFile, setIncludeFile] = useState(true);
  const [includeDiff, setIncludeDiff] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const copyForTerminal = async () => {
    const question = prompt.trim();
    if (!question || busy) return;
    setBusy(true);
    try {
      // O contexto vai junto com a pergunta, pronto para colar no terminal do Claude Code.
      const parts: string[] = [];
      if (includeFile && activeFile) {
        parts.push(`Arquivo aberto: ${activeFile.path}\n\`\`\`\n${activeFile.content}\n\`\`\``);
      }
      if (includeDiff) {
        const diff = await invoke<string>("git_diff", { path: null });
        if (diff.trim()) {
          parts.push(`Diff atual (git):\n\`\`\`diff\n${diff.slice(0, 60000)}\n\`\`\``);
        }
      }
      const text = [...parts, question].join("\n\n");
      await navigator.clipboard.writeText(text);
      setPrompt("");
      onStatus("Copiado. Cole no terminal do Claude Code (Cmd+V).");
    } catch (e) {
      onStatus(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <UsageCard />
      <p className="muted small">{CLAUDE_HINT}</p>

      <div className="checks">
        <label>
          <input
            type="checkbox"
            checked={includeFile}
            onChange={(e) => setIncludeFile(e.target.checked)}
          />
          Incluir arquivo aberto{activeFile ? `: ${activeFile.name}` : ""}
        </label>
        <label>
          <input
            type="checkbox"
            checked={includeDiff}
            onChange={(e) => setIncludeDiff(e.target.checked)}
          />
          Incluir diff do Git
        </label>
      </div>

      <textarea
        rows={4}
        placeholder="Escreva a pergunta para o Claude Code… (Cmd+Enter copia)"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") copyForTerminal();
        }}
      />
      <div className="row-buttons">
        <button onClick={copyForTerminal} disabled={busy || !prompt.trim()}>
          Copiar para o terminal
        </button>
      </div>
    </div>
  );
}
