import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { UsageCard } from "./UsagePanel";
import { DesignIcon } from "./DesignIcon";
import { PainelIcon } from "./PainelIcone";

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

/** Lê a saída de `git status --short --branch` em frases e lista de arquivos. */
export function parseGitStatus(text: string) {
  const lines = text.split("\n");
  const header = lines[0]?.startsWith("## ") ? lines[0].slice(3) : "";
  const body = header ? lines.slice(1) : lines;

  const bracket = header.indexOf(" [");
  const track = bracket >= 0 ? header.slice(bracket + 2, -1) : "";
  const names = bracket >= 0 ? header.slice(0, bracket) : header;
  const dots = names.indexOf("...");
  let branch = dots >= 0 ? names.slice(0, dots) : names;
  const upstream = dots >= 0 ? names.slice(dots + 3) : null;
  if (branch.startsWith("No commits yet on ")) branch = branch.slice("No commits yet on ".length);

  const ahead = Number(track.match(/ahead (\d+)/)?.[1] ?? 0);
  const behind = Number(track.match(/behind (\d+)/)?.[1] ?? 0);
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  let sync: string;
  if (branch.startsWith("HEAD")) sync = "sem branch (HEAD solto)";
  else if (!upstream) sync = "sem origin configurado";
  else if (track.includes("gone")) sync = `a branch remota ${upstream} foi apagada`;
  else if (ahead && behind) sync = `${ahead} ${plural(ahead, "commit", "commits")} à frente e ${behind} atrás de ${upstream}`;
  else if (ahead) sync = `${ahead} ${plural(ahead, "commit", "commits")} à frente de ${upstream}`;
  else if (behind) sync = `${behind} ${plural(behind, "commit", "commits")} atrás de ${upstream}`;
  else sync = `em dia com ${upstream}`;

  const files = body
    .filter((l) => l.trim().length > 0)
    .map((l) => ({ code: l.slice(0, 2), path: l.slice(3), staged: l[0] !== " " && l[0] !== "?" }));

  return { branch: branch || "(sem branch)", sync, upstream, files };
}

function fileLabel(code: string): string {
  if (code === "??") return "Não rastreado";
  if (code.includes("U")) return "Conflito";
  if (code.includes("A")) return "Novo";
  if (code.includes("D")) return "Excluído";
  if (code.includes("R")) return "Renomeado";
  return "Modificado";
}

type FileKind = "modificado" | "novo" | "apagado";

/** Agrupa o arquivo em Modificados, Novos ou Removidos (conflito e renomeado ficam em Modificados). */
function kindOf(code: string): FileKind {
  const label = fileLabel(code);
  if (label === "Novo" || label === "Não rastreado") return "novo";
  if (label === "Excluído") return "apagado";
  return "modificado";
}

const KIND_ICON: Record<FileKind, "git-modificado" | "git-novo" | "git-apagado"> = {
  modificado: "git-modificado",
  novo: "git-novo",
  apagado: "git-apagado",
};

const GROUPS: { kind: FileKind; title: string; empty: string }[] = [
  { kind: "modificado", title: "MODIFICADOS", empty: "Nenhum arquivo modificado." },
  { kind: "novo", title: "NOVOS", empty: "Nenhum arquivo novo." },
  { kind: "apagado", title: "REMOVIDOS", empty: "Nenhum arquivo removido." },
];

function GitStatusView({ text }: { text: string }) {
  const s = parseGitStatus(text);
  const [raw, setRaw] = useState(false);
  const [message, setMessage] = useState("");
  const inSync = s.upstream !== null && s.sync === `em dia com ${s.upstream}`;
  const total = s.files.length;
  const commitLabel = `Commitar ${total} ${total === 1 ? "arquivo" : "arquivos"}`;

  return (
    <div className="git-status">
      <div className="git-state">
        <DesignIcon name={inSync ? "ok" : "aviso"} size={20} />
        <div>
          <p className="git-summary">
            {inSync ? `Sincronizado com ${s.upstream}` : s.sync}
          </p>
          <p className="muted small">Branch {s.branch}</p>
        </div>
        <button type="button" className="link-button git-raw-toggle" onClick={() => setRaw((v) => !v)}>
          {raw ? "Ocultar saída bruta" : "Ver saída bruta"}
        </button>
      </div>

      {raw && <pre className="output">{text}</pre>}

      {total === 0 ? (
        <p className="muted small">Nenhum arquivo alterado.</p>
      ) : (
        GROUPS.map((g) => {
          const items = s.files.filter((f) => kindOf(f.code) === g.kind);
          return (
            <section key={g.kind} className="git-group">
              <div className="section-title">
                {g.title} · {items.length}
              </div>
              {items.length === 0 ? (
                <p className="muted small">{g.empty}</p>
              ) : (
                <ul className="git-files">
                  {items.map((f) => (
                    <li key={f.path + f.code}>
                      <DesignIcon name={KIND_ICON[g.kind]} size={16} />
                      <span className="git-path">{f.path}</span>
                      {f.staged && <span className="git-staged muted small">preparado</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}

      <div className="git-commit">
        <textarea
          rows={2}
          placeholder="Mensagem do commit"
          aria-label="Mensagem do commit"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <button type="button" className="git-commit-main" disabled>
          {commitLabel}
        </button>
        <button type="button" className="git-push" disabled>
          {s.upstream ? `Enviar para ${s.upstream}` : "Enviar"}
        </button>
        <p className="muted small">Commit e envio ainda não estão ligados neste painel.</p>
      </div>
    </div>
  );
}

function GitError({ title, text }: { title: string; text: string }) {
  const [raw, setRaw] = useState(false);
  return (
    <div className="git-status">
      <div className="section-title">{title}</div>
      <p className="muted small">Não foi possível ler o Git desta pasta.</p>
      <button type="button" className="link-button git-raw-toggle" onClick={() => setRaw((v) => !v)}>
        {raw ? "Ocultar saída bruta" : "Ver saída bruta"}
      </button>
      {raw && <pre className="output">{text}</pre>}
    </div>
  );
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
  const [output, setOutput] = useState<{ title: string; text: string; error?: boolean } | null>(null);
  const filePath = activeFile?.path ?? null;

  useEffect(() => {
    let alive = true;
    const spec = gitSpec(tab, activeFile);
    invoke<string>(spec.cmd, spec.args)
      .then((text) => {
        if (alive) setOutput({ title: spec.title, text: text.trim() });
      })
      .catch((e) => {
        if (!alive) return;
        setOutput({ title: spec.title, text: String(e), error: true });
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
      {output && !output.error && !output.text ? (
        <>
          <div className="section-title">{output.title}</div>
          <p className="muted small">Nada a mostrar nesta visão.</p>
        </>
      ) : output && tab === "status" && !output.error ? (
        <>
          <div className="section-title">{output.title}</div>
          <GitStatusView text={output.text} />
        </>
      ) : output?.error ? (
        <GitError title={output.title} text={output.text} />
      ) : output ? (
        <>
          <div className="section-title">{output.title}</div>
          <pre className="output">{output.text}</pre>
        </>
      ) : (
        <p className="muted small">Lendo o Git…</p>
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
