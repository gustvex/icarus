import { useSyncExternalStore } from "react";
import type { ITheme } from "@xterm/xterm";

// Temas do Icarus. Cada tema é um conjunto de cores (tokens). Os mesmos valores alimentam
// a interface (variáveis CSS), o editor (CodeMirror), os terminais (xterm) e o grafo de branches.

const DEF = [
  ["bg0", "Fundo mais profundo", "Superfícies"],
  ["bg1", "Editor", "Superfícies"],
  ["bg2", "Colunas e painéis", "Superfícies"],
  ["bg3", "Barras e hover", "Superfícies"],
  ["border", "Bordas", "Superfícies"],
  ["selection", "Seleção de texto", "Superfícies"],
  ["textStrong", "Títulos, item ativo", "Texto"],
  ["text", "Texto normal", "Texto"],
  ["text2", "Texto secundário", "Texto"],
  ["textMuted", "Dicas e rótulos", "Texto"],
  ["accent", "Destaque", "Texto"],
  ["success", "Sucesso", "Estado"],
  ["warning", "Aviso", "Estado"],
  ["error", "Erro", "Estado"],
  ["info", "Informação", "Estado"],
  ["keyword", "Palavra-chave", "Sintaxe"],
  ["string", "Texto no código (string)", "Sintaxe"],
  ["number", "Número", "Sintaxe"],
  ["function", "Função", "Sintaxe"],
  ["type", "Tipo e classe", "Sintaxe"],
  ["comment", "Comentário", "Sintaxe"],
  ["termBg", "Terminal: fundo", "Terminal"],
  ["termFg", "Terminal: texto", "Terminal"],
  ["ansi0", "ANSI preto", "Terminal"],
  ["ansi1", "ANSI vermelho", "Terminal"],
  ["ansi2", "ANSI verde", "Terminal"],
  ["ansi3", "ANSI amarelo", "Terminal"],
  ["ansi4", "ANSI azul", "Terminal"],
  ["ansi5", "ANSI magenta", "Terminal"],
  ["ansi6", "ANSI ciano", "Terminal"],
  ["ansi7", "ANSI branco", "Terminal"],
  ["ansi8", "ANSI preto brilhante", "Terminal"],
  ["ansi9", "ANSI vermelho brilhante", "Terminal"],
  ["ansi10", "ANSI verde brilhante", "Terminal"],
  ["ansi11", "ANSI amarelo brilhante", "Terminal"],
  ["ansi12", "ANSI azul brilhante", "Terminal"],
  ["ansi13", "ANSI magenta brilhante", "Terminal"],
  ["ansi14", "ANSI ciano brilhante", "Terminal"],
  ["ansi15", "ANSI branco brilhante", "Terminal"],
  ["lane0", "Faixa 1 do grafo", "Grafo"],
  ["lane1", "Faixa 2 do grafo", "Grafo"],
  ["lane2", "Faixa 3 do grafo", "Grafo"],
  ["lane3", "Faixa 4 do grafo", "Grafo"],
  ["lane4", "Faixa 5 do grafo", "Grafo"],
  ["lane5", "Faixa 6 do grafo", "Grafo"],
] as const;

export type TokenKey = (typeof DEF)[number][0];
export type ThemeColors = Record<TokenKey, string>;
export type TokenDef = { key: TokenKey; label: string; group: string };

export const TOKENS: TokenDef[] = DEF.map(([key, label, group]) => ({ key, label, group }));

export type Theme = { id: string; name: string; builtin: boolean; colors: ThemeColors };

const ANSI_NAMES = [
  "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
  "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite",
] as const;

export const GRAFITE_ID = "grafite";
export const DEFAULT_ID = "dracula";

// Grafite: a paleta aprovada do logo (icarus-design/paleta.md).
const GRAFITE: Theme = {
  id: GRAFITE_ID,
  name: "Icarus Grafite",
  builtin: true,
  colors: {
    bg0: "#17181e", bg1: "#1e2027", bg2: "#2a2c33", bg3: "#2e3036", border: "#3a3d45", selection: "#3a3d45",
    textStrong: "#f8f7f7", text: "#cfcfcf", text2: "#aaaaae", textMuted: "#9a9ca2", accent: "#e8e9ee",
    success: "#8fb39a", warning: "#c9ccd4", error: "#d09292", info: "#8fa9c6",
    keyword: "#b9b2d8", string: "#a9c2a0", number: "#8ec5c9", function: "#a8bfd6", type: "#9fc4c0", comment: "#868991",
    termBg: "#17181e", termFg: "#cfcfcf",
    ansi0: "#2a2c33", ansi1: "#d09292", ansi2: "#8fb39a", ansi3: "#c9ccd4",
    ansi4: "#8fa9c6", ansi5: "#b9b2d8", ansi6: "#9fc4c0", ansi7: "#cfcfcf",
    ansi8: "#868991", ansi9: "#e3b0b0", ansi10: "#b3cdbb", ansi11: "#cfcfcf",
    ansi12: "#b3c7dc", ansi13: "#cdc7e6", ansi14: "#bcdad6", ansi15: "#f8f7f7",
    lane0: "#a3b8cc", lane1: "#b7a6c9", lane2: "#9fbfae", lane3: "#8ec5c9", lane4: "#c49a9a", lane5: "#9ab3b8",
  },
};

