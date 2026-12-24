import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Chevron, FileIcon, FolderIcon } from "./Icons";
import { Botao, Dica } from "./ui";

export type Entry = { name: string; path: string; is_dir: boolean };

/** Estado do Git de um arquivo: modificado, novo (incluindo renomeado) ou removido. */
export type GitState = "mod" | "new" | "del";
export type GitStates = (path: string) => GitState | null;

type Props = {
  root: string;
  version: number;
  activePath: string | null;
  onOpenFile: (path: string) => void;
};

// Cada nível ocupa 16px. As linhas-guia ficam na coluna de cada pai,
// para mostrar onde cada arquivo está dentro da árvore.
const LEVEL = 16;
const BASE = 8;

const NONE: GitStates = () => null;

/**
 * Lê `git status --short --branch` (primeira linha é a branch) e devolve o estado de cada caminho absoluto.
 * Pasta não rastreada ("dir/") vale para tudo que estiver dentro dela.
 */
export function parseGitStates(raw: string, root: string): GitStates {
  const exact = new Map<string, GitState>();
  const dirs: [string, GitState][] = [];
  for (const line of raw.split("\n").slice(1)) {
    if (line.length < 4) continue;
    const xy = line.slice(0, 2);
    let rel = line.slice(3);
    if (rel.includes(" -> ")) rel = rel.split(" -> ")[1];
    const state: GitState = xy.includes("D") ? "del" : xy === "??" || /[AR]/.test(xy) ? "new" : "mod";
    if (rel.endsWith("/")) dirs.push([`${root}/${rel.slice(0, -1)}`, state]);
    else exact.set(`${root}/${rel}`, state);
  }
  return (path) => exact.get(path) ?? dirs.find(([d]) => path.startsWith(`${d}/`))?.[1] ?? null;
}

function useGitStates(root: string, version: number): GitStates {
  const [states, setStates] = useState<GitStates>(() => NONE);
  useEffect(() => {
    let alive = true;
    invoke<string>("git_status")
      .then((raw) => {
        if (alive) setStates(() => parseGitStates(raw, root));
      })
      .catch(() => {
        if (alive) setStates(() => NONE);
      });
    return () => {
      alive = false;
    };
  }, [root, version]);
  return states;
}

export function FileTree({ root, version, activePath, onOpenFile }: Props) {
  const states = useGitStates(root, version);
  return (
    <div className="tree">
      <DirList dirPath={root} depth={0} version={version} activePath={activePath} onOpenFile={onOpenFile} states={states} />
    </div>
  );
}

type DirListProps = {
  dirPath: string;
  depth: number;
  version: number;
  activePath: string | null;
  onOpenFile: (path: string) => void;
  states: GitStates;
};

function Guides({ depth }: { depth: number }) {
  return (
    <>
      {Array.from({ length: depth }, (_, i) => (
        <span key={i} className="guide" style={{ left: BASE + i * LEVEL + 7 }} />
      ))}
    </>
  );
}

function DirList({ dirPath, depth, version, activePath, onOpenFile, states }: DirListProps) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    invoke<Entry[]>("list_dir", { path: dirPath })
      .then((list) => {
        setEntries(list);
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, [dirPath, version]);

  if (error) return <div className="tree-error">{error}</div>;
  if (!entries) return null;

  return (
    <>
      {entries.map((entry) =>
        entry.is_dir ? (
          <FolderRow
            key={entry.path}
            entry={entry}
            depth={depth}
            version={version}
            activePath={activePath}
            onOpenFile={onOpenFile}
            states={states}
          />
        ) : (
          <Dica key={entry.path} texto={entry.path} soCortado bloco>
            <Botao
              variante="fantasma"
              tamanho="p"
              className={`tree-row file${entry.path === activePath ? " selected ui-ativo" : ""}${
                states(entry.path) ? ` git-${states(entry.path)}` : ""
              }`}
              style={{ paddingLeft: BASE + depth * LEVEL + 16 }}
              aria-current={entry.path === activePath || undefined}
              onClick={() => onOpenFile(entry.path)}
            >
              <Guides depth={depth} />
              <FileIcon name={entry.name} />
              <span className="tree-name ui-corte">{entry.name}</span>
              {states(entry.path) === "mod" && <span className="tree-marca">M</span>}
            </Botao>
          </Dica>
        ),
      )}
    </>
  );
}

function FolderRow({
  entry,
  depth,
  version,
  activePath,
  onOpenFile,
  states,
}: {
  entry: Entry;
  depth: number;
  version: number;
  activePath: string | null;
  onOpenFile: (path: string) => void;
  states: GitStates;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <Dica texto={entry.path} soCortado bloco>
        <Botao
          variante="fantasma"
          tamanho="p"
          className="tree-row folder"
          style={{ paddingLeft: BASE + depth * LEVEL }}
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <Guides depth={depth} />
          <Chevron open={expanded} />
          <FolderIcon open={expanded} />
          <span className="tree-name ui-corte">{entry.name}</span>
        </Botao>
      </Dica>
      {expanded && (
        <DirList
          dirPath={entry.path}
          depth={depth + 1}
          version={version}
          activePath={activePath}
          onOpenFile={onOpenFile}
          states={states}
        />
      )}
    </>
  );
}
