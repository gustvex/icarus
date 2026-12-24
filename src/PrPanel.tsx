import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DesignIcon } from "./DesignIcon";
import { Botao, BotaoIcone, Chip, Dica, ItemLista, Lista, TextoCortavel } from "./ui";
import { semGit } from "./semGit";
import "./PrPanel.css";

// Pull requests abertos (via GitHub CLI) e o painel de detalhes do PR escolhido.
// O bloco de PRs fica no canto superior direito do gráfico; os detalhes abrem em painel flutuante.

export type Pr = {
  number: number;
  title: string;
  headRefName: string;
  baseRefName: string;
  isDraft: boolean;
  state: "OPEN" | "CLOSED" | "MERGED";
  url: string;
  author: { login: string } | null;
  /** Commit de mesclagem (merge ou squash) e ponta da branch do PR: ligam o PR às bolinhas da árvore. */
  mergeCommit?: { oid: string } | null;
  headRefOid?: string;
};

/** Estado visível do PR: rascunho e aberto vêm do GitHub; mesclado e fechado são estados próprios. */
export type PrEstado = "open" | "draft" | "merged" | "closed";

export function prEstado(pr: Pr): PrEstado {
  if (pr.state === "MERGED") return "merged";
  if (pr.state === "CLOSED") return "closed";
  return pr.isDraft ? "draft" : "open";
}

export const PR_ESTADO: Record<PrEstado, { texto: string; icone: "pr-aberto" | "pr-rascunho" | "pr-mesclado" | "fechar" }> = {
  open: { texto: "Aberto", icone: "pr-aberto" },
  draft: { texto: "Rascunho", icone: "pr-rascunho" },
  merged: { texto: "Mesclado", icone: "pr-mesclado" },
  closed: { texto: "Fechado", icone: "fechar" },
};

type PrFile = { path: string; additions?: number; deletions?: number };

/**
 * Bloco compacto de PRs: uma linha por PR. Mostra só o que cabe sem rolagem;
 * o resto vira "+N", que abre a lista completa.
 */
export function PrCorner({
  prs,
  error,
  loading,
  selected,
  onSelect,
  onRefresh,
  capacity,
  open,
  onToggle,
}: {
  prs: Pr[] | null;
  error: string | null;
  loading: boolean;
  selected: number | null;
  onSelect: (pr: Pr) => void;
  onRefresh: () => void;
  capacity: number;
  open: boolean;
  onToggle: () => void;
}) {
  const list = prs ?? [];
  // Se não cabe tudo, a última linha dá lugar ao "+N".
  const fits = list.length <= capacity;
  const shownCount = open || fits ? list.length : Math.max(1, capacity - 1);
  const shown = list.slice(0, shownCount);
  const hidden = list.length - shown.length;

  return (
    <section className={`pr-corner${open ? " open" : ""}`} aria-label="Pull requests">
      <header className="pr-corner-head">
        <h3 className="pr-corner-titulo">Pull requests{prs ? ` · ${list.length}` : ""}</h3>
        <BotaoIcone
          tamanho="p"
          rotulo={loading ? "Atualizando PRs" : "Atualizar PRs"}
          icone={<DesignIcon name="atualizar" size={14} />}
          desativado={loading}
          onClick={onRefresh}
        />
      </header>

      {error && semGit(error) && (
        <p className="ui-nota">Esta pasta não usa Git, por isso não há pull requests.</p>
      )}
      {error && !semGit(error) && (
        <Dica texto={error} focavel bloco>
          <p className="ui-nota ui-nota-erro">PRs indisponíveis. Confira o GitHub CLI (gh).</p>
        </Dica>
      )}
      {!error && prs && list.length === 0 && <p className="ui-nota">Nenhum PR aberto.</p>}

      <Lista className="pr-corner-list">
        {shown.map((pr) => (
          <ItemLista
            key={pr.number}
            titulo={`#${pr.number} ${pr.title}`}
            textoCompleto={`#${pr.number} ${pr.title} (${PR_ESTADO[prEstado(pr)].texto.toLowerCase()})\n${pr.headRefName} → ${pr.baseRefName}`}
            inicio={<DesignIcon name={PR_ESTADO[prEstado(pr)].icone} size={16} className={`pr-state ${prEstado(pr)}`} />}
            selecionado={selected === pr.number}
            onClick={() => onSelect(pr)}
          />
        ))}
      </Lista>
      {hidden > 0 && (
        <Botao variante="fantasma" tamanho="p" onClick={onToggle}>
          +{hidden}
        </Botao>
      )}
      {open && list.length > capacity && (
        <Botao variante="fantasma" tamanho="p" onClick={onToggle}>
          Recolher
        </Botao>
      )}
    </section>
  );
}

/** Detalhes de um PR: título, autor, branches de origem e destino e arquivos alterados. */
export function PrDetails({ pr }: { pr: Pr }) {
  const [files, setFiles] = useState<PrFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setFiles(null);
    setError(null);
    invoke<string>("github_pr_detail", { number: pr.number })
      .then((raw) => {
        if (alive) setFiles((JSON.parse(raw) as { files?: PrFile[] }).files ?? []);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, [pr.number]);

  const estado = prEstado(pr);

  return (
    <div className="detail-body pr-detalhe">
      <TextoCortavel texto={`#${pr.number} ${pr.title}`} className="detail-title" />
      <dl className="detail-meta">
        <dt>Autor</dt>
        <dd>
          <TextoCortavel texto={pr.author?.login ?? "desconhecido"} />
        </dd>
        <dt>Origem</dt>
        <dd>
          <TextoCortavel texto={pr.headRefName} className="pr-ramo" />
        </dd>
        <dt>Destino</dt>
        <dd>
          <TextoCortavel texto={pr.baseRefName} className="pr-ramo" />
        </dd>
        <dt>Estado</dt>
        <dd>
          <Chip
            texto={PR_ESTADO[estado].texto}
            tom={estado === "open" ? "sucesso" : estado === "merged" ? "destaque" : "neutro"}
            icone={<DesignIcon name={PR_ESTADO[estado].icone} size={14} />}
          />
        </dd>
      </dl>
      <Botao bloco icone={<DesignIcon name="abrir-externo" size={14} />} onClick={() => openUrl(pr.url)}>
        Abrir no GitHub
      </Botao>

      <h3 className="pr-corner-titulo">Arquivos alterados{files ? ` · ${files.length}` : ""}</h3>
      {error && (
        <Dica texto={error} focavel bloco>
          <p className="ui-nota ui-nota-erro">Não consegui ler os arquivos.</p>
        </Dica>
      )}
      {!error && files === null && <p className="ui-nota">Carregando…</p>}
      {files?.length === 0 && <p className="ui-nota">Nenhum arquivo listado.</p>}
      <Lista>
        {files?.map((f) => {
          const corte = f.path.lastIndexOf("/");
          return (
            <ItemLista
              key={f.path}
              titulo={f.path.slice(corte + 1)}
              sub={corte >= 0 ? f.path.slice(0, corte) : undefined}
              textoCompleto={f.path}
              fim={
                typeof f.additions === "number" && typeof f.deletions === "number" ? (
                  <span className="file-stat">
                    <span className="add">+{f.additions}</span> <span className="del">−{f.deletions}</span>
                  </span>
                ) : undefined
              }
            />
          );
        })}
      </Lista>
    </div>
  );
}
