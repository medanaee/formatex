import type { Range } from "@codemirror/state"
import { Decoration, Direction, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view"
import { frontMatterRange } from "./livePreview"
import { mathRegions } from "./mathRegions"

/**
 * In a right-to-left editor (forced, or a Persian line) the Latin markup between Persian words is reordered by the bidirectional
 * algorithm: the neutral characters at the edges of `<alert type="tip">` take the line's direction and end up on the wrong side. Those
 * pieces are marked as isolated left-to-right runs, so each reads as it is written: tags, `{...}` option blocks, inline code and equations.
 * The lines of the front matter, fenced code blocks, display math, and standalone tag/option lines are left-to-right; prose lines
 * follow their own first strong letter after stripping Markdown markers and inline markup so lines like ``- `Version`: نسخه`` stay RTL.
 */
const PATTERNS = [
  /<\/?[A-Za-z][\w-]*(?:"[^"\n]*"|'[^'\n]*'|[^<>"'\n])*>/g,
  /\{[^{}\n]*\}/g,
  /`[^`\n]+`/g,
]

// `bidiIsolate` tells the editor itself about the isolation: without it its idea of the visual order differs from the browser's,
// and a click or a drag in Persian text next to a run lands in the wrong place
const isolate = Decoration.mark({ class: "cm-ltr-run", bidiIsolate: Direction.LTR })
const ltrLine = Decoration.line({ attributes: { dir: "ltr" } })
const rtlLine = Decoration.line({ attributes: { dir: "rtl" } })

const LEADING_MD_RE = /^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|(?:\d+|[۰-۹]+)[.)]\s+|\|\s*)?/
const RTL_CHAR_RE = /[\p{Script=Arabic}\u200F\u061C]/u
const LTR_CHAR_RE = /[A-Za-z\u200E]/
const PURE_MARKUP_RE = /^\s*(?:<\/?[A-Za-z][\w-]*(?:"[^"\n]*"|'[^'\n]*'|[^<>"'\n])*>\s*|\{[^{}\n]*\}\s*|<!--[\s\S]*?-->\s*|[-*_]{3,}\s*|\$\$?\s*|%%\s*)$/

/** Detects the natural writing direction of a Markdown prose line after ignoring syntax markers and inline code/tags. */
export function detectMarkdownLineDir(rawLine: string, fallback: "rtl" | "ltr" = "ltr"): "rtl" | "ltr" {
  if (PURE_MARKUP_RE.test(rawLine)) return "ltr"
  const stripped = rawLine
    .replace(LEADING_MD_RE, "")
    .replace(/`[^`\n]+`/g, " ")
    .replace(/\$\$?[^$\n]+\$?\$|%%?[^%\n]+%?%/g, " ")
    .replace(/<\/?[A-Za-z][\w-]*(?:"[^"\n]*"|'[^'\n]*'|[^<>"'\n])*>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")

  for (const ch of stripped) {
    if (RTL_CHAR_RE.test(ch)) return "rtl"
    if (LTR_CHAR_RE.test(ch)) return "ltr"
  }
  for (const ch of rawLine) {
    if (RTL_CHAR_RE.test(ch)) return "rtl"
    if (LTR_CHAR_RE.test(ch)) return "ltr"
  }
  return fallback
}

function build(view: EditorView): DecorationSet {
  const out: Range<Decoration>[] = []
  const doc = view.state.doc
  const fullText = doc.toString()
  const front = frontMatterRange(fullText)
  const frontEnd = front ? front.end : -1
  const perLine = view.state.facet(EditorView.perLineTextDirection)

  if (front) {
    const frontEndLine = doc.lineAt(Math.min(frontEnd, doc.length)).number
    for (let n = 1; n <= frontEndLine; n++) out.push(ltrLine.range(doc.line(n).from))
  }

  const maxVisibleEnd = view.visibleRanges.reduce((m, r) => Math.max(m, r.to), 0)
  const maxVisibleLine = doc.lineAt(Math.min(maxVisibleEnd, doc.length)).number
  const frontLines = front ? doc.lineAt(Math.min(frontEnd, doc.length)).number : 0

  if (perLine) {
    let fence: { ch: string; count: number } | null = null
    let mathDelim: "$$" | "%%" | null = null
    let prevProseDir: "rtl" | "ltr" = RTL_CHAR_RE.test(fullText.slice(Math.max(0, frontEnd), Math.max(0, frontEnd) + 4000)) ? "rtl" : "ltr"

    for (let n = frontLines + 1; n <= maxVisibleLine; n++) {
      const line = doc.line(n)
      const text = line.text
      const trimmed = text.trim()

      const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(text)
      if (!mathDelim && fenceMatch) {
        const ch = fenceMatch[1][0]
        const count = fenceMatch[1].length
        if (!fence) {
          if (ch !== "`" || !text.slice(fenceMatch[0].length).includes("`")) fence = { ch, count }
          out.push(ltrLine.range(line.from))
          continue
        } else if (fence.ch === ch && count >= fence.count && text.slice(fenceMatch[0].length).trim() === "") {
          fence = null
          out.push(ltrLine.range(line.from))
          continue
        }
      }
      if (fence) {
        out.push(ltrLine.range(line.from))
        continue
      }

      if (trimmed === "$$" || trimmed === "%%") {
        mathDelim = mathDelim === trimmed ? null : mathDelim === null ? (trimmed as "$$" | "%%") : mathDelim
        out.push(ltrLine.range(line.from))
        continue
      }
      if (mathDelim) {
        out.push(ltrLine.range(line.from))
        continue
      }

      const detected = detectMarkdownLineDir(text, prevProseDir)
      if (!PURE_MARKUP_RE.test(text) && (RTL_CHAR_RE.test(text) || LTR_CHAR_RE.test(text))) {
        prevProseDir = detected
      }
      out.push((detected === "rtl" ? rtlLine : ltrLine).range(line.from))
    }
  }

  const maths = mathRegions(fullText).filter((region) => region.from > frontEnd)
  const insideMath = (from: number, to: number) => maths.some((region) => from >= region.from && to <= region.to)
  for (const { from, to } of view.visibleRanges) {
    const start = doc.lineAt(from).from
    const end = doc.lineAt(to).to
    const text = doc.sliceString(start, end)
    const taken: [number, number][] = []
    const overlaps = (from: number, to: number) => taken.some(([a, b]) => from < b && to > a)
    for (const pattern of PATTERNS) {
      pattern.lastIndex = 0
      for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
        const at = start + match.index
        const endAt = at + match[0].length
        // A `{1}` inside an equation belongs to the equation, not to an option block
        if (at > frontEnd && !insideMath(at, endAt)) {
          out.push(isolate.range(at, endAt))
          taken.push([at, endAt])
        }
      }
    }
    for (const region of maths) {
      const at = Math.max(region.from, start)
      const endAt = Math.min(region.to, end)
      if (endAt > at && !overlaps(at, endAt)) {
        out.push(isolate.range(at, endAt))
        taken.push([at, endAt])
      }
    }
  }
  return Decoration.set(out, true)
}

export const bidiIsolate = [
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = build(view)
      }
      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.startState.facet(EditorView.perLineTextDirection) !== update.state.facet(EditorView.perLineTextDirection)
        ) {
          this.decorations = build(update.view)
        }
      }
    },
    {
      decorations: (value) => value.decorations,
      provide: (plugin) => EditorView.bidiIsolatedRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
    }
  ),
  EditorView.baseTheme({ ".cm-ltr-run": { direction: "ltr", unicodeBidi: "isolate" } }),
]
