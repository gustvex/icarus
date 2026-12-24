import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PR_ESTADO, PrCorner, PrDetails, prEstado, type Pr } from "./PrPanel";
import { WorktreesView } from "./WorktreesView";
import { useThemeState, type ThemeColors, type TokenKey } from "./themes";

// Grafo estilo B (sprint 4, itens 5 a 9). A main fica no centro, em âmbar, com as mensagens à
// esquerda. Cada PR sai do commit de origem num braço à direita, com uma pílula no fim.
// Uma linha por commit. O bloco de PRs fica no canto superior direito e o detalhe do PR no
// canto inferior direito. Commits de branches sem PR não entram no desenho desta versão.
// Esc ou clique fora fecha o detalhe.

type Commit = {
  hash: string;
  parents: string[];
  refs: string[];
  author: string;
  when: string;
  subject: string;
};

type Selection = { kind: "commit"; hash: string } | { kind: "pr"; number: number } | null;

type Pill = { kind: "head" | "branch" | "remote" | "tag"; label: string; both?: boolean };

/** Um PR desenhado como braço: a lane, o commit de ponta e o commit onde ele sai da main. */
type Arm = {
  pr: Pr;
  lane: number;
  tipHash: string;
  forkHash: string | null;
  mergeHash: string | null; // commit de mesclagem na main, quando o PR está mesclado
  hashes: string[];
};

type Graph = {
  shown: Commit[]; // uma linha por commit desenhado, na ordem do Git
  laneOf: Map<string, number>; // 0 = main, 1..n = braços
  rowOf: Map<string, number>;
  arms: Arm[];
  mainTop: number | null;
  mainBottom: number | null;
};

const ROW = 50;
/** Coluna de texto à esquerda (alinhada à direita) e espaço até a linha da main. */
const LABEL_W = 360;
const GRAPH_PAD = 30;
/** Distância horizontal entre a main e cada braço. */
const LANE_STEP = 44;
const NODE_R = 6; // nó de 12 px
// Acento neutro (var(--accent)), sem âmbar. Em SVG vai por style: atributo como stroke não lê var().
const MAIN_COLOR = "var(--accent)";
const MAIN_W = 5;
const ARM_W = 3;
const CORNER_R = 14; // raio da curva onde o braço deixa a main (12 a 16 px)
const ARM_ON_W = 5;
const DIM = 0.4;
/** Altura de cada linha de PR no bloco do canto, e o que ocupa fora da lista (título, margens). */
const PR_ROW = 30;
const PR_OVERHEAD = 48;
const PR_DETAIL_W = 300;
const PR_DETAIL_H = 220;
// Pílula no fim do braço: largura máxima e folga à esquerda dela (ver `.bg-pill` em App.css).
const PILL_MAX_W = 240;
const PILL_OFFSET = 16;
// Coluna da direita (bloco de PRs e detalhe) que o grafo evita quando o espaço é curto.
const RIGHT_COL_W = PR_DETAIL_W + 24;

const laneX = (lane: number) => LABEL_W + GRAPH_PAD + lane * LANE_STEP;
const rowY = (row: number) => row * ROW + ROW / 2;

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

/**
 * Monta o desenho. A main é a cadeia de primeiros pais a partir do HEAD. Cada PR com commit de
 * ponta no histórico vira um braço, que sobe da main até a ponta. Só entram linhas da main e
 * dos braços.
 */
