import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { buildLayout, corDaBranch, parseGraph, tempoRelativo } from "./gitGrafo";
import { DesignIcon } from "./DesignIcon";
import { Botao, Campo, Cartao, Dica, ItemLista, Lista, MenuSegmentado, TextoCortavel, type ItemMenu } from "./ui";
import "./GitPainel.css";

/** Painel Git da coluna direita: Status, Branches, Histórico e Diff. Dados reais; nenhum texto cru na tela. */

type GitTab = "status" | "branches" | "log" | "diff";

const GIT_TABS: ItemMenu<GitTab>[] = [
  { id: "status", rotulo: "Status", icone: <DesignIcon name="ok" size={14} /> },
  { id: "branches", rotulo: "Branches", icone: <DesignIcon name="git-branches" size={14} /> },
  { id: "log", rotulo: "Histórico", icone: <DesignIcon name="commit" size={14} /> },
  { id: "diff", rotulo: "Diff", icone: <DesignIcon name="git-modificado" size={14} /> },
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

  const pronto = carga && carga.tab === tab ? carga : null;

  let corpo;
  if (!pronto) {
    corpo = <p className="ui-nota">Lendo o Git…</p>;
  } else if (!pronto.ok) {
    corpo = tab === "diff" && pronto.erro.includes("main") ? (
      <Aviso texto="A comparação precisa de uma branch chamada main." />
    ) : (
      <Aviso texto="Não foi possível ler o Git desta pasta." />
    );
  } else if (tab === "status") {
    corpo = <StatusView texto={String(pronto.dados)} />;
  } else if (tab === "branches") {
    corpo = <BranchesView lista={pronto.dados as BranchInfo[]} />;
  } else if (tab === "log") {
    corpo = <HistoryView texto={String(pronto.dados)} />;
  } else {
    corpo = <DiffView lista={pronto.dados as BranchDiffFile[]} />;
  }

  return (
    <div className="gp">
      <MenuSegmentado rotulo="Visões do Git" itens={GIT_TABS} valor={tab} onMudar={setTab} esticar />
      {corpo}
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <Cartao variante="afundado">
      <p className="ui-nota">{texto}</p>
    </Cartao>
  );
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

function StatusView({ texto }: { texto: string }) {
  const s = parseGitStatus(texto);
  const [mensagem, setMensagem] = useState("");
  const total = s.files.length;
  const grupos: { kind: FileKind; rotulo: string; cor: string }[] = [
    { kind: "modificado", rotulo: "Modificados", cor: "var(--neo-texto-2)" },
    { kind: "novo", rotulo: "Novos", cor: "var(--success)" },
    { kind: "apagado", rotulo: "Removidos", cor: "var(--error)" },
  ];
  const contagem = (kind: FileKind) => s.files.filter((f) => kindOf(f.code) === kind).length;
  const commitRotulo = `Fazer commit${total ? ` de ${total} ${total === 1 ? "arquivo" : "arquivos"}` : ""}`;

  // "em dia com origin/main" vira duas linhas: o estado e o nome remoto, sem quebrar no meio.
  const remoto = s.upstream && s.sync.endsWith(s.upstream) ? s.upstream : null;
  const estado = remoto ? s.sync.slice(0, -remoto.length).trim() : s.sync;

  return (
    <>
      <div className="gp-sub">
        <TextoCortavel texto={s.branch} className="gp-sub-branch" />
        <TextoCortavel texto={estado} />
        {remoto && <TextoCortavel texto={remoto} />}
      </div>
      <Cartao className="gp-status">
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
      </Cartao>

      <h3 className="gp-titulo">Arquivos · {total}</h3>
      {total === 0 ? (
        <Aviso texto="Nenhum arquivo alterado." />
      ) : (
        <Cartao className="gp-lista">
          <Lista>
            {s.files.map((f) => (
              <ItemLista
                key={f.path + f.code}
                titulo={nomeDoArquivo(f.path)}
                sub={pastaDoArquivo(f.path)}
                textoCompleto={f.path}
                fim={<Selo letra={seloDe(kindOf(f.code))} />}
              />
            ))}
          </Lista>
        </Cartao>
      )}

      <div className="gp-commit">
        <Campo
          multilinha
          rotulo="Mensagem do commit"
          rotuloOculto
          placeholder="Mensagem do commit"
          value={mensagem}
          onChange={(e) => setMensagem(e.target.value)}
        />
        <Botao bloco desativado dica="Commit e envio ainda não estão ligados neste painel.">
          {commitRotulo}
        </Botao>
        <p className="ui-nota">Commit ainda não ligado aqui.</p>
      </div>
    </>
  );
}

function setaDe(n: number | null) {
  return n === null ? "—" : String(n);
}

function BranchesView({ lista }: { lista: BranchInfo[] }) {
  const locais = lista.filter((b) => !b.remote);
  const remotas = lista.filter((b) => b.remote);
  const origem = remotas[0]?.name.split("/")[0] ?? "origin";
  const [remotasAbertas, setRemotasAbertas] = useState(true);

  const linha = (b: BranchInfo, nome: string) => (
    <ItemLista
      key={b.name}
      titulo={nome}
      sub={`${b.current ? "atual · " : ""}↑ ${setaDe(b.ahead)} · ↓ ${setaDe(b.behind)}`}
      textoCompleto={`${b.name}\n${setaDe(b.ahead)} à frente e ${setaDe(b.behind)} atrás da main`}
      inicio={<span className="gp-bolinha" style={{ background: corDaBranch(b.name) }} aria-hidden="true" />}
      selecionado={b.current}
    />
  );

  return (
    <>
      <h3 className="gp-titulo">Locais · {locais.length}</h3>
      <Cartao className="gp-lista">
        <Lista>{locais.map((b) => linha(b, b.name))}</Lista>
      </Cartao>

      {remotas.length > 0 && (
        <>
          <Botao
            variante="fantasma"
            tamanho="p"
            bloco
            className="gp-cabecalho"
            aria-expanded={remotasAbertas}
            onClick={() => setRemotasAbertas((v) => !v)}
          >
            <span aria-hidden="true">{remotasAbertas ? "▾" : "▸"}</span>
            <span className="ui-corte">
              Remotas · {origem} · {remotas.length}
            </span>
          </Botao>
          {remotasAbertas && (
            <Cartao className="gp-lista">
              <Lista>{remotas.map((b) => linha(b, b.name.slice(origem.length + 1)))}</Lista>
            </Cartao>
          )}
        </>
      )}

      <p className="ui-nota">↑ à frente da main, ↓ atrás. A bolinha é a cor da branch no Histórico.</p>
    </>
  );
}

const LINHA_H = 44;
const LANE_W = 14;
const MARGEM = 10;

function HistoryView({ texto }: { texto: string }) {
  const commits = useMemo(() => parseGraph(texto).slice(0, 40), [texto]);
  const layout = useMemo(() => buildLayout(commits), [commits]);
  const agora = Date.now();
  const largura = MARGEM * 2 + layout.lanes * LANE_W;
  const altura = commits.length * LINHA_H;
  const x = (lane: number) => MARGEM + lane * LANE_W + LANE_W / 2;
  const y = (row: number) => row * LINHA_H + LINHA_H / 2;

  return (
    <>
      <Cartao className="gp-historico">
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
                <TextoCortavel texto={r.commit.subject} className="gp-msg" />
                {/* Em coluna estreita o código do commit sai da linha e fica só na dica. */}
                <Dica texto={`${r.commit.short} · ${r.commit.author} · ${tempoRelativo(r.commit.date, agora)}`} bloco>
                  <span className="ui-corte gp-meta">
                    <span className="gp-hash">{r.commit.short} · </span>
                    {r.commit.author} · {tempoRelativo(r.commit.date, agora)}
                  </span>
                </Dica>
              </li>
            ))}
          </ol>
        </div>
      </Cartao>

      <h3 className="gp-titulo">Cores por branch</h3>
      <Cartao className="gp-lista">
        <Lista>
          {layout.legend.map((l) => (
            <ItemLista
              key={l.name}
              titulo={l.name}
              inicio={<span className="gp-bolinha" style={{ background: l.color }} aria-hidden="true" />}
            />
          ))}
        </Lista>
      </Cartao>
      <p className="ui-nota">
        {commits.length} commits, mais recentes primeiro.
      </p>
    </>
  );
}

