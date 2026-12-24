import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { UsageCard } from "./UsagePanel";
import { DesignIcon } from "./DesignIcon";
import { PainelIcon } from "./PainelIcone";
import { GitPainel } from "./GitPainel";
import "./GitPainel.css";

type ActiveFile = { path: string; name: string; content: string };

export type PanelTab = "git" | "claude";

type Props = {
  root: string | null;
  version: number;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  /** Painel recolhido: fica uma faixa de 48 px com os ícones Git e Claude. */
  recolhido: boolean;
  onRecolher: () => void;
  /** Clique num ícone da faixa: abre o painel na aba escolhida. */
  onAbrirAba: (tab: PanelTab) => void;
};

/** Coluna da direita: Git e Claude. Pull requests ficam na aba Grafo. */
export function SidePanel({
  root,
  version,
  activeFile,
  onStatus,
  tab,
  onTab,
  recolhido,
  onRecolher,
  onAbrirAba,
}: Props) {
  // Botão de recolher/abrir no topo: mesmo ícone e mesma regra de dica da barra de arquivos.
  const textoBotao = recolhido ? "Abrir painel Git e Claude" : "Minimizar painel Git e Claude";
  const botaoRecolher = (
    <button
      className="icon-btn panel-toggle"
      onClick={onRecolher}
      aria-label={textoBotao}
      aria-expanded={!recolhido}
      {...(recolhido ? { "data-tip": textoBotao } : { title: textoBotao })}
    >
      <PainelIcon />
    </button>
  );

  if (recolhido) {
    return (
      <aside className="panel collapsed">
        <div className="panel-top">{botaoRecolher}</div>
        <div className="panel-rail">
          <button
            className={`icon-btn panel-rail-btn${tab === "git" ? " active" : ""}`}
            onClick={() => onAbrirAba("git")}
            aria-label="Git"
            data-tip="Git"
          >
            <DesignIcon name="git-branches" size={18} />
          </button>
          <button
            className={`icon-btn panel-rail-btn${tab === "claude" ? " active" : ""}`}
            onClick={() => onAbrirAba("claude")}
            aria-label="Claude"
            data-tip="Claude"
          >
            <ClaudeIcon />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="panel">
      <div className="panel-top">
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
        {botaoRecolher}
      </div>
      <div className="panel-body">
        {!root && <p className="muted">Abra uma pasta para usar este painel.</p>}
        {root && tab === "git" && <GitPainel root={root} version={version} onStatus={onStatus} />}
        {root && tab === "claude" && (
          <ClaudeView root={root} activeFile={activeFile} onStatus={onStatus} />
        )}
      </div>
    </aside>
  );
}

/** Marca do Claude para a faixa recolhida: estrela de quatro pontas no traço do conjunto. */
function ClaudeIcon() {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3c.6 4.6 2.4 6.4 9 9-6.6 2.6-8.4 4.4-9 9-.6-4.6-2.4-6.4-9-9 6.6-2.6 8.4-4.4 9-9z" />
    </svg>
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