function buildGraph(commits: Commit[], prs: Pr[]): Graph {
  const byHash = new Map<string, Commit>(commits.map((c): [string, Commit] => [c.hash, c]));
  const head = commits.find((c) => c.refs.some((r) => r === "HEAD" || r.startsWith("HEAD -> ")));

  const main = new Set<string>();
  let cur: string | undefined = head?.hash;
  while (cur && byHash.has(cur) && !main.has(cur)) {
    main.add(cur);
    cur = byHash.get(cur)?.parents[0];
  }

  const laneOf = new Map<string, number>();
  main.forEach((h) => laneOf.set(h, 0));

  const arms: Arm[] = [];
  for (const pr of prs) {
    const tip = commits.find((c) => c.refs.some((r) => branchName(r) === pr.headRefName));
    if (!tip) continue;
    // Ponta já usada por outro braço: não desenha de novo.
    if (laneOf.has(tip.hash) && !main.has(tip.hash)) continue;
    const lane = arms.length + 1;
    const hashes: string[] = [];
    let at: string | undefined = tip.hash;
    while (at && byHash.has(at) && !main.has(at) && !laneOf.has(at)) {
      hashes.push(at);
      laneOf.set(at, lane);
      at = byHash.get(at)?.parents[0];
    }
    // PR mesclado: o commit de mesclagem na main tem a ponta como segundo pai. O braço volta até ele.
    const mergeHash =
      pr.state === "MERGED"
        ? (commits.find((c) => main.has(c.hash) && c.parents.includes(tip.hash))?.hash ?? null)
        : null;
    arms.push({ pr, lane, tipHash: tip.hash, forkHash: at && main.has(at) ? at : null, mergeHash, hashes });
  }

  const shown = commits.filter((c) => laneOf.has(c.hash));
  const rowOf = new Map<string, number>(shown.map((c, i): [string, number] => [c.hash, i]));
  const mainRows = shown.flatMap((c, i) => (laneOf.get(c.hash) === 0 ? [i] : []));
  return {
    shown,
    laneOf,
    rowOf,
    arms,
    mainTop: mainRows.length ? mainRows[0] : null,
    mainBottom: mainRows.length ? mainRows[mainRows.length - 1] : null,
  };
}

