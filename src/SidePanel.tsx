import { useEffect, useState } from "react";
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
export function SidePanel({ root, version, activeFile, onStatus, tab, onTab }: Props) {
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
          <GitView root={root} version={version} activeFile={activeFile} onStatus={onStatus} />
        )}
        {root && tab === "claude" && (
          <ClaudeView root={root} activeFile={activeFile} onStatus={onStatus} />
        )}
      </div>
    </aside>
  );
}

type GitTab = "status" | "branches" | "log" | "diff";

const GIT_TABS: [GitTab, string][] = [
  ["status", "Status"],
  ["branches", "Branches"],
  ["log", "Histórico"],
  ["diff", "Diff"],
];

/** Comando, argumentos e título de cada visão do Git. "Diff" mostra o arquivo aberto, se houver. */
function gitSpec(tab: GitTab, file: ActiveFile | null): { cmd: string; args?: Record<string, unknown>; title: string } {
  switch (tab) {
    case "status":
      return { cmd: "git_status", title: "Status" };
    case "branches":
      return { cmd: "git_branches", title: "Branches" };
    case "log":
      return { cmd: "git_log", title: "Histórico" };
    case "diff":
      return file
        ? { cmd: "git_diff", args: { path: file.path }, title: `Diff de ${file.name}` }
        : { cmd: "git_diff", args: { path: null }, title: "Diff do projeto" };
  }
}

function GitView({
  version,
  activeFile,
  onStatus,
}: {
  root: string;
  version: number;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
}) {
  // Abre sempre em Status; recarrega quando a visão, o arquivo aberto ou a pasta mudam.
  const [tab, setTab] = useState<GitTab>("status");
  const [output, setOutput] = useState<{ title: string; text: string } | null>(null);
  const filePath = activeFile?.path ?? null;

  useEffect(() => {
    let alive = true;
    const spec = gitSpec(tab, activeFile);
    invoke<string>(spec.cmd, spec.args)
      .then((text) => {
        if (alive) setOutput({ title: spec.title, text: text.trim() || "(sem saída)" });
      })
      .catch((e) => {
        if (!alive) return;
        setOutput({ title: spec.title, text: String(e) });
        onStatus(String(e));
      });
    return () => {
      alive = false;
    };
    // activeFile entra pelo caminho (filePath); onStatus muda a cada render e não deve recarregar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, filePath, version]);

  return (
    <div className="stack">
      <nav className="seg git-tabs" role="tablist" aria-label="Visões do Git">
        {GIT_TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {output ? (
        <>
          <div className="section-title">{output.title}</div>
          <pre className="output">{output.text}</pre>
        </>
      ) : (
        <p className="muted">Escolha uma visão acima.</p>
      )}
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
