// Fonte única dos atalhos: o teclado (App.tsx), as dicas dos botões e a lista de comandos
// usam estes mesmos valores, para que nada mostre um atalho que não funciona.

export const SHORTCUTS = {
  save: "Cmd+S",
  newTerminal: "Ctrl+`",
  palette: "Cmd+Shift+P",
} as const;

export type ShortcutId = keyof typeof SHORTCUTS;

/** Mostra o atalho com os símbolos do Mac: Cmd+Shift+P vira ⌘⇧P. */
export function rotuloAtalho(s: string): string {
  return s.replace("Cmd+Shift+", "⌘⇧").replace("Cmd+", "⌘");
}

/** Confere se o evento de teclado é o atalho pedido (Cmd no Mac, Ctrl nas outras plataformas). */
export function isShortcut(e: KeyboardEvent, id: ShortcutId): boolean {
  const key = e.key.toLowerCase();
  switch (id) {
    case "save":
      return (e.metaKey || e.ctrlKey) && key === "s";
    case "newTerminal":
      return e.ctrlKey && !e.metaKey && !e.altKey && e.code === "Backquote";
    case "palette":
      return (e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && key === "p";
  }
}

export type CommandId =
  | "openFolder"
  | "save"
  | "newTerminal"
  | "newTerminalChoice"
  | "viewTerminals"
  | "panelGit"
  | "focusPrs"
  | "viewEditor"
  | "viewGraph"
  | "panelClaude"
  | "settings"
  | "themes"
  | "palette";

export type Command = { id: CommandId; label: string; shortcut?: string };
export type CommandGroup = { group: string; items: Command[] };

/** Lista de comandos, organizada por grupo. Cada id tem um efeito em App.tsx (runCommand). */
export const COMMAND_GROUPS: CommandGroup[] = [
  {
    group: "Arquivo",
    items: [
      { id: "openFolder", label: "Abrir pasta" },
      { id: "save", label: "Salvar arquivo aberto", shortcut: SHORTCUTS.save },
      { id: "newTerminal", label: "Novo terminal", shortcut: SHORTCUTS.newTerminal },
      { id: "newTerminalChoice", label: "Novo terminal com outra escolha..." },
    ],
  },
  {
    group: "Git",
    items: [{ id: "panelGit", label: "Abrir painel Git" }],
  },
  {
    group: "Pull requests",
    items: [{ id: "focusPrs", label: "Ir para Pull requests" }],
  },
  {
    group: "Exibir",
    items: [
      { id: "viewEditor", label: "Mostrar editor" },
      { id: "viewGraph", label: "Mostrar grafo" },
      { id: "viewTerminals", label: "Mostrar terminais" },
      { id: "panelClaude", label: "Abrir painel Claude" },
      { id: "themes", label: "Temas..." },
      { id: "settings", label: "Ajustes de perguntas ao abrir terminal" },
    ],
  },
];

/** Texto da dica de um botão: nome e, quando existir, o atalho. */
export function tooltip(label: string, shortcut?: string): string {
  return shortcut ? `${label} · ${shortcut}` : label;
}
