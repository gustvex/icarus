import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { buildLayout, corDaBranch, MAIN, parseGraph, tempoRelativo } from "./gitGrafo";

/** Painel Git da coluna direita: Status, Branches, Histórico e Diff. Dados reais; nenhum texto cru na tela. */

type GitTab = "status" | "branches" | "log" | "diff";

const GIT_TABS: [GitTab, string][] = [
  ["status", "Status"],
  ["branches", "Branches"],
  ["log", "Histórico"],
  ["diff", "Diff"],
];

/** Uma branch local ou remota, como devolvida por git_branch_info. */
type BranchInfo = {
  name: string;
  remote: boolean;
  current: boolean;
  tip: string;
  ahead: number | null;
  behind: number | null;
};

/** Linhas de um arquivo numa branch, contra a main (git_branch_diffs). */
type BranchDiffFile = { branch: string; path: string; added: number; removed: number };

type Carga =
  | { tab: GitTab; ok: true; dados: unknown }
  | { tab: GitTab; ok: false; erro: string };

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

type FileKind = "modificado" | "novo" | "apagado";

/** Agrupa o arquivo em Modificados, Novos ou Removidos (conflito e renomeado ficam em Modificados). */
function kindOf(code: string): FileKind {
  if (code === "??" || code.includes("A")) return "novo";
  if (code.includes("D")) return "apagado";
  return "modificado";
}

/** Letra do selo: M, A ou D. Só A e D ganham cor de sinal; M segue o texto claro. */
function seloDe(kind: FileKind): "M" | "A" | "D" {
  if (kind === "novo") return "A";
  if (kind === "apagado") return "D";
  return "M";
}

const nomeDoArquivo = (p: string) => p.split("/").pop() ?? p;
const pastaDoArquivo = (p: string) => {
  const i = p.lastIndexOf("/");
  return i >= 0 ? p.slice(0, i) : "raiz do projeto";
};
const nomeDaPasta = (root: string) => root.split(/[\\/]/).filter(Boolean).pop() ?? root;

