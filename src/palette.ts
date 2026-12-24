/**
 * Paleta do Icarus (fonte: icarus-design/paleta.md).
 * Os mesmos valores estão em App.css (:root). Quando um valor mudar,
 * atualize os dois lugares.
 */
export const PALETTE = {
  bg0: "#17181e",
  bg1: "#1e2027",
  bg2: "#2a2c33",
  bg3: "#2e3036",
  border: "#3a3d45",
  selection: "#3a3d45",

  textStrong: "#f8f7f7",
  text: "#cfcfcf",
  text2: "#aaaaae",
  textMuted: "#9a9ca2",
  accent: "#f8f7f7",

  success: "#8fb39a",
  warning: "#c9b07a",
  error: "#d09292",
  info: "#8fa9c6",

  keyword: "#b9b2d8",
  string: "#a9c2a0",
  number: "#d1b48c",
  function: "#a8bfd6",
  type: "#9fc4c0",
  comment: "#868991",

  /** Seis faixas do gráfico de branches, em ordem. */
  lanes: ["#a3b8cc", "#b7a6c9", "#9fbfae", "#cbb592", "#c49a9a", "#9ab3b8"],
} as const;

/** Tema de cores do terminal xterm (ANSI 16 cores). */
export const TERMINAL_THEME = {
  background: PALETTE.bg0,
  foreground: PALETTE.text,
  cursor: PALETTE.textStrong,
  cursorAccent: PALETTE.bg0,
  selectionBackground: PALETTE.selection,
  black: PALETTE.bg2,
  red: PALETTE.error,
  green: PALETTE.success,
  yellow: PALETTE.warning,
  blue: PALETTE.info,
  magenta: PALETTE.keyword,
  cyan: PALETTE.type,
  white: PALETTE.text,
  brightBlack: PALETTE.comment,
  brightRed: "#e3b0b0",
  brightGreen: "#b3cdbb",
  brightYellow: "#dccca0",
  brightBlue: "#b3c7dc",
  brightMagenta: "#cdc7e6",
  brightCyan: "#bcdad6",
  brightWhite: PALETTE.textStrong,
};
