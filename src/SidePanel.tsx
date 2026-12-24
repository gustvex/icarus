import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

type ActiveFile = { path: string; name: string; content: string };

type Props = {
  root: string | null;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
};

type Tab = "git" | "prs" | "claude";

export function SidePanel({ root, activeFile, onStatus }: Props) {
  const [tab, setTab] = useState<Tab>("git");
  return (
    <aside className="panel">
      <nav className="panel-tabs">
        {(["git", "prs", "claude"] as Tab[]).map((t) => (
          <button
            key={t}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t === "git" ? "Git" : t === "prs" ? "Pull requests" : "Claude"}
          </button>
        ))}
      </nav>
      <div className="panel-body">
        {!root && <p className="muted">Abra uma pasta para usar este painel.</p>}
        {root && tab === "git" && (
          <GitView root={root} activeFile={activeFile} onStatus={onStatus} />
        )}
        {root && tab === "prs" && <PrView root={root} onStatus={onStatus} />}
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

type BranchStat = { branch: string; ahead: number; behind: number; fork: string; ok: boolean };

/** Gráfico de um PR: a `main` como linha de base e a branch do PR saindo dela. */
function PrGraph({ stat }: { stat: BranchStat | undefined }) {
  if (!stat) return <div className="pr-graph-empty muted small">Calculando…</div>;
  if (!stat.ok) return <div className="pr-graph-empty muted small">Branch não está no computador.</div>;

  const W = 260;
  const MAIN_Y = 22;
  const BR_Y = 10;
  const shown = Math.min(stat.ahead, 10);
  const step = shown > 0 ? Math.min(26, (W - 60) / shown) : 0;
  const forkX = 36;
  const dots = Array.from({ length: shown }, (_, i) => forkX + (i + 1) * step);
  const endX = dots.length ? dots[dots.length - 1] : forkX;
  const mainEnd = W - 14;

  return (
    <svg className="pr-graph" viewBox={`0 0 ${W} 38`} width="100%" role="img" aria-label={`${stat.ahead} commits à frente, ${stat.behind} atrás da main`}>
      {/* linha da main */}
      <line x1="10" y1={MAIN_Y} x2={mainEnd} y2={MAIN_Y} stroke="#7aa2f7" strokeWidth="2" strokeLinecap="round" />
      <circle cx={forkX} cy={MAIN_Y} r="4" fill="#7aa2f7" />
      <text x="10" y={MAIN_Y - 6} className="pr-label">main</text>
      {/* branch do PR: sai do ponto de bifurcação */}
      {stat.ahead > 0 ? (
        <>
          <path
            d={`M ${forkX} ${MAIN_Y} C ${forkX + 10} ${MAIN_Y}, ${forkX + 10} ${BR_Y}, ${forkX + 22} ${BR_Y} L ${endX} ${BR_Y}`}
            stroke="#9ece6a"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          {dots.map((x, i) => (
            <circle key={i} cx={x} cy={BR_Y} r="3.5" fill="#9ece6a" />
          ))}
          <text x={endX + 8} y={BR_Y + 4} className="pr-label ok">
            +{stat.ahead}
          </text>
        </>
      ) : (
        <text x={forkX + 8} y={BR_Y + 4} className="pr-label muted">
          sem commits novos
        </text>
      )}
      {stat.behind > 0 && (
        <text x={mainEnd} y={MAIN_Y + 14} textAnchor="end" className="pr-label warn">
          {stat.behind} atrás da main
        </text>
      )}
    </svg>
  );
}

function PrView({ root, onStatus }: { root: string; onStatus: (msg: string) => void }) {
  const [prs, setPrs] = useState<Pr[] | null>(null);
  const [stats, setStats] = useState<Record<string, BranchStat>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const raw = await invoke<string>("github_prs");
      const list = JSON.parse(raw) as Pr[];
      setPrs(list);
      setError(null);
      const found = await invoke<BranchStat[]>("git_branch_stats", {
        branches: list.map((p) => p.headRefName),
      });
      setStats(Object.fromEntries(found.map((s) => [s.branch, s])));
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
          <PrGraph stat={stats[pr.headRefName]} />
        </div>
      ))}
    </div>
  );
}

type ChatEntry = { role: "user" | "assistant"; label: string; content: string };

const DEFAULT_MODEL = "claude-sonnet-5-6";

function ClaudeView({
  activeFile,
  onStatus,
}: {
  root: string;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
}) {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [includeFile, setIncludeFile] = useState(true);
  const [includeDiff, setIncludeDiff] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoke<boolean>("has_anthropic_key").then(setHasKey).catch(() => setHasKey(false));
  }, []);

  const saveKey = async () => {
    try {
      await invoke("save_anthropic_key", { key: keyInput });
      setKeyInput("");
      setHasKey(true);
      onStatus("Chave da Anthropic salva.");
    } catch (e) {
      onStatus(String(e));
    }
  };

  const send = async () => {
    const question = prompt.trim();
    if (!question || busy) return;
    setBusy(true);
    try {
      // O contexto vai junto com a pergunta, mas o histórico mostra só o que você escreveu.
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
      const apiMessages = [
        ...chat.map((c) => ({ role: c.role, content: c.content })),
        { role: "user" as const, content: [...parts, question].join("\n\n") },
      ];
      const reply = await invoke<string>("ask_claude", { model, messages: apiMessages });
      setChat((prev) => [
        ...prev,
        { role: "user", label: question, content: apiMessages[apiMessages.length - 1].content },
        { role: "assistant", label: reply, content: reply },
      ]);
      setPrompt("");
    } catch (e) {
      onStatus(String(e));
      setChat((prev) => [...prev, { role: "assistant", label: `Erro: ${e}`, content: "" }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {hasKey === false && (
        <div className="key-box">
          <p className="muted">
            Cole sua chave da API da Anthropic. Ela fica salva só no seu computador.
          </p>
          <input
            type="password"
            placeholder="sk-ant-…"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
          />
          <button onClick={saveKey} disabled={!keyInput.trim()}>
            Salvar chave
          </button>
        </div>
      )}
      {hasKey && <p className="muted small">Chave da Anthropic configurada.</p>}

      <label className="field">
        Modelo
        <input value={model} onChange={(e) => setModel(e.target.value)} />
      </label>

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

      <div className="chat">
        {chat.map((c, i) => (
          <div key={i} className={`bubble ${c.role}`}>
            {c.label}
          </div>
        ))}
        {busy && <div className="muted small">Claude está respondendo…</div>}
      </div>

      <textarea
        rows={4}
        placeholder="Pergunte algo sobre o arquivo ou a worktree… (Cmd+Enter envia)"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") send();
        }}
      />
      <div className="row-buttons">
        <button onClick={send} disabled={busy || !prompt.trim()}>
          Enviar
        </button>
        <button onClick={() => setChat([])} disabled={busy || chat.length === 0}>
          Limpar conversa
        </button>
      </div>
    </div>
  );
}
