import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

// Pull requests abertos (via GitHub CLI) e o painel de detalhes do PR escolhido.
// Fica dentro da aba Grafo, do lado direito do gráfico.

export type Pr = {
  number: number;
  title: string;
  headRefName: string;
  baseRefName: string;
  isDraft: boolean;
  url: string;
  author: { login: string } | null;
};

type PrFile = { path: string; additions?: number; deletions?: number };

export function PrList({
  prs,
  error,
  loading,
  selected,
  onSelect,
  onRefresh,
}: {
  prs: Pr[] | null;
  error: string | null;
  loading: boolean;
  selected: number | null;
  onSelect: (pr: Pr) => void;
  onRefresh: () => void;
}) {
  return (
    <section className="pr-section" aria-label="Pull requests">
      <div className="side-head">
        <span className="section-title">Pull requests{prs ? ` · ${prs.length}` : ""}</span>
        <button onClick={onRefresh} disabled={loading}>
          {loading ? "Carregando…" : "Atualizar"}
        </button>
      </div>

      {error && (
        <p className="error small">
          Não consegui listar os PRs. Verifique se o GitHub CLI (<code>gh</code>) está instalado e
          logado: {error}
        </p>
      )}
      {!error && prs === null && loading && <p className="muted small">Carregando PRs…</p>}
      {!error && prs && prs.length === 0 && (
        <p className="muted small">Nenhum PR aberto neste repositório.</p>
      )}

      <div className="pr-list">
        {prs?.map((pr) => (
          <button
            key={pr.number}
            className={`pr-row ${selected === pr.number ? "picked" : ""}`}
            onClick={() => onSelect(pr)}
            title={pr.url}
          >
            <span className="pr-title">
              #{pr.number} {pr.title}
              {pr.isDraft ? " (rascunho)" : ""}
            </span>
            <span className="muted small">
              {pr.headRefName} → {pr.baseRefName} · {pr.author?.login ?? "desconhecido"}
            </span>
          </button>
        ))}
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
        <dd>{pr.isDraft ? "Rascunho" : "Aberto"}</dd>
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