// Dracula: cores oficiais (fundo, seleção, texto, comentário e acentos). Os tons de fundo
// intermediários (bg0, bg2, bg3) e os textos de apoio são derivados para manter a hierarquia.
const DRACULA: Theme = {
  id: "dracula",
  name: "Dracula",
  builtin: true,
  colors: {
    bg0: "#21222c", bg1: "#282a36", bg2: "#313442", bg3: "#3a3d4f", border: "#44475a", selection: "#44475a",
    textStrong: "#ffffff", text: "#f8f8f2", text2: "#c9cbe0", textMuted: "#9aa2c4", accent: "#bd93f9",
    success: "#50fa7b", warning: "#c9cbe0", error: "#ff5555", info: "#8be9fd",
    keyword: "#ff79c6", string: "#f1fa8c", number: "#bd93f9", function: "#50fa7b", type: "#8be9fd", comment: "#6272a4",
    termBg: "#21222c", termFg: "#f8f8f2",
    ansi0: "#21222c", ansi1: "#ff5555", ansi2: "#50fa7b", ansi3: "#f1fa8c",
    ansi4: "#bd93f9", ansi5: "#ff79c6", ansi6: "#8be9fd", ansi7: "#f8f8f2",
    ansi8: "#6272a4", ansi9: "#ff6e6e", ansi10: "#69ff94", ansi11: "#ffffa5",
    ansi12: "#d6acff", ansi13: "#ff92df", ansi14: "#a4ffff", ansi15: "#ffffff",
    lane0: "#8be9fd", lane1: "#ff79c6", lane2: "#50fa7b", lane3: "#f8f8f2", lane4: "#8aa0e8", lane5: "#ff6e6e",
  },
};

// Nord: cores do Polar Night, Snow Storm, Frost e Aurora. Fundo intermediário (bg0) e
// alguns tons de texto são derivados para atingir 4,5:1 sobre o editor.
const NORD: Theme = {
  id: "nord",
  name: "Nord",
  builtin: true,
  colors: {
    bg0: "#272c36", bg1: "#2e3440", bg2: "#3b4252", bg3: "#434c5e", border: "#4c566a", selection: "#434c5e",
    textStrong: "#eceff4", text: "#d8dee9", text2: "#c4ccdb", textMuted: "#a3adbf", accent: "#88c0d0",
    success: "#a3be8c", warning: "#ebcb8b", error: "#d08790", info: "#81a1c1",
    keyword: "#81a1c1", string: "#a3be8c", number: "#c39ac0", function: "#88c0d0", type: "#8fbcbb", comment: "#8790a6",
    termBg: "#272c36", termFg: "#d8dee9",
    ansi0: "#3b4252", ansi1: "#bf616a", ansi2: "#a3be8c", ansi3: "#ebcb8b",
    ansi4: "#81a1c1", ansi5: "#b48ead", ansi6: "#88c0d0", ansi7: "#e5e9f0",
    ansi8: "#4c566a", ansi9: "#bf616a", ansi10: "#a3be8c", ansi11: "#ebcb8b",
    ansi12: "#81a1c1", ansi13: "#b48ead", ansi14: "#8fbcbb", ansi15: "#eceff4",
    lane0: "#88c0d0", lane1: "#81a1c1", lane2: "#a3be8c", lane3: "#ebcb8b", lane4: "#b48ead", lane5: "#8fbcbb",
  },
};

export const BUILTIN_THEMES: Theme[] = [GRAFITE, DRACULA, NORD];

// ---------- Contraste (WCAG) ----------

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const MIN_CONTRAST = 4.5;

/** Mistura duas cores hex: t = 0 devolve a primeira, t = 1 devolve a segunda. */
function mixHex(a: string, b: string, t: number): string {
  return (
    "#" +
    [1, 3, 5]
      .map((i) => {
        const va = parseInt(a.slice(i, i + 2), 16);
        const vb = parseInt(b.slice(i, i + 2), 16);
        return Math.round(va * (1 - t) + vb * t).toString(16).padStart(2, "0");
      })
      .join("")
  );
}

