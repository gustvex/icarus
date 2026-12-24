import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import type { ThemeColors } from "./themes";

/** Extensões do editor (CodeMirror) com as cores do tema ativo. Recriadas quando o tema muda. */
export function editorExtensions(c: ThemeColors): Extension[] {
  const chrome = EditorView.theme(
    {
      "&": { color: c.text, backgroundColor: c.bg1 },
      ".cm-content": { caretColor: c.textStrong },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: c.textStrong },
      "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection":
        { backgroundColor: c.selection },
      ".cm-gutters": {
        backgroundColor: c.bg1,
        color: c.textMuted,
        borderRight: `1px solid ${c.border}`,
      },
      ".cm-activeLine": { backgroundColor: `${c.bg2}80` },
      ".cm-activeLineGutter": { backgroundColor: `${c.bg2}80`, color: c.text },
    },
    { dark: true },
  );

  const highlight = HighlightStyle.define([
    {
      tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier],
      color: c.keyword,
    },
    { tag: [t.string, t.special(t.string), t.regexp], color: c.string },
    { tag: [t.number, t.bool, t.null, t.attributeName], color: c.number },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: c.function },
    { tag: [t.typeName, t.className, t.namespace, t.tagName], color: c.type },
    { tag: [t.comment, t.lineComment, t.blockComment, t.meta], color: c.comment, fontStyle: "italic" },
    { tag: t.invalid, color: c.error },
    { tag: [t.heading, t.strong], color: c.textStrong, fontWeight: "600" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.link, color: c.info, textDecoration: "underline" },
  ]);

  return [chrome, syntaxHighlighting(highlight)];
}
