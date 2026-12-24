import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PrCorner, PrDetails, type Pr } from "./PrPanel";
import { useThemeState, type ThemeColors, type TokenKey } from "./themes";

// Grafo de branches desenhado à mão em SVG. Cada faixa (lane) é uma coluna;
// cada commit ocupa uma linha. O gráfico usa a área toda; os PRs ficam num bloco
// pequeno no canto superior direito; detalhes abrem num painel flutuante
// (Esc ou clique fora fecha).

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

const ROW = 44;
const LANE = 32;
const PAD = 24;
/** Altura de cada linha de PR no bloco do canto, e o que ocupa fora da lista (título, margens). */
const PR_ROW = 30;
const PR_OVERHEAD = 48;
/** Largura do bloco de PRs (px). A lista de commits deixa esse espaço livre à direita. */
const PR_BLOCK_W = 216;
const PR_DETAIL_W = 300;
const PR_DETAIL_H = 300;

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
        // Pai que já tem faixa (ex.: várias branches saindo do mesmo commit). O primeiro pai
        // mantém a faixa do commit descendo reta até o pai: cada branch fica na sua faixa
        // e converge no commit de origem, em vez de todas caírem na mesma coluna.
        if (k === 0) {
          after[col] = p;
          edges.push(col);
        } else {
          edges.push(existing);
        }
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

type Pill = { kind: "head" | "branch" | "remote" | "tag"; label: string; both?: boolean };

/**
 * Rótulos do commit. "x" e "origin/x" que apontam para o mesmo commit viram um rótulo só
 * (com a marca "+ origin"); o que sobra de origin/ aparece sozinho.
 */
function pillsOf(refs: string[]): Pill[] {
  let head: string | null = null;
  const locals: string[] = [];
  const remotes: string[] = [];
  const tags: string[] = [];
  for (const raw of refs) {
    if (raw === "HEAD") continue;
    if (raw.startsWith("HEAD -> ")) {
      head = raw.slice(8);
      continue;
    }
    if (raw.startsWith("tag: ")) {
      tags.push(raw.slice(5));
      continue;
    }
    if (raw.startsWith("origin/")) {
      const name = raw.slice(7);
      if (name !== "HEAD") remotes.push(name);
      continue;
    }
    locals.push(raw);
  }

  const pills: Pill[] = [];
  const names = head ? [head, ...locals.filter((n) => n !== head)] : locals;
  for (const name of names) {
    const both = remotes.includes(name);
    if (both) remotes.splice(remotes.indexOf(name), 1);
    pills.push({ kind: name === head ? "head" : "branch", label: name, both });
  }
  for (const name of remotes) pills.push({ kind: "remote", label: `origin/${name}` });
  for (const tag of tags) pills.push({ kind: "tag", label: tag });
  return pills;
}

/** Nome puro da branch numa referência do Git ("HEAD -> x", "origin/x" viram "x"). */
const branchName = (raw: string) => raw.replace(/^HEAD -> /, "").replace(/^origin\//, "");

const RELATIVO = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto", style: "short" });
const UNIDADES: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536000],
  ["month", 2592000],
  ["week", 604800],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

/** Tempo relativo em português ("há 2 h", "ontem") a partir da data ISO que o Git devolve. */
function quandoRelativo(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const segundos = Math.round((t - now) / 1000);
  for (const [unidade, tamanho] of UNIDADES) {
    if (Math.abs(segundos) >= tamanho) return RELATIVO.format(Math.round(segundos / tamanho), unidade);
  }
  return RELATIVO.format(0, "second");
}

/** Data completa em português, para o painel de detalhes. */
function quandoAbsoluto(iso: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  return new Date(t).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" });
}

/** Posiciona o painel flutuante junto do item clicado, sem sair da área do gráfico. */
function placePop(
  anchor: { x: number; y: number; h: number },
  pop: { w: number; h: number },
  stage: { w: number; h: number },
): { left: number; top: number } {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
  let top = anchor.y + anchor.h + 6;
  if (top + pop.h > stage.h - 8) top = anchor.y - pop.h - 6; // não cabe embaixo: abre para cima
  return {
    left: clamp(anchor.x, 8, stage.w - pop.w - 8),
    top: clamp(top, 8, Math.max(8, stage.h - pop.h - 8)),
  };
}

type Anchor = { x: number; y: number; h: number };