/**
 * Sugestão para texto que não chega a 4,5:1: clareia a cor (fundo escuro) ou escurece (fundo claro)
 * até passar. É só uma sugestão; quem aplica é o usuário.
 */
export function suggestContrast(fg: string, bg: string): string {
  const target = luminance(bg) < 0.5 ? "#ffffff" : "#000000";
  for (let step = 1; step <= 100; step++) {
    const candidate = mixHex(fg, target, step / 100);
    if (contrastRatio(candidate, bg) >= MIN_CONTRAST) return candidate;
  }
  return target;
}

export type ContrastIssue = {
  key: TokenKey;
  label: string;
  ratio: number;
  against: string;
  /** Cor sugerida para o token (passa 4,5:1 contra o mesmo fundo). */
  suggestion: string;
};

/** Tokens de texto (cores usadas sobre o fundo) que ficam abaixo de 4,5:1. */
export function contrastIssues(c: ThemeColors): ContrastIssue[] {
  const textKeys = TOKENS.filter((t) => t.group === "Texto" || t.group === "Estado" || t.group === "Sintaxe");
  const out: ContrastIssue[] = [];
  for (const t of textKeys) {
    const ratio = contrastRatio(c[t.key], c.bg1);
    if (ratio < MIN_CONTRAST)
      out.push({ key: t.key, label: t.label, ratio, against: "fundo do editor", suggestion: suggestContrast(c[t.key], c.bg1) });
  }
  const term = contrastRatio(c.termFg, c.termBg);
  if (term < MIN_CONTRAST)
    out.push({
      key: "termFg",
      label: "Terminal: texto",
      ratio: term,
      against: "fundo do terminal",
      suggestion: suggestContrast(c.termFg, c.termBg),
    });
  return out;
}

// ---------- Aplicação ao vivo ----------

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

function cssVarName(key: string): string {
  return (
    "--" +
    key
      .replace(/([a-z])([A-Z])/g, "$1-$2")
      .replace(/([a-z])(\d)/g, "$1-$2")
      .toLowerCase()
  );
}

function rgbTriplet(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** Texto sobre o acento: escuro ou claro, o que contrastar mais. Se nenhum chegar a 4,5:1, preto ou branco. */
export function onAccent(accent: string): string {
  const pick = (dark: string, light: string) => (contrastRatio(dark, accent) >= contrastRatio(light, accent) ? dark : light);
  const soft = pick("#17181e", "#ffffff");
  return contrastRatio(soft, accent) >= MIN_CONTRAST ? soft : pick("#000000", "#ffffff");
}

/** Escreve as cores como variáveis CSS na raiz: a interface inteira muda sem recarregar. */
export function applyTheme(theme: Theme): void {
  const style = document.documentElement.style;
  for (const [key, value] of Object.entries(theme.colors)) {
    style.setProperty(cssVarName(key), value);
  }
  // Vidro líquido: a camada translúcida usa a cor de fundo do tema.
  style.setProperty("--bg2-rgb", rgbTriplet(theme.colors.bg2));
  // Neomorfismo: texto sobre o acento e as sombras dependem do fundo ser claro ou escuro.
  const { bg1, accent } = theme.colors;
  const claro = contrastRatio(bg1, "#000000") > contrastRatio(bg1, "#ffffff");
  style.setProperty("--on-accent", onAccent(accent));
  style.setProperty("--neo-luz", claro ? "rgba(255, 255, 255, 0.9)" : "rgba(255, 255, 255, 0.06)");
  style.setProperty("--neo-sombra", claro ? "rgba(0, 0, 0, 0.16)" : "rgba(0, 0, 0, 0.45)");
}

/** Tema do terminal xterm a partir das cores do tema. */
export function terminalTheme(c: ThemeColors): ITheme {
  const ansi: Record<string, string> = {};
  ANSI_NAMES.forEach((name, i) => {
    ansi[name] = c[`ansi${i}` as TokenKey];
  });
  return {
    background: c.termBg,
    foreground: c.termFg,
    cursor: c.textStrong,
    cursorAccent: c.termBg,
    selectionBackground: c.selection,
    ...ansi,
  };
}

// ---------- Estado e armazenamento (localStorage) ----------

const STORAGE_KEY = "icarus.temas.v1";

// padraoDracula marca que a troca do padrão já foi feita: depois dela, escolher Grafite vale para sempre.
type Stored = { active: string; custom: Theme[]; padraoDracula: true };

function isTheme(v: unknown): v is Theme {
  if (!v || typeof v !== "object") return false;
  const t = v as Theme;
  return typeof t.id === "string" && typeof t.name === "string" && !!t.colors && validColors(t.colors) === null;
}

function readStored(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { active: DEFAULT_ID, custom: [], padraoDracula: true };
    const parsed = JSON.parse(raw) as Partial<Stored>;
    let active = typeof parsed.active === "string" ? parsed.active : DEFAULT_ID;
    if (!parsed.padraoDracula) {
      if (active === GRAFITE_ID) active = DEFAULT_ID;
      // Grava sobre o conteúdo original, para não perder nenhum tema personalizado.
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, active, padraoDracula: true }));
      } catch {
        // Sem espaço para gravar: a migração roda de novo na próxima abertura.
      }
    }
    return {
      active,
      custom: Array.isArray(parsed.custom) ? parsed.custom.filter(isTheme).map((t) => ({ ...t, builtin: false })) : [],
      padraoDracula: true,
    };
  } catch {
    return { active: DEFAULT_ID, custom: [], padraoDracula: true };
  }
}

