// Modelos e níveis de esforço do Claude Code oferecidos pelo Icarus.
// Os IDs de modelo vão direto para `claude --model <id>`; os níveis de esforço
// vão para `claude --effort <nível>` (confirmados na versão 2.1.346 do CLI).

export const MODELS = [
  { id: "claude-opus-5-6", name: "Opus 5.6" },
  { id: "claude-sonnet-5-6", name: "Sonnet 5.6" },
  { id: "claude-haiku-5-5", name: "Haiku 5.5" },
  { id: "claude-opus-5-5", name: "Opus 5.5" },
  { id: "claude-fable-5-2", name: "Fable 5.2" },
];

/** Modelo marcado como "predefinido" no seletor de cada terminal. */
export const DEFAULT_MODEL = "claude-sonnet-5-6";

export const EFFORTS = [
  { id: "low", name: "Baixo" },
  { id: "medium", name: "Médio" },
  { id: "high", name: "Alto" },
  { id: "xhigh", name: "Muito alto" },
  { id: "max", name: "Máximo" },
];

export const DEFAULT_EFFORT = "high";

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id;
export const effortName = (id: string) => EFFORTS.find((e) => e.id === id)?.name ?? id;

/** Modelo reservado para o terminal simples (shell). Igual a SHELL_MODEL em src-tauri/src/lib.rs. */
export const SHELL_MODEL = "shell";
export const isShell = (model: string) => model === SHELL_MODEL;

/** Nome do terminal na aba e no cabeçalho: "Claude Opus 5.6" ou "Terminal simples". */
export const sessionName = (model: string) => (isShell(model) ? "Terminal simples" : `Claude ${modelName(model)}`);

/** Opções do seletor de "+" (uma lista só, com setas e Enter). A primeira é a padrão. */
export const PRESETS: { id: string; label: string; model: string; effort: string }[] = [
  { id: "sonnet-alto", label: "Sonnet 5.6 · Alto", model: DEFAULT_MODEL, effort: DEFAULT_EFFORT },
  { id: "opus-muito-alto", label: "Opus 5.6 · Muito alto", model: "claude-opus-5-6", effort: "xhigh" },
  { id: "haiku-baixo", label: "Haiku 5.5 · Baixo", model: "claude-haiku-5-5", effort: "low" },
  { id: "terminal", label: "Terminal simples", model: SHELL_MODEL, effort: "" },
];

/** Escolha feita nas perguntas ao abrir um terminal. "+" e Ctrl+` usam esta escolha. */
export type Choice = { model: string; effort: string };

const CHOICE_KEY = "minicode.termChoice";

export function loadChoice(): Choice | null {
  try {
    const raw = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? "null");
    if (raw && raw.model === SHELL_MODEL) return { model: SHELL_MODEL, effort: "" };
    if (
      raw &&
      MODELS.some((m) => m.id === raw.model) &&
      EFFORTS.some((e) => e.id === raw.effort)
    ) {
      return { model: raw.model, effort: raw.effort };
    }
  } catch {
    // Valor corrompido: trata como se não houvesse escolha salva.
  }
  return null;
}

export function saveChoice(choice: Choice): void {
  localStorage.setItem(CHOICE_KEY, JSON.stringify(choice));
}