function GraphSvg({
  rows,
  width,
  commits,
  prHashes,
  colors,
}: {
  rows: Row[];
  width: number;
  commits: Commit[];
  prHashes: Set<string>;
  colors: ThemeColors;
}) {
  const x = (lane: number) => PAD + lane * LANE;
  const colorOf = (lane: number) => colors[`lane${lane % 6}` as TokenKey];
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
    // Commit que é a ponta de um PR aberto ganha um anel.
    if (prHashes.has(commit.hash)) {
      items.push(
        <circle key={`pr${i}`} cx={xc} cy={ym} r={8} fill="none" style={{ stroke: colors.accent }} strokeWidth={1.5} />,
      );
    }
    items.push(
      <circle
        key={`c${i}`}
        cx={xc}
        cy={ym}
        r={5}
        fill={isMerge ? colors.bg1 : colorOf(r.col)}
        style={{ stroke: isMerge ? colorOf(r.col) : colors.bg1 }}
        strokeWidth={2}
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
        <dd>{quandoAbsoluto(commit.when)}</dd>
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
  const themeColors = useThemeState().colors;
  const laneColor = (lane: number) => themeColors[`lane${lane % 6}` as TokenKey];
  const [commits, setCommits] = useState<Commit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [prs, setPrs] = useState<Pr[] | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  const [prLoading, setPrLoading] = useState(false);
  const [prOpen, setPrOpen] = useState(false);
  const [stageH, setStageH] = useState(0);
  // Onde o usuário clicou (em relação ao gráfico) e onde o painel flutuante foi posto.
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [popPos, setPopPos] = useState<{ left: number; top: number } | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  // Ref estável: sempre que a área do gráfico é (re)montada, o observador acompanha o elemento novo.
  const attachStage = useCallback((el: HTMLDivElement | null) => {
    stageRef.current = el;
    setStageEl(el);
  }, []);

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

  // Os PRs mudam só ao trocar de pasta (ou pelo botão): evita chamar o GitHub a cada arquivo salvo.
  useEffect(() => {
    setSelection(null);
    setPrOpen(false);
    loadPrs();
  }, [root, loadPrs]);

  // Mede a área do gráfico para saber quantos PRs cabem no bloco do canto sem rolagem.
  useEffect(() => {
    const el = stageEl;
    if (!el) return;
    const measure = () => setStageH(el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageEl]);

  // Painel flutuante: fecha com Esc ou com clique fora dele.
  useEffect(() => {
    if (!selection) return;
    const onDown = (e: MouseEvent) => {
      if (!popRef.current?.contains(e.target as Node)) setSelection(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelection(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [selection]);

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

  // Commit destacado no gráfico: o próprio, ou a ponta do PR escolhido.
  const linkedHash =
    selection?.kind === "commit"
      ? selection.hash
      : selection?.kind === "pr"
        ? [...prsByHash.entries()].find(([, list]) => list.some((p) => p.number === selection.number))?.[0] ?? null
        : null;

  // Posiciona o painel perto do item clicado, depois que ele já foi desenhado (para medir o tamanho).
  useLayoutEffect(() => {
    const pop = popRef.current;
    const stage = stageRef.current;
    if (!selection || !anchor || !pop || !stage) return;
    setPopPos(
      placePop(anchor, { w: pop.offsetWidth, h: pop.offsetHeight }, { w: stage.clientWidth, h: stage.clientHeight }),
    );
  }, [selection, anchor]);

  const anchorOf = (el: HTMLElement): Anchor => {
    const s = stageRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - (s?.left ?? 0), y: r.top - (s?.top ?? 0), h: r.height };
  };

  const selectCommit = (hash: string, el: HTMLElement) => {
    setAnchor(anchorOf(el));
    setSelection({ kind: "commit", hash });
  };

  const selectPr = (pr: Pr, el: HTMLElement) => {
    setAnchor(anchorOf(el));
    setSelection({ kind: "pr", number: pr.number });
    // Se a ponta do PR aparece no gráfico, rola até a linha dele.
    const tip = commits.find((c) => (prsByHash.get(c.hash) ?? []).some((p) => p.number === pr.number));
    if (tip) document.getElementById(`row-${tip.hash}`)?.scrollIntoView({ block: "nearest" });
  };

  const capacity = Math.max(1, Math.floor((stageH - PR_OVERHEAD) / PR_ROW));
  // Até onde o bloco de PRs desce (px a partir do topo): as linhas abaixo dele usam a largura toda.
  const shownPrs = prs ? (prOpen ? prs.length : Math.min(prs.length, capacity)) : 0;
  const prBlockBottom = shownPrs > 0 ? 10 + PR_OVERHEAD + shownPrs * PR_ROW : 0;

  // Detalhe de PR: 300 × 300 px logo abaixo do bloco, no canto direito (conforme a especificação).
  // Altura fixa com rolagem interna, para o detalhe nunca invadir as linhas de baixo.
  const prDetailTop = prBlockBottom + 8;
  const popStyle: CSSProperties = pickedPr
    ? { left: "auto", right: 10, top: prDetailTop, width: PR_DETAIL_W, height: PR_DETAIL_H }
    : popPos
      ? { left: popPos.left, top: popPos.top }
      : { visibility: "hidden" };

  return (
    <div className="graph-view">
      <div className="graph-head">
        <span className="muted small">Branches e commits · {commits.length} de todas as branches</span>
        <button onClick={load} disabled={loading}>
          {loading ? "Carregando…" : "Atualizar"}
        </button>
      </div>

      {error && <p className="error">Não consegui ler o histórico: {error}</p>}
      {!error && !loading && commits.length === 0 && <p className="muted">Nenhum commit ainda nesta pasta.</p>}

      <div className="graph-stage" ref={attachStage}>
        <div className="graph-scroll">
          {commits.length > 0 && (
            <div className="graph">
              <GraphSvg rows={laid.rows} width={laid.width} commits={commits} prHashes={prHashes} colors={themeColors} />
              <div className="graph-list">
                {commits.map((c, i) => {
                  const picked = c.hash === linkedHash;
                  // Linhas que ficam sob o bloco de PRs deixam essa faixa livre; as de baixo usam a largura toda.
                  const top = 4 + i * ROW;
                  const underPrs = prBlockBottom > 0 && top < prBlockBottom;
                  // Com o detalhe de PR aberto, as linhas que cruzam a altura dele também deixam a faixa direita livre.
                  const underDetail = pickedPr !== null && top + ROW > prDetailTop && top < prDetailTop + PR_DETAIL_H;
                  const rightGap = underDetail
                    ? Math.max(underPrs ? PR_BLOCK_W + 8 : 0, PR_DETAIL_W + 18)
                    : underPrs
                      ? PR_BLOCK_W + 8
                      : 0;
                  // Cor da trilha do commit: pílulas e marca usam a mesma cor do nó no gráfico.
                  const tint = laneColor(laid.rows[i]?.col ?? 0);
                  return (
                    <button
                      key={c.hash}
                      id={`row-${c.hash}`}
                      className={`graph-row ${picked ? "picked" : ""}`}
                      style={{ height: ROW, marginRight: rightGap }}
                      title={c.hash}
                      onClick={(e) => selectCommit(c.hash, e.currentTarget)}
                    >
                      <code className="graph-hash">{c.hash.slice(0, 7)}</code>
                      <span className={`graph-subject${i === 0 ? " latest" : ""}`}>{c.subject}</span>
                      {pillsOf(c.refs).map((p) => (
                        <span
                          key={`${p.kind}-${p.label}`}
                          className={`ref ref-${p.kind}`}
                          style={p.kind === "tag" ? undefined : p.kind === "head" ? { background: tint, borderColor: tint, color: themeColors.bg0 } : { color: tint, borderColor: tint }}
                        >
                          {p.label}
                          {p.both && <i className="ref-dot" title="Também no origin" aria-label="Também no origin" />}
                        </span>
                      ))}
                      {(prsByHash.get(c.hash) ?? []).map((pr) => (
                        <span key={pr.number} className="pr-badge" title={pr.title}>
                          #{pr.number}
                        </span>
                      ))}
                      <span className="graph-meta" title={`${c.author} · ${quandoAbsoluto(c.when)}`}>
                        {quandoRelativo(c.when)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <PrCorner
          prs={prs}
          error={prError}
          loading={prLoading}
          selected={pickedPr?.number ?? null}
          onSelect={(pr, el) => selectPr(pr, el)}
          onRefresh={loadPrs}
          capacity={capacity}
          open={prOpen}
          onToggle={() => setPrOpen((o) => !o)}
        />

        {(pickedPr || pickedCommit) && (
          <div
            className={`graph-pop${pickedPr ? " graph-pop-pr" : ""}`}
            ref={popRef}
            role="dialog"
            aria-label="Detalhes"
            style={popStyle}
          >
            {pickedPr && <PrDetails key={pickedPr.number} pr={pickedPr} />}
            {pickedCommit && <CommitDetails key={pickedCommit.hash} commit={pickedCommit} />}
          </div>
        )}
      </div>
    </div>
  );
}
