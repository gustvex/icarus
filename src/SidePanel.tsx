import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { BranchGraph } from "./BranchGraph";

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

/** Coluna da direita: Git e Claude. Pull requests fica na coluna da esquerda. */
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

type Pr = {
  number: number;
  title: string;
  headRefName: string;
  isDraft: boolean;
  url: string;
  author: { login: string } | null;
};


export function PrView({
  root,
  version,
  onStatus,
}: {
  root: string;
  version: number;
  onStatus: (msg: string) => void;
}) {
  const [prs, setPrs] = useState<Pr[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const raw = await invoke<string>("github_prs");
      const list = JSON.parse(raw) as Pr[];
      setPrs(list);
      setError(null);
    } catch (e) {
      setError(String(e));
      setPrs(null);
      onStatus(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // Recarrega quando a pasta muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root]);

  return (
    <div className="stack">
      {/* Mesmo gráfico da página central: mostra onde cada PR está nas branches. */}
      <BranchGraph root={root} version={version} />
      <div className="row-buttons">
        <button onClick={load} disabled={loading}>
          {loading ? "Carregando…" : "Atualizar"}
        </button>
      </div>
      {error && (
        <p className="error">
          Não consegui listar os PRs. Verifique se o GitHub CLI (<code>gh</code>) está
          instalado e logado: {error}
        </p>
      )}
      {prs && prs.length === 0 && <p className="muted">Nenhum PR aberto.</p>}
      {prs?.map((pr) => (
        <div key={pr.number} className="pr-item glass-card">
          <button className="pr-card" onClick={() => openUrl(pr.url)}>
            <span className="pr-title">
              #{pr.number} {pr.title}
              {pr.isDraft ? " (rascunho)" : ""}
            </span>
            <span className="muted">
              {pr.headRefName} · {pr.author?.login ?? "desconhecido"}
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}

type RateWindow = { used_percentage?: number; resets_at?: number | string };
type ClaudeUsage = { rate_limits?: { five_hour?: RateWindow; seven_day?: RateWindow } };

/** Converte o horário de redefinição (segundos, milissegundos ou texto) em milissegundos. */
function resetMs(value: number | string | undefined): number | null {
  if (value === undefined) return null;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function resetText(value: number | string | undefined): string {
  const ms = resetMs(value);
  if (ms === null) return "";
  const left = ms - Date.now();
  if (left <= 0) return "Redefinido";
  const mins = Math.floor(left / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const minutes = mins % 60;
  return days > 0 ? `Redefinição em ${days} d ${hours} h` : `Redefinição em ${hours} h ${minutes} min`;
}

function UsageRow({
  label,
  win,
  kind,
}: {
  label: string;
  win: RateWindow | undefined;
  kind: "session" | "week";
}) {
  if (!win || typeof win.used_percentage !== "number") {
    return (
      <div className="usage-row">
        <div className="usage-line">
          <span className="usage-pct">—</span>
          <span className="muted small">{label}: sem dados ainda</span>
        </div>
      </div>
    );
  }
  const left = Math.max(0, Math.min(100, Math.round(100 - win.used_percentage)));
  return (
    <div className="usage-row">
      <div className="usage-line">
        <span className="usage-pct">{left}%</span>
        <span className="muted">{label}</span>
      </div>
      <div className="usage-bar">
        <div className={`usage-fill ${kind}`} style={{ width: `${left}%` }} />
      </div>
      <div className="usage-reset muted small">{resetText(win.resets_at)}</div>
    </div>
  );
}

/** Uso do plano do Claude Code (sessão e semana), lido do que o próprio Claude Code informa. */
function UsageCard() {
  const [usage, setUsage] = useState<ClaudeUsage | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const raw = await invoke<string>("claude_usage");
      setUsage(raw.trim() ? (JSON.parse(raw) as ClaudeUsage) : null);
    } catch {
      setUsage(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const rl = usage?.rate_limits;
  return (
    <div className="usage glass-card">
      <div className="usage-head">
        <strong>Claude</strong>
        <button onClick={load} disabled={loading}>
          {loading ? "…" : "Atualizar"}
        </button>
      </div>
      {!rl ? (
        <p className="muted small">
          Ainda sem dados. Abra um terminal do Claude (+ Terminal) e envie uma mensagem; o uso
          aparece aqui.
        </p>
      ) : (
        <>
          <UsageRow label="Sessão restante" win={rl.five_hour} kind="session" />
          <UsageRow label="Por semana restante" win={rl.seven_day} kind="week" />
        </>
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