export function GitPainel({
  root,
  version,
  onStatus,
}: {
  root: string;
  version: number;
  onStatus: (msg: string) => void;
}) {
  const [tab, setTab] = useState<GitTab>("status");
  const [carga, setCarga] = useState<Carga | null>(null);

  useEffect(() => {
    let vivo = true;
    const cmd = tab === "status" ? "git_status" : tab === "branches" ? "git_branch_info" : tab === "log" ? "git_graph" : "git_branch_diffs";
    invoke<unknown>(cmd)
      .then((dados) => {
        if (vivo) setCarga({ tab, ok: true, dados });
      })
      .catch((e) => {
        if (!vivo) return;
        setCarga({ tab, ok: false, erro: String(e) });
        onStatus(String(e));
      });
    return () => {
      vivo = false;
    };
    // onStatus muda a cada render da coluna; não deve recarregar o Git.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, version, root]);

  const pasta = nomeDaPasta(root);
  const pronto = carga && carga.tab === tab ? carga : null;

  let corpo;
  if (!pronto) {
    corpo = <p className="muted small">Lendo o Git…</p>;
  } else if (!pronto.ok) {
    corpo = tab === "diff" && pronto.erro.includes("main") ? (
      <Aviso texto="A comparação precisa de uma branch chamada main." />
    ) : (
      <Aviso texto="Não foi possível ler o Git desta pasta." />
    );
  } else if (tab === "status") {
    corpo = <StatusView texto={String(pronto.dados)} pasta={pasta} />;
  } else if (tab === "branches") {
    corpo = <BranchesView lista={pronto.dados as BranchInfo[]} pasta={pasta} />;
  } else if (tab === "log") {
    corpo = <HistoryView texto={String(pronto.dados)} pasta={pasta} />;
  } else {
    corpo = <DiffView lista={pronto.dados as BranchDiffFile[]} pasta={pasta} />;
  }

  return (
    <div className="gp">
      <nav className="gp-tabs" role="tablist" aria-label="Visões do Git">
        {GIT_TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
      {corpo}
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return <p className="gp-aviso">{texto}</p>;
}

/** Barra afundada com um ou mais trechos coloridos, proporcionais à escala. */
function Barra({ partes, escala }: { partes: { valor: number; cor: string }[]; escala: number }) {
  return (
    <div className="gp-barra" aria-hidden="true">
      {partes.map((p, i) =>
        p.valor > 0 ? <span key={i} style={{ width: `${Math.min(100, (p.valor / Math.max(1, escala)) * 100)}%`, background: p.cor }} /> : null,
      )}
    </div>
  );
}

/** Anel com um trecho por grupo; os trechos começam no topo e seguem no sentido horário. */
function Anel({ total, partes }: { total: number; partes: { valor: number; cor: string }[] }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    <svg viewBox="0 0 120 120" className="gp-anel" aria-hidden="true">
      <circle cx={60} cy={60} r={R} fill="none" stroke="var(--neo-trilho)" strokeWidth={12} />
      {total > 0 &&
        partes.map((p, i) => {
          if (p.valor <= 0) return null;
          const tamanho = (p.valor / total) * C;
          const trecho = (
            <circle
              key={i}
              cx={60}
              cy={60}
              r={R}
              fill="none"
              stroke={p.cor}
              strokeWidth={12}
              strokeDasharray={`${tamanho} ${C - tamanho}`}
              strokeDashoffset={-acumulado}
              transform="rotate(-90 60 60)"
            />
          );
          acumulado += tamanho;
          return trecho;
        })}
    </svg>
  );
}

function Selo({ letra }: { letra: "M" | "A" | "D" }) {
  return <span className={`gp-selo gp-selo-${letra.toLowerCase()}`}>{letra}</span>;
}

function StatusView({ texto, pasta }: { texto: string; pasta: string }) {
  const s = parseGitStatus(texto);
  const [mensagem, setMensagem] = useState("");
  const total = s.files.length;
  const grupos: { kind: FileKind; rotulo: string; cor: string }[] = [
    { kind: "modificado", rotulo: "Modificados", cor: "var(--text-2)" },
    { kind: "novo", rotulo: "Novos", cor: "var(--success)" },
    { kind: "apagado", rotulo: "Removidos", cor: "var(--error)" },
  ];
  const contagem = (kind: FileKind) => s.files.filter((f) => kindOf(f.code) === kind).length;
  const commitRotulo = `Fazer commit${total ? ` de ${total} ${total === 1 ? "arquivo" : "arquivos"}` : ""}`;

  return (
    <>
      <p className="gp-sub">
        Branch <strong>{s.branch}</strong> · {s.sync}
      </p>
      <section className="gp-card gp-status">
        <div className="gp-anel-wrap">
          <Anel total={total} partes={grupos.map((g) => ({ valor: contagem(g.kind), cor: g.cor }))} />
          <div className="gp-anel-centro">
            <strong>{total}</strong>
            <span>alterados</span>
          </div>
        </div>
        <ul className="gp-resumo">
          {grupos.map((g) => (
            <li key={g.kind}>
              <div>
                <span>{g.rotulo}</span>
                <b>{contagem(g.kind)}</b>
              </div>
              <Barra partes={[{ valor: contagem(g.kind), cor: g.cor }]} escala={total} />
            </li>
          ))}
        </ul>
      </section>

      <div className="gp-titulo">Arquivos · {total}</div>
      {total === 0 ? (
        <p className="gp-aviso">Nenhum arquivo alterado.</p>
      ) : (
        <section className="gp-card gp-lista">
          <ul>
            {s.files.map((f) => {
              const kind = kindOf(f.code);
              return (
                <li key={f.path + f.code}>
                  <div className="gp-linha-texto">
                    <span className="gp-nome-arq">{nomeDoArquivo(f.path)}</span>
                    <span className="gp-pasta">{pastaDoArquivo(f.path)}</span>
                  </div>
                  <Selo letra={seloDe(kind)} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="gp-commit">
        <textarea
          rows={2}
          placeholder="Mensagem do commit"
          aria-label="Mensagem do commit"
          value={mensagem}
          onChange={(e) => setMensagem(e.target.value)}
        />
        <button type="button" disabled>
          {commitRotulo}
        </button>
        <p className="muted small">Commit e envio ainda não estão ligados neste painel.</p>
      </div>
      <p className="gp-rodape">dados reais · {pasta}</p>
    </>
  );
}

function setaDe(n: number | null) {
  return n === null ? "—" : String(n);
}

function BranchesView({ lista, pasta }: { lista: BranchInfo[]; pasta: string }) {
  const locais = lista.filter((b) => !b.remote);
  const remotas = lista.filter((b) => b.remote);
  const origem = remotas[0]?.name.split("/")[0] ?? "origin";
  const [remotasAbertas, setRemotasAbertas] = useState(true);

  const linha = (b: BranchInfo, nome: string) => (
    <li key={b.name} className={`gp-branch${b.current ? " atual" : ""}`}>
      <span className="gp-bolinha" style={{ background: corDaBranch(b.name) }} aria-hidden="true" />
      <span className="gp-branch-nome" title={b.name}>
        {nome}
      </span>
      {b.current && <span className="gp-pilula">atual</span>}
      <span className="gp-setas" title="Commits à frente da main">
        ↑ {setaDe(b.ahead)}
      </span>
      <span className="gp-setas" title="Commits atrás da main">
        ↓ {setaDe(b.behind)}
      </span>
    </li>
  );

  return (
    <>
      <div className="gp-titulo">Branches</div>
      <div className="gp-subtitulo">Locais · {locais.length}</div>
      <section className="gp-card gp-branches">
        <ul>{locais.map((b) => linha(b, b.name))}</ul>
      </section>

      {remotas.length > 0 && (
        <>
          <button type="button" className="gp-cabecalho" aria-expanded={remotasAbertas} onClick={() => setRemotasAbertas((v) => !v)}>
            <span>{remotasAbertas ? "▾" : "▸"}</span>
            Remotas · {origem}
            <b>{remotas.length}</b>
          </button>
          {remotasAbertas && (
            <section className="gp-card gp-branches">
              <ul>{remotas.map((b) => linha(b, b.name.slice(origem.length + 1)))}</ul>
            </section>
          )}
        </>
      )}

      <p className="gp-legenda-texto">
        Setas: ↑ à frente da main, ↓ atrás. Bolinha: cor do grafo (ver Histórico). Remotas: clique no cabeçalho para recolher.
      </p>
      <p className="gp-rodape">dados reais · {pasta}</p>
    </>
  );
}

const LINHA_H = 44;
const LANE_W = 14;
const MARGEM = 10;

function HistoryView({ texto, pasta }: { texto: string; pasta: string }) {
  const commits = useMemo(() => parseGraph(texto).slice(0, 40), [texto]);
  const layout = useMemo(() => buildLayout(commits), [commits]);
  const agora = Date.now();
  const largura = MARGEM * 2 + layout.lanes * LANE_W;
  const altura = commits.length * LINHA_H;
  const x = (lane: number) => MARGEM + lane * LANE_W + LANE_W / 2;
  const y = (row: number) => row * LINHA_H + LINHA_H / 2;

  return (
    <>
      <div className="gp-titulo">Histórico</div>
      <section className="gp-card gp-historico">
        <div className="gp-historico-corpo">
          <svg width={largura} height={altura} className="gp-grafo" aria-hidden="true">
            {layout.edges.map((e, i) => {
              const x1 = x(e.fromLane);
              const y1 = y(e.fromRow);
              const x2 = x(e.toLane);
              const y2 = y(e.toRow);
              const meio = (y1 + y2) / 2;
              return (
                <path
                  key={i}
                  d={`M ${x1} ${y1} C ${x1} ${meio}, ${x2} ${meio}, ${x2} ${y2}`}
                  fill="none"
                  stroke={e.color}
                  strokeWidth={e.main ? 3 : 2}
                  strokeLinecap="round"
                />
              );
            })}
            {layout.rows.map((r) => (
              <circle
                key={r.commit.hash}
                cx={x(r.lane)}
                cy={y(r.row)}
                r={r.row === 0 ? 6 : 4.5}
                fill={r.color}
              />
            ))}
          </svg>
          <ol className="gp-commits">
            {layout.rows.map((r) => (
              <li key={r.commit.hash} style={{ height: LINHA_H }}>
                <span className="gp-msg" title={r.commit.subject}>
                  {r.commit.subject}
                </span>
                <span className="gp-meta">
                  {r.commit.short} · {r.commit.author} · {tempoRelativo(r.commit.date, agora)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="gp-titulo">Cores por branch</div>
      <section className="gp-card gp-legenda">
        <ul>
          {layout.legend.map((l) => (
            <li key={l.name} className={l.name === MAIN ? "principal" : ""}>
              <span className="gp-bolinha" style={{ background: l.color }} aria-hidden="true" />
              <span className="gp-mono">{l.name}</span>
            </li>
          ))}
        </ul>
      </section>
      <p className="gp-rodape">dados reais · {commits.length} commits, mais recentes primeiro · {pasta}</p>
    </>
  );
}

function DiffView({ lista, pasta }: { lista: BranchDiffFile[]; pasta: string }) {
  const adicionadas = lista.reduce((s, f) => s + f.added, 0);
  const removidas = lista.reduce((s, f) => s + f.removed, 0);
  const escala = Math.max(10, ...lista.map((f) => f.added + f.removed));

  return (
    <>
      <div className="gp-titulo">Diff</div>
      <section className="gp-card gp-totais">
        <div className="gp-cabeca">
          <span>Total de linhas</span>
          <span>{lista.length} arquivos</span>
        </div>
        <div className="gp-numeros">
          <strong className="sinal-ok">+{adicionadas}</strong>
          <strong className="sinal-erro">−{removidas}</strong>
          <span>{adicionadas + removidas} linhas</span>
        </div>
        <Barra
          partes={[
            { valor: adicionadas, cor: "var(--success)" },
            { valor: removidas, cor: "var(--error)" },
          ]}
          escala={adicionadas + removidas}
        />
        <p className="gp-legenda-texto">verde: adicionadas · vermelho: removidas</p>
      </section>

      <div className="gp-titulo gp-titulo-linha">
        <span>Arquivos</span>
        <span>contra a main</span>
      </div>
      {lista.length === 0 ? (
        <p className="gp-aviso">Nenhuma branch tem mudança contra a main.</p>
      ) : (
        <section className="gp-card gp-lista">
          <ul>
            {lista.map((f) => (
              <li key={f.branch + f.path} className="gp-diff-item">
                <div className="gp-linha-texto">
                  <span className="gp-nome-arq">{nomeDoArquivo(f.path)}</span>
                  <span className="gp-pasta">{f.branch}</span>
                </div>
                <span className="gp-contagem">
                  <b className="sinal-ok">+{f.added}</b> <b className="sinal-erro">−{f.removed}</b>
                </span>
                <Barra
                  partes={[
                    { valor: f.added, cor: "var(--success)" },
                    { valor: f.removed, cor: "var(--error)" },
                  ]}
                  escala={escala}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="gp-legenda-texto">Escala: barra cheia = {escala} linhas. Arquivos sem mudança não aparecem.</p>
      <p className="gp-rodape">dados reais · diffs de cada branch contra a main · {pasta}</p>
    </>
  );
}