/** Linhas e nós do desenho (SVG). As pílulas e os textos são HTML, por cima. */
function GraphLines({
  graph,
  colors,
  selected,
}: {
  graph: Graph;
  colors: ThemeColors;
  selected: number | null;
}) {
  const armColor = (lane: number) => colors[`lane${lane % 6}` as TokenKey];
  const width = laneX(graph.arms.length) + 40;
  const height = graph.shown.length * ROW;
  const items: ReactElement[] = [];

  // Main: acento (var(--accent)), 5 px, com brilho; para no último commit da main.
  if (graph.mainTop !== null && graph.mainBottom !== null) {
    items.push(
      <line
        key="main-line"
        x1={laneX(0)}
        y1={rowY(graph.mainTop)}
        x2={laneX(0)}
        y2={rowY(graph.mainBottom)}
        style={{ stroke: MAIN_COLOR }}
        strokeWidth={MAIN_W}
        strokeLinecap="round"
        filter="url(#bg-glow)"
      />,
    );
  }

  graph.arms.forEach((arm) => {
    const tipRow = graph.rowOf.get(arm.tipHash);
    if (tipRow === undefined) return;
    const rows = arm.hashes.map((h) => graph.rowOf.get(h)).filter((r): r is number => r !== undefined);
    const forkRow = arm.forkHash ? graph.rowOf.get(arm.forkHash) : undefined;
    const x = laneX(arm.lane);
    const isSel = selected === arm.pr.number;
    const dim = selected !== null && !isSel;
    const lowest = rows.length ? Math.max(...rows) : tipRow;
    // Sai da main na linha do commit de origem, segue reto até a linha da ponta.
    // Na saída da main, o canto vira curva (raio CORNER_R), sem quina.
    let d: string | null;
    if (forkRow !== undefined) {
      const yF = rowY(forkRow);
      const yT = rowY(tipRow);
      const r = Math.min(CORNER_R, Math.abs(yF - yT), x - laneX(0));
      if (r > 0) {
        const s = Math.sign(yT - yF);
        d = `M ${laneX(0)} ${yF} L ${x - r} ${yF} Q ${x} ${yF} ${x} ${yF + s * r} L ${x} ${yT}`;
      } else {
        d = `M ${laneX(0)} ${yF} L ${x} ${yF} L ${x} ${yT}`;
      }
    } else {
      d = rows.length
          ? `M ${x} ${rowY(lowest)} L ${x} ${rowY(tipRow)}`
          : null;
    }
    // PR mesclado: da ponta sobe pela lane até a linha do merge e volta à main nessa linha.
    const mergeRow = arm.mergeHash ? graph.rowOf.get(arm.mergeHash) : undefined;
    let back: string | null = null;
    if (mergeRow !== undefined && mergeRow < tipRow) {
      const yM = rowY(mergeRow);
      const yT = rowY(tipRow);
      const r = Math.min(CORNER_R, yT - yM, x - laneX(0));
      back =
        r > 0
          ? `M ${x} ${yT} L ${x} ${yM + r} Q ${x} ${yM} ${x - r} ${yM} L ${laneX(0)} ${yM}`
          : `M ${x} ${yT} L ${x} ${yM} L ${laneX(0)} ${yM}`;
    }
    if (!d && !back) return;
    items.push(
      <g key={`arm-${arm.pr.number}`} opacity={dim ? DIM : 1}>
        {d && (
          <path
            d={d}
            fill="none"
            stroke={armColor(arm.lane)}
            strokeWidth={isSel ? ARM_ON_W : ARM_W}
            strokeLinejoin="round"
            filter={isSel ? "url(#bg-glow)" : undefined}
          />
        )}
        {back && (
          <path
            d={back}
            fill="none"
            stroke={armColor(arm.lane)}
            strokeWidth={isSel ? ARM_ON_W : ARM_W}
            strokeLinejoin="round"
            filter={isSel ? "url(#bg-glow)" : undefined}
          />
        )}
        {rows.map((r) => (
          <circle
            key={`arm-node-${arm.pr.number}-${r}`}
            cx={x}
            cy={rowY(r)}
            r={NODE_R}
            fill={armColor(arm.lane)}
            stroke={colors.bg1}
            strokeWidth={2}
          />
        ))}
      </g>,
    );
  });

  graph.shown.forEach((c, i) => {
    if (graph.laneOf.get(c.hash) !== 0) return;
    items.push(
      <circle
        key={`main-node-${c.hash}`}
        cx={laneX(0)}
        cy={rowY(i)}
        r={NODE_R}
        style={{ fill: MAIN_COLOR }}
        stroke={colors.bg1}
        strokeWidth={2}
      />,
    );
  });

  return (
    <svg className="bg-svg" width={width} height={height} aria-hidden="true">
      <defs>
        {/* Área do desenho inteira: a linha da main é vertical e teria área zero com a caixa do próprio traço. */}
        <filter id="bg-glow" filterUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
          <feGaussianBlur stdDeviation="2.5" result="brilho" />
          <feMerge>
            <feMergeNode in="brilho" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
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

export function BranchGraph({
  root,
  version,
  full,
  onToggleFull,
}: {
  root: string;
  version: number;
  /** Tela cheia: a aba esconde as duas barras (controlado pelo App). */
  full: boolean;
  onToggleFull: () => void;
}) {
  const themeColors = useThemeState().colors;
  const laneColor = (lane: number) => (lane === 0 ? MAIN_COLOR : themeColors[`lane${lane % 6}` as TokenKey]);
  const [commits, setCommits] = useState<Commit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [prs, setPrs] = useState<Pr[] | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  const [prLoading, setPrLoading] = useState(false);
  const [prOpen, setPrOpen] = useState(false);
  const [stageH, setStageH] = useState(0);
  const [stageW, setStageW] = useState(0);
  // Grafo de commits ou lista de worktrees (mesma aba, chave no topo).
  const [sub, setSub] = useState<"grafo" | "worktrees">("grafo");
  // Onde o usuário clicou num commit (em relação ao gráfico) e onde o painel foi posto.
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
    const measure = () => {
      setStageH(el.clientHeight);
      setStageW(el.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stageEl]);

  // Faixa do topo ocupada pelo bloco de PRs (altura medida): o grafo começa abaixo dela, para
  // as pílulas dos braços nunca ficarem sob o bloco. Acompanha a abertura da lista completa.
  const [prBandH, setPrBandH] = useState(0);
  useEffect(() => {
    const corner = stageEl?.querySelector<HTMLElement>(".pr-corner");
    if (!corner) {
      setPrBandH(0);
      return;
    }
    const measure = () => setPrBandH(corner.offsetHeight + 18);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(corner);
    return () => observer.disconnect();
  }, [stageEl, prs, prOpen, prLoading, prError]);

  // Painel de detalhe: fecha com Esc ou com clique fora dele.
  useEffect(() => {
    if (!selection) return;
    const onDown = (e: MouseEvent) => {
      if (!popRef.current?.contains(e.target as Node)) setSelection(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelection(null);
        // Esc fecha só o detalhe; a tela cheia (outro Esc) não sai junto.
        e.stopPropagation();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [selection]);

  const graph = useMemo(() => buildGraph(commits, prs ?? []), [commits, prs]);

  const pickedCommit = selection?.kind === "commit" ? commits.find((c) => c.hash === selection.hash) ?? null : null;
  const pickedPr = selection?.kind === "pr" ? prs?.find((p) => p.number === selection.number) ?? null : null;
  const selectedArm = pickedPr ? graph.arms.find((a) => a.pr.number === pickedPr.number) ?? null : null;

  // Commit destacado no gráfico: o próprio, ou a ponta do PR escolhido.
  const linkedHash = pickedCommit ? pickedCommit.hash : selectedArm ? selectedArm.tipHash : null;

  // Posiciona o painel do commit perto do item clicado, depois que ele já foi desenhado.
  useLayoutEffect(() => {
    const pop = popRef.current;
    const stage = stageRef.current;
    if (!pickedCommit || !anchor || !pop || !stage) return;
    setPopPos(
      placePop(anchor, { w: pop.offsetWidth, h: pop.offsetHeight }, { w: stage.clientWidth, h: stage.clientHeight }),
    );
  }, [pickedCommit, anchor]);

  const anchorOf = (el: HTMLElement): Anchor => {
    const s = stageRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - (s?.left ?? 0), y: r.top - (s?.top ?? 0), h: r.height };
  };

  const selectCommit = (hash: string, el: HTMLElement) => {
    setAnchor(anchorOf(el));
    setSelection({ kind: "commit", hash });
  };

  const selectPr = (pr: Pr) => {
    setSelection({ kind: "pr", number: pr.number });
    // Se a ponta do PR aparece no gráfico, rola até a linha dela (ex.: clique na lista de PRs).
    const tip = graph.arms.find((a) => a.pr.number === pr.number)?.tipHash;
    if (tip) document.getElementById(`row-${tip}`)?.scrollIntoView({ block: "nearest" });
  };

  const capacity = Math.max(1, Math.floor((stageH - PR_OVERHEAD) / PR_ROW));

  // Escala do desenho: o grafo cabe na largura do centro, sem rolagem horizontal. Com espaço de
  // sobra fica em 1; com pouco espaço, reduz texto, faixas e pílulas juntos, sem cortar nada.
  const armsRightNatural = graph.arms.length > 0 ? laneX(graph.arms.length) + PILL_OFFSET + PILL_MAX_W : 0;
  const naturalW = Math.max(laneX(0) + 40, armsRightNatural);
  const fitScale = stageW > 0 ? Math.min(1, stageW / naturalW) : 1;
  // Reserva de faixa para os blocos do canto: medida em px reais na tela, não no desenho original.
  const armsRight = armsRightNatural * fitScale;
  const sideCrowded = armsRight > stageW - RIGHT_COL_W;
  const topBandH = sideCrowded ? prBandH : 0;

  // Detalhe de PR: canto inferior direito. Se ele cruzar o grafo, rolam as linhas acima de uma faixa
  // reservada embaixo; se não, fica sobre a área vazia da direita.
  const detailBandH = pickedPr && sideCrowded ? PR_DETAIL_H + 18 : 0;
  const popStyle: CSSProperties = pickedPr
    ? { top: "auto", left: "auto", right: 10, bottom: 10, width: PR_DETAIL_W, height: PR_DETAIL_H, maxHeight: "calc(100% - 20px)" }
    : popPos
      ? { left: popPos.left, top: popPos.top }
      : { visibility: "hidden" };

  const head = (
    <div className="graph-head">
      <span className="muted small">
        {sub === "grafo" ? `Branches e commits · ${commits.length} de todas as branches` : "Worktrees"}
      </span>
      <div className="graph-head-centro">
      <div className="seg" role="tablist" aria-label="Grafo ou worktrees">
        <button role="tab" aria-selected={sub === "grafo"} className={sub === "grafo" ? "active" : ""} onClick={() => setSub("grafo")}>
          Grafo
        </button>
        <button
          role="tab"
          aria-selected={sub === "worktrees"}
          className={sub === "worktrees" ? "active" : ""}
          onClick={() => setSub("worktrees")}
        >
          Worktrees
        </button>
      </div>
        <button
          type="button"
          className="graph-full-btn"
          onClick={onToggleFull}
          aria-pressed={full}
          aria-label="Tela cheia"
          title="Tela cheia"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </svg>
        </button>
      </div>
      {sub === "grafo" ? (
        <button onClick={load} disabled={loading}>
          {loading ? "Carregando…" : "Atualizar"}
        </button>
      ) : (
        <span />
      )}
    </div>
  );

  if (sub === "worktrees") {
    return (
      <div className="graph-view">
        {head}
        <WorktreesView root={root} version={version} />
      </div>
    );
  }

  return (
    <div className="graph-view">
      {head}

      {error && <p className="error">Não consegui ler o histórico: {error}</p>}
      {!error && !loading && commits.length === 0 && <p className="muted">Nenhum commit ainda nesta pasta.</p>}

      <div className="graph-stage" ref={attachStage}>
        <div className="graph-scroll" style={{ top: topBandH, bottom: detailBandH }}>
          {graph.shown.length > 0 && (
            <div
              className="bg-canvas"
              style={
                fitScale < 1
                  ? { height: graph.shown.length * ROW, width: stageW / fitScale, transform: `scale(${fitScale})`, transformOrigin: "0 0" }
                  : { height: graph.shown.length * ROW }
              }
            >
              <GraphLines graph={graph} colors={themeColors} selected={pickedPr?.number ?? null} />
              {graph.shown.map((c, i) => {
                const lane = graph.laneOf.get(c.hash) ?? 0;
                const picked = c.hash === linkedHash;
                return (
                  <div
                    key={c.hash}
                    id={`row-${c.hash}`}
                    role="button"
                    tabIndex={0}
                    className={`bg-row${picked ? " picked" : ""}`}
                    style={{ height: ROW }}
                    title={c.hash}
                    onClick={(e) => selectCommit(c.hash, e.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        selectCommit(c.hash, e.currentTarget);
                      }
                    }}
                  >
                    <div className="bg-label">
                      {pillsOf(c.refs).map((p) => {
                        const tint = laneColor(lane);
                        const style: CSSProperties | undefined =
                          p.kind === "tag"
                            ? undefined
                            : p.kind === "head"
                              ? { background: MAIN_COLOR, borderColor: MAIN_COLOR, color: themeColors.bg0 }
                              : { color: tint, borderColor: tint };
                        return (
                          <span key={`${p.kind}-${p.label}`} className={`ref ref-${p.kind}`} style={style}>
                            {p.label}
                            {p.both && <i className="ref-dot" title="Também no origin" aria-label="Também no origin" />}
                          </span>
                        );
                      })}
                      <span className={`bg-subject${i === 0 ? " latest" : ""}`}>{c.subject}</span>
                      <code className="bg-hash">{c.hash.slice(0, 7)}</code>
                    </div>
                    {graph.arms
                      .filter((arm) => arm.tipHash === c.hash)
                      .map((arm) => {
                        const armColor = laneColor(arm.lane);
                        const dimmed = pickedPr !== null && pickedPr.number !== arm.pr.number;
                        const estado = prEstado(arm.pr);
                        return (
                          <button
                            key={arm.pr.number}
                            type="button"
                            className={`bg-pill ${estado}${dimmed ? " dim" : ""}`}
                            style={{ left: laneX(arm.lane) + PILL_OFFSET, "--arm": armColor } as CSSProperties}
                            title={arm.pr.title}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectPr(arm.pr);
                            }}
                          >
                            <span className="bg-pill-num">#{arm.pr.number}</span>
                            <span className="bg-pill-title">{arm.pr.title}</span>
                            <span className="bg-pill-state">{PR_ESTADO[estado].texto}</span>
                          </button>
                        );
                      })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <PrCorner
          prs={prs}
          error={prError}
          loading={prLoading}
          selected={pickedPr?.number ?? null}
          onSelect={(pr) => selectPr(pr)}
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