function DiffView({ lista }: { lista: BranchDiffFile[] }) {
  const adicionadas = lista.reduce((s, f) => s + f.added, 0);
  const removidas = lista.reduce((s, f) => s + f.removed, 0);
  const escala = Math.max(10, ...lista.map((f) => f.added + f.removed));

  return (
    <>
      <Cartao className="gp-totais">
        <div className="gp-cabeca">
          <span>Total de linhas</span>
          <span>{lista.length === 1 ? "1 arquivo" : `${lista.length} arquivos`}</span>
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
        <p className="ui-nota">Verde entra, vermelho sai.</p>
      </Cartao>

      <h3 className="gp-titulo">Arquivos contra a main</h3>
      {lista.length === 0 ? (
        <Aviso texto="Nenhuma branch tem mudança contra a main." />
      ) : (
        <Cartao className="gp-lista">
          <ul className="gp-diffs">
            {lista.map((f) => (
              <li key={f.branch + f.path} className="gp-diff-item">
                <div className="gp-diff-texto">
                  <Dica texto={`${f.path}\n${f.branch}`} soCortado focavel bloco>
                    <span className="gp-linha-texto">
                      <span className="gp-nome-arq ui-corte">{nomeDoArquivo(f.path)}</span>
                      <span className="gp-pasta ui-corte">{f.branch}</span>
                    </span>
                  </Dica>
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
        </Cartao>
      )}
      <p className="ui-nota">Barra cheia = {escala} linhas. Arquivos sem mudança não aparecem.</p>
    </>
  );
}
