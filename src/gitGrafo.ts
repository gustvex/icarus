// Dados do painel Git (aba Histórico e cores das branches). Lê a saída de `git_graph` e calcula as colunas
// do mini-grafo. Não importa nada de BranchGraph.tsx, que é do Dev Icarus; o desenho é parecido de propósito.

export type GraphCommit = {
  hash: string;
  short: string;
  parents: string[];
  /** Nomes de branch que apontam para este commit, sem "HEAD -> " e sem tags. */
  refs: string[];
  author: string;
  date: string;
  subject: string;
};

export type GraphRow = { commit: GraphCommit; row: number; lane: number; color: string };

export type GraphEdge = { fromRow: number; fromLane: number; toRow: number; toLane: number; color: string; main: boolean };

export type GraphLayout = {
  rows: GraphRow[];
  edges: GraphEdge[];
  lanes: number;
  /** Branches locais que aparecem no grafo, a main primeiro. */
  legend: { name: string; color: string }[];
};

/** Cor de cada branch. A main usa o acento (branco-prata); fix/ usa o azul-petróleo; o resto revezia três tons neutros. */
const PALETA = ["var(--branch-1)", "var(--branch-2)", "var(--branch-3)"];

export const MAIN = "main";

/** Cor fixa por nome: a mesma branch tem a mesma cor em todas as abas, sem guardar estado. */
export function corDaBranch(nome: string): string {
  const curto = nome.replace(/^origin\//, "");
  if (curto === MAIN) return "var(--accent)";
  if (curto.startsWith("fix/")) return "var(--branch-porta)";
  let soma = 0;
  for (let i = 0; i < curto.length; i++) soma = (soma + curto.charCodeAt(i)) % 9973;
  return PALETA[soma % PALETA.length];
}

/** Lê a saída de `git log --format=%H␟%P␟%D␟%an␟%aI␟%s` (campos separados por \x1f). */
export function parseGraph(raw: string): GraphCommit[] {
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((line) => {
      const [hash = "", parents = "", refs = "", author = "", date = "", ...resto] = line.split("\x1f");
      const nomes = refs
        .split(",")
        .map((r) => r.trim().replace(/^HEAD -> /, ""))
        .filter((r) => r && r !== "HEAD" && !r.startsWith("tag: "));
      return {
        hash,
        short: hash.slice(0, 7),
        parents: parents.split(" ").filter(Boolean),
        refs: nomes,
        author,
        date,
        subject: resto.join("\x1f"),
      };
    })
    .filter((c) => c.hash.length > 0);
}

/** Coluna por commit e curvas entre pais e filhos, em ordem topológica (mais novo primeiro). */
export function buildLayout(commits: GraphCommit[]): GraphLayout {
  type Slot = { hash: string; color: string } | null;
  const slots: Slot[] = [];
  const livre = () => {
    const i = slots.findIndex((s) => s === null);
    return i === -1 ? slots.length : i;
  };
  const rows: GraphRow[] = [];
  const rowOf = new Map<string, GraphRow>();
  const legend: { name: string; color: string }[] = [];
  const vistos = new Set<string>();

  commits.forEach((c, row) => {
    for (const nome of c.refs) {
      if (nome.startsWith("origin/") || vistos.has(nome)) continue;
      vistos.add(nome);
      legend.push({ name: nome, color: corDaBranch(nome) });
    }
    let lane = slots.findIndex((s) => s?.hash === c.hash);
    let color: string;
    if (lane === -1) {
      // Ponta sem coluna ainda: a cor vem do primeiro nome de branch do commit, se houver.
      const nomeLocal = c.refs.find((r) => !r.startsWith("origin/")) ?? c.refs[0];
      color = nomeLocal ? corDaBranch(nomeLocal) : PALETA[0];
      lane = livre();
      slots[lane] = { hash: c.hash, color };
    } else {
      color = slots[lane]!.color;
    }
    // Outras colunas que apontavam para este commit terminam aqui (encontro de branches).
    slots.forEach((s, i) => {
      if (i !== lane && s?.hash === c.hash) slots[i] = null;
    });

    const row1: GraphRow = { commit: c, row, lane, color };
    rows.push(row1);
    rowOf.set(c.hash, row1);

    const [pai0, ...outros] = c.parents;
    slots[lane] = pai0 ? { hash: pai0, color } : null;
    for (const pai of outros) {
      if (!slots.some((s) => s?.hash === pai)) {
        slots[livre()] = { hash: pai, color: PALETA[(lane + row) % PALETA.length] };
      }
    }
    while (slots.length > 0 && slots[slots.length - 1] === null) slots.pop();
  });

  // Segundo passo: curvas de cada commit até os pais que aparecem na lista.
  const edges: GraphEdge[] = [];
  for (const r of rows) {
    r.commit.parents.forEach((pai, i) => {
      const alvo = rowOf.get(pai);
      if (!alvo || alvo.row < r.row) return;
      const cor = i === 0 ? r.color : alvo.color;
      edges.push({
        fromRow: r.row,
        fromLane: r.lane,
        toRow: alvo.row,
        toLane: alvo.lane,
        color: cor,
        main: cor === "var(--accent)",
      });
    });
  }

  const lanes = rows.reduce((m, r) => Math.max(m, r.lane + 1), 1);
  // A main vem primeiro na legenda; o resto mantém a ordem de aparição.
  legend.sort((a, b) => (a.name === MAIN ? -1 : b.name === MAIN ? 1 : 0));
  return { rows, edges, lanes, legend };
}

/** Tempo relativo em português, a partir de uma data ISO. */
export function tempoRelativo(iso: string, agora: number = Date.now()): string {
  const quando = Date.parse(iso);
  if (Number.isNaN(quando)) return "";
  const min = Math.max(0, Math.round((agora - quando) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  const m = Math.round(d / 30);
  return `há ${m} ${m === 1 ? "mês" : "meses"}`;
}
