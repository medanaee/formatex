import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { EditorView } from "@codemirror/view"
import { tags as t } from "@lezer/highlight"

/**
 * The editor's look. Every color is a CSS variable of the app (`index.css`), so light / dark follow the theme with no
 * reconfiguration. Compact: small monospace text, thin gutter, no borders.
 */
/** A size in px that follows the editor zoom, like the text does. */
const zoomed = (px: number) => `calc(${px}px * var(--editor-zoom, 1))`
const zoomedBox = (width: number, height = width) => ({ width: zoomed(width), height: zoomed(height) })

export const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    // Its panels have z-index 300: kept inside the editor, so menus and popovers (80) open over them
    isolation: "isolate",
    color: "var(--foreground)",
    backgroundColor: "var(--background)",
    // The code zoom (View menu, Ctrl + plus / minus) is a number on the editor's element
    fontSize: "calc(13px * var(--editor-zoom, 1))",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "ui-monospace, 'Cascadia Mono', Menlo, Consolas, 'Vazir Code', monospace", lineHeight: "1.65", overflow: "auto", overflowAnchor: "none" },
  ".cm-content": { caretColor: "var(--foreground)", padding: "8px 0" },
  ".cm-line": { padding: "0 12px" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--muted) 55%, transparent)" },
  ".cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in oklab, var(--primary) 22%, transparent)",
  },
  ".cm-gutters": { backgroundColor: "var(--background)", color: "var(--muted-foreground)", border: "none" },
  // The numbers are quiet; the fold markers are not (they are for clicking)
  ".cm-lineNumbers": { opacity: "0.7" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--foreground)" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 10px", minWidth: "28px", fontSize: "calc(11px * var(--editor-zoom, 1))" },
  ".cm-placeholder": { color: "var(--muted-foreground)" },

  // Icons and their buttons grow with the zoom (their SVG sizes are attributes, which a rule here overrides)
  ".cm-fold-marker svg": zoomedBox(14),
  ".cm-lp-chip svg, .cm-lp-gear svg, .cm-override-mark svg": zoomedBox(13),
  ".cm-lp-table-tool svg": zoomedBox(15),
  ".cm-sticky-icon svg": zoomedBox(13),

  // Folding: a chevron beside a line that can fold (down: shown, toward the end: folded), and the mark left where lines are hidden
  ".cm-foldGutter .cm-gutterElement": { display: "flex", alignItems: "center", justifyContent: "center", padding: "0 3px", minWidth: zoomed(18), cursor: "pointer" },
  ".cm-fold-marker": { display: "inline-flex", color: "var(--muted-foreground)", opacity: "0.55", transition: "opacity 120ms, color 120ms, transform 120ms" },
  ".cm-fold-open": { transform: "rotate(90deg)" },
  ".cm-fold-closed": { color: "var(--primary)", opacity: "1" },
  ".cm-foldGutter:dir(rtl) .cm-fold-closed": { transform: "scaleX(-1)" },
  ".cm-foldGutter .cm-gutterElement:hover .cm-fold-marker, .cm-gutters:hover .cm-fold-open": { opacity: "1", color: "var(--foreground)" },
  // {{ name }} prints, {% ... %} / {{ a ? b : c }} compute; inside an attribute value both get a soft background so they show in a long tag
  ".cm-var, .cm-var *": { color: "var(--syntax-var) !important", fontStyle: "normal !important" },
  ".cm-cond, .cm-cond *": { color: "var(--syntax-cond) !important", fontStyle: "normal !important" },
  // Equations, LaTeX and Typst: commands, calls, symbols, letters, numbers, strings, operators
  ".cm-math-cmd, .cm-math-sym": { color: "var(--syntax-tag) !important" },
  ".cm-math-fn": { color: "var(--syntax-heading) !important" },
  ".cm-math-var": { color: "var(--syntax-var) !important" },
  ".cm-math-num": { color: "var(--syntax-number) !important" },
  ".cm-math-str": { color: "var(--syntax-string) !important" },
  ".cm-math-op, .cm-math-delim": { color: "var(--syntax-mark) !important" },
  ".cm-math-comment": { color: "var(--syntax-comment) !important", fontStyle: "italic" },
  ".cm-page, .cm-page *": { color: "var(--syntax-page) !important", fontWeight: "600" },
  ".cm-var-attr": { backgroundColor: "color-mix(in oklab, var(--syntax-var) 12%, transparent)", borderRadius: "4px" },
  ".cm-cond-attr": { backgroundColor: "color-mix(in oklab, var(--syntax-cond) 14%, transparent)", borderRadius: "4px", boxShadow: "0 0 0 1px color-mix(in oklab, var(--syntax-cond) 35%, transparent)" },
  ".cm-foldPlaceholder": {
    display: "inline-block",
    margin: "0 4px",
    padding: "0 7px",
    lineHeight: "1.3",
    fontSize: "11px",
    border: "1px solid var(--border)",
    borderRadius: "5px",
    backgroundColor: "color-mix(in oklab, var(--muted) 70%, transparent)",
    color: "var(--muted-foreground)",
    cursor: "pointer",
  },
  ".cm-foldPlaceholder:hover": { color: "var(--foreground)", borderColor: "var(--ring)" },
  ".cm-matchingBracket": { backgroundColor: "color-mix(in oklab, var(--primary) 18%, transparent)" },

  "& .cm-tooltip": {
    border: "1px solid var(--border)",
    backgroundColor: "color-mix(in oklab, var(--popover) 78%, transparent)",
    backdropFilter: "blur(20px) saturate(1.5)",
    WebkitBackdropFilter: "blur(20px) saturate(1.5)",
    color: "var(--popover-foreground)",
    borderRadius: "10px",
    overflow: "hidden",
    boxShadow: "0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent), 0 8px 24px rgba(0, 0, 0, 0.22)",
    zIndex: "500",
  },
  "& .cm-tooltip.cm-tooltip-autocomplete": {
    border: "none",
    backgroundColor: "transparent",
    backdropFilter: "none",
    WebkitBackdropFilter: "none",
    boxShadow: "none",
    overflow: "visible",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "inherit",
    maxHeight: "16em",
    padding: "4px",
    border: "1px solid var(--border)",
    borderRadius: "10px",
    backgroundColor: "color-mix(in oklab, var(--popover) 78%, transparent)",
    backdropFilter: "blur(20px) saturate(1.5)",
    WebkitBackdropFilter: "blur(20px) saturate(1.5)",
    boxShadow: "0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent), 0 8px 24px rgba(0, 0, 0, 0.22)",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": { padding: "4px 8px", borderRadius: "6px", lineHeight: "1.4", display: "flex", alignItems: "baseline", gap: "6px" },
  "& .cm-tooltip-autocomplete ul li[aria-selected]": {
    backgroundColor: "var(--accent)",
    color: "var(--accent-foreground)",
  },
  ".cm-completionLabel": { fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: "12.5px" },
  ".cm-completionDetail": { marginInlineStart: "auto", fontStyle: "normal", color: "var(--muted-foreground)", fontSize: "11px" },
  // A Typst symbol: the rendered glyph in front of the name
  ".cm-completion-symbol": { alignItems: "center", direction: "ltr" },
  ".cm-symbol-preview": {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flex: "none",
    minWidth: "1.5em",
    marginInlineEnd: "6px",
    color: "#fff",
    direction: "ltr",
    unicodeBidi: "isolate",
  },
  ".cm-symbol-preview .typlet": { fontSize: "16px", color: "#fff" },
  "& .cm-tooltip.cm-completionInfo": {
    padding: "8px 10px",
    maxWidth: "260px",
    marginInline: "6px",
    border: "1px solid var(--border)",
    borderRadius: "10px",
    backgroundColor: "color-mix(in oklab, var(--popover) 78%, transparent)",
    backdropFilter: "blur(20px) saturate(1.5)",
    WebkitBackdropFilter: "blur(20px) saturate(1.5)",
    boxShadow: "0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent), 0 8px 24px rgba(0, 0, 0, 0.22)",
    fontFamily: "Inter, Vazirmatn, system-ui, sans-serif",
    fontSize: "12px",
    lineHeight: "1.5",
    whiteSpace: "pre-wrap",
  },
  ".cm-completionIcon": { display: "none" },

  // Search panel (Ctrl+F): the app's compact inputs and buttons instead of the browser's
  ".cm-panels": { backgroundColor: "var(--popover)", color: "var(--popover-foreground)", borderTop: "1px solid var(--border)", fontFamily: "Inter, Vazirmatn, system-ui, sans-serif" },
  ".cm-panels-top": { borderBottom: "1px solid var(--border)", borderTop: "none" },
  ".cm-panel.cm-search": { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px", padding: "6px 30px 6px 8px", fontSize: "12px", position: "relative" },
  ".cm-panel.cm-search br": { display: "none" },
  ".cm-panel.cm-search input.cm-textfield": {
    height: "28px",
    width: "11rem",
    margin: "0",
    padding: "0 8px",
    border: "1px solid var(--input)",
    borderRadius: "8px",
    backgroundColor: "transparent",
    color: "var(--foreground)",
    fontSize: "12px",
    outline: "none",
  },
  ".cm-panel.cm-search input.cm-textfield:focus": { borderColor: "var(--ring)", boxShadow: "0 0 0 3px color-mix(in oklab, var(--ring) 40%, transparent)" },
  ".cm-panel.cm-search button.cm-button": {
    height: "28px",
    margin: "0",
    padding: "0 10px",
    border: "1px solid var(--border)",
    borderRadius: "8px",
    backgroundImage: "none",
    backgroundColor: "var(--background)",
    color: "var(--foreground)",
    fontSize: "12px",
    cursor: "pointer",
  },
  ".cm-panel.cm-search button.cm-button:hover": { backgroundColor: "var(--muted)" },
  ".cm-panel.cm-search label": { display: "inline-flex", alignItems: "center", gap: "4px", margin: "0 4px", color: "var(--muted-foreground)", fontSize: "11px", cursor: "pointer" },
  ".cm-panel.cm-search input[type=checkbox]": {
    appearance: "none",
    width: "14px",
    height: "14px",
    margin: "0",
    border: "1px solid var(--input)",
    borderRadius: "4px",
    backgroundColor: "transparent",
    cursor: "pointer",
  },
  ".cm-panel.cm-search input[type=checkbox]:checked": {
    backgroundColor: "var(--primary)",
    borderColor: "var(--primary)",
    backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3.5 8.5l3 3 6-7'/%3E%3C/svg%3E\")",
    backgroundSize: "100%",
  },
  ".cm-panel.cm-search button[name=close]": {
    position: "absolute",
    top: "6px",
    right: "6px",
    width: "28px",
    padding: "0",
    border: "none",
    backgroundColor: "transparent",
    color: "var(--muted-foreground)",
    fontSize: "16px",
  },
  ".cm-panel.cm-search button[name=close]:hover": { backgroundColor: "var(--muted)", color: "var(--foreground)" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in oklab, var(--primary) 25%, transparent)" },
  // The match find is on now: solid blue with its text in the page's color (dark on light blue in dark mode, white on blue in
  // light mode), so it reads at a glance; the colors of the syntax inside it give way too
  ".cm-searchMatch.cm-searchMatch-selected": {
    backgroundColor: "var(--info)",
    outline: "1px solid var(--info)",
    borderRadius: "2px",
  },
  ".cm-searchMatch.cm-searchMatch-selected, .cm-searchMatch.cm-searchMatch-selected *": { color: "var(--background) !important" },
})

const highlightStyle = HighlightStyle.define([
  { tag: t.heading, color: "var(--syntax-heading)", fontWeight: "600" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: [t.link, t.url], color: "var(--syntax-link)" },
  { tag: t.monospace, color: "var(--syntax-string)" },
  { tag: t.quote, color: "var(--syntax-comment)" },
  { tag: [t.processingInstruction, t.contentSeparator, t.meta], color: "var(--syntax-mark)" },
  // HTML-like tags of the engine, inside Markdown
  { tag: [t.tagName, t.angleBracket], color: "var(--syntax-tag)" },
  { tag: t.attributeName, color: "var(--syntax-attr)" },
  { tag: [t.attributeValue, t.string], color: "var(--syntax-string)" },
  // TOML and other plain config
  { tag: [t.propertyName, t.definition(t.propertyName)], color: "var(--syntax-attr)" },
  { tag: [t.number, t.bool, t.atom], color: "var(--syntax-number)" },
  { tag: t.keyword, color: "var(--syntax-heading)" },
  { tag: t.comment, color: "var(--syntax-comment)", fontStyle: "italic" },
])

export const editorHighlighting = syntaxHighlighting(highlightStyle)
