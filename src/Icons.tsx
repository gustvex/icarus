import { createElement, type CSSProperties } from "react";
import { ICON_NODES, type IconName } from "./iconSet";

// Conjunto único de ícones do design-v1 (SVG, grade de 24, cor = currentColor).
// Em 16 px o traço é 2 na grade (cerca de 1,33 px real); em 20 px e 24 px, 1,5.

export function Ico({
  name,
  size = 16,
  className,
  style,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={size <= 16 ? 2 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={style}
    >
      {ICON_NODES[name].map(([tag, props], i) => createElement(tag, { key: i, ...props }))}
    </svg>
  );
}

// Chevron da árvore: seta que gira ao abrir pasta. Não existe no conjunto (o conjunto tem seta-baixo para menus).
export function Chevron({ open, size = 12 }: { open: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`chev ${open ? "open" : ""}`}
    >
      <path d="M6 4l4 4-4 4" />
    </svg>
  );
}

export function FolderIcon({ open, size = 16 }: { open: boolean; size?: number }) {
  return (
    <Ico
      name={open ? "pasta-aberta" : "pasta"}
      size={size}
      className="ico-folder"
      style={{ color: open ? "var(--text)" : "var(--text-2)" }}
    />
  );
}

/** Ícone de arquivo: o tipo muda o desenho, a cor fica neutra (a cor é só do estado do Git, no nome). */
export function fileIconName(name: string): IconName {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  if (ext === "json") return "arquivo-json";
  if (ext === "md") return "arquivo-texto";
  if (["ts", "tsx", "js", "jsx", "rs", "css", "html", "py", "toml"].includes(ext)) return "arquivo-codigo";
  return "arquivo";
}

export function FileIcon({ name, size = 16 }: { name: string; size?: number }) {
  return <Ico name={fileIconName(name)} size={size} className="ico-file" style={{ color: "var(--text-2)" }} />;
}

// Nomes usados no código, ligados aos nomes do conjunto de design.
const ALIAS = {
  terminal: "aba-terminais",
  graph: "aba-grafo",
  editor: "aba-editor",
  gear: "ajustes",
  plus: "novo-terminal",
  pr: "pr-aberto",
  command: "comandos",
} as const;

export type IconAlias = keyof typeof ALIAS;

/** Ícone pelo nome curto usado nas barras (ex.: "graph", "gear"). */
export function Icon({ name, size = 16, color }: { name: IconAlias; size?: number; color?: string }) {
  return <Ico name={ALIAS[name]} size={size} style={color ? { color } : undefined} />;
}
