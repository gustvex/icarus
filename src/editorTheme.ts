import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { PALETTE } from "./palette";

/** Cores do editor (CodeMirror) vindas da paleta do Icarus. */
const chrome = EditorView.theme(
  {
    "&": { color: PALETTE.text, backgroundColor: PALETTE.bg1 },
    ".cm-content": { caretColor: PALETTE.textStrong },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: PALETTE.textStrong },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection":
      { backgroundColor: PALETTE.selection },
    ".cm-gutters": {
      backgroundColor: PALETTE.bg1,
      color: PALETTE.textMuted,
      borderRight: `1px solid ${PALETTE.border}`,
    },
    ".cm-activeLine": { backgroundColor: `${PALETTE.bg2}80` },
    ".cm-activeLineGutter": { backgroundColor: `${PALETTE.bg2}80`, color: PALETTE.text },
  },
  { dark: true },
);

const highlight = HighlightStyle.define([
  {
    tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier],
    color: PALETTE.keyword,
  },
  { tag: [t.string, t.special(t.string), t.regexp], color: PALETTE.string },
  { tag: [t.number, t.bool, t.null, t.attributeName], color: PALETTE.number },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: PALETTE.function },
  { tag: [t.typeName, t.className, t.namespace, t.tagName], color: PALETTE.type },
  { tag: [t.comment, t.lineComment, t.blockComment, t.meta], color: PALETTE.comment, fontStyle: "italic" },
  { tag: t.invalid, color: PALETTE.error },
  { tag: [t.heading, t.strong], color: PALETTE.textStrong, fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.link, color: PALETTE.info, textDecoration: "underline" },
]);

/** Extensões de tema do editor: cores da paleta e realce de sintaxe. */
export const icarusEditor: Extension[] = [chrome, syntaxHighlighting(highlight)];