function writeStored(s: Stored): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Sem armazenamento disponível, o tema vale só nesta sessão.
  }
}

let state: Stored = readStored();
let preview: Theme | null = null;
const listeners = new Set<() => void>();

export function listThemes(): Theme[] {
  return [...BUILTIN_THEMES, ...state.custom];
}

export function findTheme(id: string): Theme {
  return listThemes().find((t) => t.id === id) ?? DRACULA;
}

/** Tema em uso agora: o de pré-visualização (ao passar o mouse) ou o ativo. */
export function currentTheme(): Theme {
  return preview ?? findTheme(state.active);
}

function emit(): void {
  applyTheme(currentTheme());
  listeners.forEach((l) => l());
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getActiveId(): string {
  return state.active;
}

export function setActive(id: string): void {
  state = { ...state, active: id };
  writeStored(state);
  emit();
}

export function setPreview(theme: Theme | null): void {
  preview = theme;
  emit();
}

export function saveCustom(theme: Theme): void {
  const custom = state.custom.some((t) => t.id === theme.id)
    ? state.custom.map((t) => (t.id === theme.id ? { ...theme, builtin: false } : t))
    : [...state.custom, { ...theme, builtin: false }];
  state = { ...state, custom };
  writeStored(state);
  emit();
}

export function deleteCustom(id: string): void {
  state = {
    ...state,
    active: state.active === id ? DEFAULT_ID : state.active,
    custom: state.custom.filter((t) => t.id !== id),
  };
  writeStored(state);
  emit();
}

export function newCustomId(): string {
  return `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** Tema atual do app, re-renderizado quando muda (ativo ou pré-visualização). */
export function useThemeState(): Theme {
  return useSyncExternalStore(subscribeTheme, currentTheme, currentTheme);
}

applyTheme(currentTheme());

// ---------- Exportar e importar (JSON) ----------

const FORMAT = "icarus-theme";

/** Confere as cores: todas as chaves conhecidas, nenhuma extra, todas em #rrggbb. */
export function validColors(colors: unknown): string | null {
  if (!colors || typeof colors !== "object" || Array.isArray(colors)) return "Campo \"cores\" deve ser um objeto.";
  const obj = colors as Record<string, unknown>;
  const known = new Set<string>(TOKENS.map((t) => t.key));
  for (const key of Object.keys(obj)) {
    if (!known.has(key)) return `Cor desconhecida: ${key}.`;
  }
  for (const t of TOKENS) {
    if (!(t.key in obj)) return `Falta a cor: ${t.label} (${t.key}).`;
    if (!isHex(obj[t.key])) return `Valor inválido em ${t.key}: use o formato #rrggbb.`;
  }
  return null;
}

export function exportThemeJson(theme: Theme): string {
  return JSON.stringify({ format: FORMAT, version: 1, name: theme.name, colors: theme.colors }, null, 2);
}

export function parseThemeJson(text: string): { ok: true; name: string; colors: ThemeColors } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "JSON inválido: confira vírgulas e aspas." };
  }
  if (!data || typeof data !== "object") return { ok: false, error: "O conteúdo precisa ser um objeto JSON." };
  const obj = data as Record<string, unknown>;
  if (obj.format !== FORMAT) return { ok: false, error: `Formato desconhecido: o campo "format" deve ser "${FORMAT}".` };
  if (typeof obj.name !== "string" || obj.name.trim().length === 0 || obj.name.trim().length > 40) {
    return { ok: false, error: "O nome do tema deve ter de 1 a 40 caracteres." };
  }
  const err = validColors(obj.colors);
  if (err) return { ok: false, error: err };
  const colors = obj.colors as Record<string, string>;
  const clean = {} as ThemeColors;
  for (const t of TOKENS) clean[t.key] = colors[t.key].toLowerCase();
  return { ok: true, name: obj.name.trim(), colors: clean };
}

export function makeCustom(name: string, colors: ThemeColors, id = newCustomId()): Theme {
  return { id, name, builtin: false, colors: { ...colors } };
}

export { GRAFITE };
