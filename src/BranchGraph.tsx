import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PrDetails, PrList, type Pr } from "./PrPanel";

// Grafo de branches desenhado à mão em SVG. Cada faixa (lane) é uma coluna;
// cada commit ocupa uma linha. Não usa biblioteca de grafo.
// Ao lado do gráfico: lista de PRs abertos e painel de detalhes (commit ou PR).

type Commit = {
  hash: string;
  parents: string[];
  refs: string[];
  author: string;
  when: string;
  subject: string;
};

type Row = {
  col: number; // faixa onde o commit fica
  hadTop: boolean; // havia uma linha vindo de cima para este commit
  fromTop: number[]; // outras faixas que convergem para este commit
  passes: number[]; // faixas que só passam reto por esta linha
  edges: number[]; // faixas de destino dos pais (linha para baixo)
};

type Selection = { kind: "commit"; hash: string } | { kind: "pr"; number: number } | null;

const ROW = 30;
const LANE = 16;
const PAD = 14;
const COLORS = ["#7aa2f7", "#9ece6a", "#e0af68", "#bb9af7", "#7dcfff", "#f7768e", "#ff9e64", "#73daca"];
const colorOf = (lane: number) => COLORS[lane % COLORS.length];

function parse(raw: string): Commit[] {
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [hash, parents, refs, author, when, ...rest] = line.split("\x1f");
      return {
        hash,
        parents: parents ? parents.split(" ") : [],
        refs: refs ? refs.split(", ").filter(Boolean) : [],
        author: author ?? "",
        when: when ?? "",
        subject: rest.join("\x1f"),
      };
    });
}

function layout(commits: Commit[]): { rows: Row[]; width: number } {
  let lanes: (string | null)[] = [];
  let width = 1;
  const rows = commits.map((c) => {
    const before = lanes;
    let col = before.indexOf(c.hash);
    const hadTop = col !== -1;
    if (!hadTop) {
      col = before.indexOf(null);
      if (col === -1) col = before.length;
    }

    const after = before.slice();
    const fromTop: number[] = [];
    before.forEach((h, i) => {
      if (h === c.hash && i !== col) {
        fromTop.push(i);
        after[i] = null;
      }
    });
    after[col] = null;

    const passes: number[] = [];
    before.forEach((h, i) => {
      if (h !== null && h !== c.hash) passes.push(i);
    });

    const edges: number[] = [];
    c.parents.forEach((p, k) => {
      const existing = after.indexOf(p);
      if (existing !== -1) {
        edges.push(existing);
        return;
      }
      let slot = k === 0 ? col : after.indexOf(null);
      if (slot === -1) slot = after.length;
      after[slot] = p;
      edges.push(slot);
    });

    lanes = after;
    while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();

    width = Math.max(width, before.length, after.length, col + 1, ...edges.map((e) => e + 1), ...fromTop.map((i) => i + 1));
    return { col, hadTop, fromTop, passes, edges };
  });
  return { rows, width };
}

type Badge = { kind: "head" | "branch" | "remote" | "tag"; label: string };

function badgeOf(raw: string): Badge {
  if (raw.startsWith("HEAD -> ")) return { kind: "head", label: raw.slice(8) };
  if (raw === "HEAD") return { kind: "head", label: "HEAD" };
  if (raw.startsWith("tag: ")) return { kind: "tag", label: raw.slice(5) };
  if (raw.startsWith("origin/") || raw.startsWith("remotes/")) return { kind: "remote", label: raw };
  return { kind: "branch", label: raw };
}

