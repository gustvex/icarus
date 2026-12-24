import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DesignIcon } from "./DesignIcon";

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
  onSelect: (pr: Pr, el: HTMLElement) => void;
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
      <div className="pr-corner-head">
        <span className="section-title">Pull requests{prs ? ` · ${list.length}` : ""}</span>
        <button
          type="button"
          className="pr-refresh"
          onClick={onRefresh}
          disabled={loading}
          title="Atualizar PRs"
          aria-label="Atualizar PRs"
        >
          {loading ? "…" : "↻"}
        </button>
      </div>

      {error && (
        <p className="error small" title={error}>
          PRs indisponíveis. Verifique o GitHub CLI (gh).
        </p>
      )}
      {!error && prs && list.length === 0 && <p className="muted small">Nenhum PR aberto.</p>}

      <div className="pr-corner-list">
        {shown.map((pr) => (
          <button
            key={pr.number}
            type="button"
            className={`pr-chip${selected === pr.number ? " picked" : ""}`}
            onClick={(e) => onSelect(pr, e.currentTarget)}
            title={`${pr.title} (${PR_ESTADO[prEstado(pr)].texto.toLowerCase()}) · ${pr.headRefName} → ${pr.baseRefName}`}
          >
            <DesignIcon
              name={PR_ESTADO[prEstado(pr)].icone}
              size={16}
              className={`pr-state ${prEstado(pr)}`}
            />
            <span className="pr-chip-num">#{pr.number}</span>
            <span className="pr-chip-title">{pr.title}</span>
          </button>
        ))}
        {hidden > 0 && (
          <button type="button" className="pr-more" onClick={onToggle}>
            +{hidden}
          </button>
        )}
        {open && list.length > capacity && (
          <button type="button" className="pr-more" onClick={onToggle}>
            Recolher
          </button>
        )}
      </div>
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

  return (
    <div className="detail-body">
      <div className="detail-title">
        #{pr.number} {pr.title}
      </div>
      <dl className="detail-meta">
        <dt>Autor</dt>
        <dd>{pr.author?.login ?? "desconhecido"}</dd>
        <dt>Origem</dt>
        <dd>
          <code>{pr.headRefName}</code>
        </dd>
        <dt>Destino</dt>
        <dd>
          <code>{pr.baseRefName}</code>
        </dd>
        <dt>Estado</dt>
        <dd>{PR_ESTADO[prEstado(pr)].texto}</dd>
      </dl>
      <button onClick={() => openUrl(pr.url)}>Abrir no GitHub</button>

      <div className="section-title">Arquivos alterados{files ? ` · ${files.length}` : ""}</div>
      {error && <p className="error small">Não consegui ler os arquivos: {error}</p>}
      {!error && files === null && <p className="muted small">Carregando…</p>}
      {files?.length === 0 && <p className="muted small">Nenhum arquivo listado.</p>}
      <ul className="file-list">
        {files?.map((f) => (
          <li key={f.path}>
            <span className="file-path">{f.path}</span>
            {typeof f.additions === "number" && typeof f.deletions === "number" && (
              <span className="file-stat">
                <span className="add">+{f.additions}</span> <span className="del">−{f.deletions}</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
