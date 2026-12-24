import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Chevron, FileIcon, FolderIcon } from "./Icons";

export type Entry = { name: string; path: string; is_dir: boolean };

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

export function FileTree({ root, version, activePath, onOpenFile }: Props) {
  return (
    <div className="tree">
      <DirList dirPath={root} depth={0} version={version} activePath={activePath} onOpenFile={onOpenFile} />
    </div>
  );
}

type DirListProps = {
  dirPath: string;
  depth: number;
  version: number;
  activePath: string | null;
  onOpenFile: (path: string) => void;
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

function DirList({ dirPath, depth, version, activePath, onOpenFile }: DirListProps) {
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
          />
        ) : (
          <button
            key={entry.path}
            className={`tree-row file ${entry.path === activePath ? "selected" : ""}`}
            style={{ paddingLeft: BASE + depth * LEVEL + 16 }}
            onClick={() => onOpenFile(entry.path)}
            title={entry.path}
          >
            <Guides depth={depth} />
            <FileIcon name={entry.name} />
            <span className="tree-name">{entry.name}</span>
          </button>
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
}: {
  entry: Entry;
  depth: number;
  version: number;
  activePath: string | null;
  onOpenFile: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button
        className="tree-row folder"
        style={{ paddingLeft: BASE + depth * LEVEL }}
        onClick={() => setExpanded((v) => !v)}
        title={entry.path}
        aria-expanded={expanded}
      >
        <Guides depth={depth} />
        <Chevron open={expanded} />
        <FolderIcon open={expanded} />
        <span className="tree-name">{entry.name}</span>
      </button>
      {expanded && (
        <DirList
          dirPath={entry.path}
          depth={depth + 1}
          version={version}
          activePath={activePath}
          onOpenFile={onOpenFile}
        />
      )}
    </>
  );
}