/** Nome puro da branch numa referência do Git ("HEAD -> x", "origin/x" viram "x"). */
const branchName = (raw: string) => raw.replace(/^HEAD -> /, "").replace(/^origin\//, "");

function GraphSvg({
  commits,
  rows,
  width,
  prHashes,
}: {
  commits: Commit[];
  rows: Row[];
  width: number;
  prHashes: Set<string>;
}) {
  const x = (lane: number) => PAD + lane * LANE;
  const height = rows.length * ROW;
  const svgWidth = PAD * 2 + width * LANE;
  const items: ReactElement[] = [];

  rows.forEach((r, i) => {
    const y0 = i * ROW;
    const ym = y0 + ROW / 2;
    const y1 = y0 + ROW;
    const xc = x(r.col);
    const commit = commits[i];

    r.passes.forEach((l) => {
      items.push(
        <line key={`p${i}-${l}`} x1={x(l)} y1={y0} x2={x(l)} y2={y1} stroke={colorOf(l)} strokeWidth={2} />,
      );
    });
    if (r.hadTop) {
      items.push(
        <line key={`t${i}`} x1={xc} y1={y0} x2={xc} y2={ym} stroke={colorOf(r.col)} strokeWidth={2} />,
      );
    }
    r.fromTop.forEach((l) => {
      items.push(
        <path
          key={`f${i}-${l}`}
          d={`M ${x(l)} ${y0} C ${x(l)} ${ym}, ${xc} ${y0}, ${xc} ${ym}`}
          stroke={colorOf(l)}
          strokeWidth={2}
          fill="none"
        />,
      );
    });
    r.edges.forEach((t, k) => {
      const xt = x(t);
      items.push(
        <path
          key={`e${i}-${k}`}
          d={`M ${xc} ${ym} C ${xc} ${y1}, ${xt} ${ym}, ${xt} ${y1}`}
          stroke={colorOf(t)}
          strokeWidth={2}
          fill="none"
        />,
      );
    });

    const isMerge = commit.parents.length > 1;
    const isHead = commit.refs.some((ref) => ref.startsWith("HEAD"));
    // Commit que é a ponta de um PR aberto ganha um anel azul.
    if (prHashes.has(commit.hash)) {
      items.push(
        <circle key={`pr${i}`} cx={xc} cy={ym} r={8} fill="none" style={{ stroke: "#7aa2f7" }} strokeWidth={1.5} />,
      );
    }
    items.push(
      <circle
        key={`c${i}`}
        cx={xc}
        cy={ym}
        r={isHead ? 6 : 4.5}
        fill={isMerge ? "#1b1d21" : colorOf(r.col)}
        stroke={colorOf(r.col)}
        strokeWidth={isHead ? 2.5 : 2}
      />,
    );
  });

  return (
    <svg className="graph-svg" width={svgWidth} height={height} aria-hidden="true">
      {items}
    </svg>
  );
}

/** Detalhes do commit: autor, data, pais e arquivos alterados (lidos do Git). */
function CommitDetails({ commit }: { commit: Commit }) {
  const [files, setFiles] = useState<{ status: string; path: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setFiles(null);
    setError(null);
    invoke<string>("git_commit_files", { hash: commit.hash })
      .then((raw) => {
        if (!alive) return;
        setFiles(
          raw
            .split("\n")
            .filter(Boolean)
            .map((line) => {
              const [status, ...paths] = line.split("\t");
              return { status: status.charAt(0), path: paths.join(" → ") };
            }),
        );
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, [commit.hash]);

  return (
    <div className="detail-body">
      <div className="detail-title">{commit.subject}</div>
      <dl className="detail-meta">
        <dt>Commit</dt>
        <dd>
          <code>{commit.hash.slice(0, 10)}</code>
        </dd>
        <dt>Autor</dt>
        <dd>{commit.author}</dd>
        <dt>Quando</dt>
        <dd>{commit.when}</dd>
        {commit.parents.length > 1 && (
          <>
            <dt>Tipo</dt>
            <dd>Merge</dd>
          </>
        )}
      </dl>

      <div className="section-title">Arquivos alterados{files ? ` · ${files.length}` : ""}</div>
      {error && <p className="error small">Não consegui ler os arquivos: {error}</p>}
      {!error && files === null && <p className="muted small">Carregando…</p>}
      {files?.length === 0 && <p className="muted small">Nenhum arquivo neste commit.</p>}
      <ul className="file-list">
        {files?.map((f, i) => (
          <li key={`${f.path}-${i}`}>
            <span className={`file-status s-${f.status}`}>{f.status}</span>
            <span className="file-path">{f.path}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BranchGraph({ root, version }: { root: string; version: number }) {
  const [commits, setCommits] = useState<Commit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [prs, setPrs] = useState<Pr[] | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  const [prLoading, setPrLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await invoke<string>("git_graph");
      setCommits(parse(raw));
      setError(null);
    } catch (e) {
      setCommits([]);
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPrs = useCallback(async () => {
    setPrLoading(true);
    try {
      const raw = await invoke<string>("github_prs");
      setPrs(JSON.parse(raw) as Pr[]);
      setPrError(null);
    } catch (e) {
      setPrs(null);
      setPrError(String(e));
    } finally {
      setPrLoading(false);
    }
  }, []);

  // Recarrega o histórico ao trocar de pasta e quando algum arquivo muda.
  useEffect(() => {
    load();
  }, [root, version, load]);

  // Os PRs mudam só ao trocar de pasta (ou pelo botão Atualizar): evita chamar o GitHub a cada arquivo salvo.
  useEffect(() => {
    setSelection(null);
    loadPrs();
  }, [root, loadPrs]);

  const laid = useMemo(() => layout(commits), [commits]);

  // Cada PR aponta para o commit que é a ponta da sua branch de origem.
  const prsByHash = useMemo(() => {
    const map = new Map<string, Pr[]>();
    for (const pr of prs ?? []) {
      const tip = commits.find((c) => c.refs.some((r) => branchName(r) === pr.headRefName));
      if (!tip) continue;
      map.set(tip.hash, [...(map.get(tip.hash) ?? []), pr]);
    }
    return map;
  }, [prs, commits]);

  const prHashes = useMemo(() => new Set(prsByHash.keys()), [prsByHash]);

  const pickedCommit = selection?.kind === "commit" ? commits.find((c) => c.hash === selection.hash) ?? null : null;
  const pickedPr = selection?.kind === "pr" ? prs?.find((p) => p.number === selection.number) ?? null : null;

  const selectPr = (pr: Pr) => {
    setSelection({ kind: "pr", number: pr.number });
    // Se a ponta do PR aparece no gráfico, rola a lista até a linha dele.
    const tip = commits.find((c) => (prsByHash.get(c.hash) ?? []).some((p) => p.number === pr.number));
    if (tip) document.getElementById(`row-${tip.hash}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="graph-view">
      <div className="graph-main">
        <div className="graph-head">
          <span className="muted small">
            Branches e commits · últimos {commits.length} de todas as branches
          </span>
          <button onClick={load} disabled={loading}>
            {loading ? "Carregando…" : "Atualizar"}
          </button>
        </div>

        {error && <p className="error">Não consegui ler o histórico: {error}</p>}
        {!error && !loading && commits.length === 0 && (
          <p className="muted">Nenhum commit ainda nesta pasta.</p>
        )}

        <div className="graph-scroll">
          {commits.length > 0 && (
            <div className="graph">
              <GraphSvg commits={commits} rows={laid.rows} width={laid.width} prHashes={prHashes} />
              <div className="graph-list">
                {commits.map((c) => {
                  const picked = selection?.kind === "commit" && selection.hash === c.hash;
                  return (
                    <button
                      key={c.hash}
                      id={`row-${c.hash}`}
                      className={`graph-row ${picked ? "picked" : ""}`}
                      style={{ height: ROW }}
                      title={c.hash}
                      onClick={() => setSelection({ kind: "commit", hash: c.hash })}
                    >
                      {c.refs.map((ref) => {
                        const b = badgeOf(ref);
                        return (
                          <span key={ref} className={`ref ref-${b.kind}`}>
                            {b.label}
                          </span>
                        );
                      })}
                      {(prsByHash.get(c.hash) ?? []).map((pr) => (
                        <span key={pr.number} className="pr-badge" title={pr.title}>
                          #{pr.number}
                        </span>
                      ))}
                      <span className="graph-subject">{c.subject}</span>
                      <span className="graph-meta">
                        {c.author} · {c.when}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <aside className="graph-side">
        <PrList
          prs={prs}
          error={prError}
          loading={prLoading}
          selected={pickedPr?.number ?? null}
          onSelect={selectPr}
          onRefresh={loadPrs}
        />
        <div className="graph-details">
          {pickedPr && <PrDetails key={pickedPr.number} pr={pickedPr} />}
          {pickedCommit && <CommitDetails key={pickedCommit.hash} commit={pickedCommit} />}
          {!pickedPr && !pickedCommit && (
            <p className="muted small detail-empty">Clique em um commit ou em um PR para ver os detalhes.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
