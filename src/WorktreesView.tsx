import { useCallback, useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Uma worktree como o backend (`git_worktrees`) devolve. */
export type WorktreeStatus = {
  path: string;
  name: string;
  branch: string | null;
  head: string;
  detached: boolean;
  bare: boolean;
  locked: boolean;
  prunable: boolean;
  is_current: boolean;
  changes: number;
  ahead_of_main: number | null;
  terminals: string[];
};

type Tone = "ok" | "warn" | "muted";

/** Estado mostrado no cartão. Só usa dados que o app realmente tem (sem "trabalhando" inventado). */
function stateOf(w: WorktreeStatus): { label: string; tone: Tone } {
  if (w.prunable) return { label: "Pasta sumida", tone: "warn" };
  if (w.locked) return { label: "Travada", tone: "warn" };
  if (w.changes > 0) return { label: "Alterações não salvas", tone: "warn" };
  if (w.terminals.length > 0) return { label: "Terminal aberto", tone: "ok" };
  return { label: "Parada", tone: "muted" };
}

function aheadText(w: WorktreeStatus): string {
  if (w.ahead_of_main === null) return "main não encontrada";
  if (w.ahead_of_main === 0) return "sem commits à frente da main";
  return `${w.ahead_of_main} ${w.ahead_of_main === 1 ? "commit" : "commits"} à frente da main`;
}

function changesText(w: WorktreeStatus): string {
  if (w.changes === 0) return "sem alterações";
  return `${w.changes} ${w.changes === 1 ? "arquivo alterado" : "arquivos alterados"}`;
}

/** Mapa à esquerda: a main como linha vertical, cada worktree extra como braço saindo dela. */
function WorktreeMap({ items }: { items: WorktreeStatus[] }) {
  const W = 300;
  const ROW = 84;
  const X_MAIN = 150;
  const SIDE = 80;
  const arms = items.slice(1);
  const H = 110 + arms.length * ROW + 30;
  return (
    <svg className="wt-map" width="100%" height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <line x1={X_MAIN} y1={24} x2={X_MAIN} y2={H} style={{ stroke: "var(--accent)" }} strokeWidth={5} />
      <circle cx={X_MAIN} cy={50} r={8} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={3} />
      <text x={X_MAIN + 18} y={54} className="wt-map-label">
        {items[0]?.branch ?? "sem branch"}
      </text>
      {arms.map((w, i) => {
        const y = 120 + i * ROW;
        const x = i % 2 === 0 ? X_MAIN + SIDE : X_MAIN - SIDE;
        const d = `M ${X_MAIN} 50 C ${X_MAIN} ${y}, ${x} ${y - 30}, ${x} ${y}`;
        return (
          <g key={w.path}>
            <path d={d} fill="none" stroke="#8a9bb5" strokeWidth={3} />
            <circle cx={x} cy={y} r={5} fill="#8a9bb5" />
            <text x={x} y={y + 20} textAnchor="middle" className="wt-map-label">
              {w.name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function WorktreeCard({ w, isMain }: { w: WorktreeStatus; isMain: boolean }) {
  const state = stateOf(w);
  return (
    <li className={`wt-card${w.is_current ? " current" : ""}`}>
      <div className="wt-card-head">
        <span className="wt-name">{w.name}</span>
        <span className="wt-branch">
          {w.branch ?? `sem branch (em ${w.head})`}
        </span>
        <span className={`wt-state ${state.tone}`}>{state.label}</span>
      </div>
      <div className="wt-line">
        {w.terminals.length > 0
          ? `${w.terminals.length} ${w.terminals.length === 1 ? "terminal aberto" : "terminais abertos"} aqui`
          : "Sem terminal aberto"}
      </div>
      <div className="wt-line muted">
        {isMain ? "branch principal" : `${changesText(w)} · ${aheadText(w)}`}
      </div>
      {w.locked && <div className="wt-line warn">Git marcou esta worktree como travada.</div>}
    </li>
  );
}

export function WorktreesView({ root, version }: { root: string; version: number }) {
  const [items, setItems] = useState<WorktreeStatus[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await invoke<WorktreeStatus[]>("git_worktrees"));
      setError(null);
    } catch (e) {
      setItems([]);
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [root, version, load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const name = branch.trim();
    if (!name) return;
    setBusy(true);
    setCreateError(null);
    try {
      await invoke<string>("git_worktree_add", { branch: name });
      setBranch("");
      setCreating(false);
      await load();
    } catch (err) {
      setCreateError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const count = items.length;

  return (
    <div className="wt-view">
      <div className="wt-toolbar">
        <span className="muted small">
          {count === 1 ? "1 pasta de trabalho" : `${count} pastas de trabalho`} do mesmo repositório
        </span>
        <button className="primary" onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
          Nova worktree
        </button>
      </div>

      {creating && (
        <form className="wt-create" onSubmit={create}>
          <input
            autoFocus
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="nome da branch, ex.: feat/login"
            aria-label="Nome da branch nova"
            disabled={busy}
          />
          <button type="submit" className="primary" disabled={busy || !branch.trim()}>
            {busy ? "Criando…" : "Criar"}
          </button>
          <button
            type="button"
            onClick={() => {
              setCreating(false);
              setCreateError(null);
            }}
            disabled={busy}
          >
            Cancelar
          </button>
          {createError && <p className="error wt-create-error">{createError}</p>}
        </form>
      )}

      {error && <p className="error">Não consegui ler as worktrees: {error}</p>}
      {!error && loading && count === 0 && <p className="muted">Carregando worktrees…</p>}

      <div className="wt-body">
        <div className="wt-map-wrap">
          <div className="muted small">Onde cada worktree está no grafo</div>
          {count > 0 && <WorktreeMap items={items} />}
        </div>
        <ul className="wt-list">
          {items.map((w, i) => (
            <WorktreeCard key={w.path} w={w} isMain={i === 0} />
          ))}
        </ul>
      </div>

      <p className="muted small wt-note">Git não deixa a mesma branch estar em duas worktrees ao mesmo tempo.</p>
    </div>
  );
}
