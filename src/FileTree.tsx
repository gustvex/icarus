import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export type Entry = { name: string; path: string; is_dir: boolean };

type Props = {
  root: string;
  version: number;
  activePath: string | null;
  onOpenFile: (path: string) => void;
};

export function FileTree({ root, version, activePath, onOpenFile }: Props) {
  return (
    <div className="tree">
      <DirList
        dirPath={root}
        depth={0}
        version={version}
        activePath={activePath}
        onOpenFile={onOpenFile}
      />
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
            style={{ paddingLeft: 12 + depth * 14 }}
            onClick={() => onOpenFile(entry.path)}
            title={entry.path}
          >
            {entry.name}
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
        style={{ paddingLeft: 12 + depth * 14 }}
        onClick={() => setExpanded((v) => !v)}
        title={entry.path}
      >
        <span className="chevron">{expanded ? "▾" : "▸"}</span>
        {entry.name}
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
