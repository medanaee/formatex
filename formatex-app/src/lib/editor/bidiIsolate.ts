import { Facet, StateEffect, type Range, type Text } from "@codemirror/state"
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
// A short English phrase in a right-to-left line is kept on one line too: broken over two, its halves land at opposite ends of the
// lines and a selection across the break cannot be drawn. The brackets and punctuation touching it stay on its line as well (they
// are outside the isolated run, so they still take the Persian direction around it)
const phrase = Decoration.mark({ class: "cm-ltr-run", bidiIsolate: Direction.LTR })
const unbroken = Decoration.mark({ class: "cm-ltr-phrase" })
// The punctuation glued to a phrase is isolated right-to-left: left outside, the editor's own bidi model gave a comma after an English
// phrase to the phrase's side, as a separate left-to-right piece placed out of order, while the browser puts it on the Persian side.
// The mismatch broke the highlight (and the cursor) of the whole phrase.
const gluedRun = Decoration.mark({ class: "cm-rtl-run", bidiIsolate: Direction.RTL })
/** Characters that stay glued to a phrase: an opening bracket or quote before it, and a closing one or punctuation after it. */
const GLUED_BEFORE = "([{«\"'"
const GLUED_AFTER = ")]}»\"'.,:;!?،؛؟"

/** English words joined by spaces (`Virtual Output Queuing`): punctuation at the ends stays outside, with the Persian text around it. */
const LATIN_PHRASE_RE = /[A-Za-z][A-Za-z0-9]*(?:[.'’_-][A-Za-z0-9]+)*(?:[ \t]+[A-Za-z0-9]+(?:[.'’_-][A-Za-z0-9]+)*)+/g
/**
 * Longer phrases are isolated but left to break: kept whole, a sentence would jump to the next line and leave a gap. A shorter one
 * is kept whole only while it fits in the line (`fits`, measured from the editor's width), so a narrow pane never scrolls sideways.
 * An `inline-block` box would do that by itself, but CodeMirror does not support text inside one.
 */
export const PHRASE_MAX = 40

/**
 * The direction the user forced for the whole editor, or null in automatic mode. A forced editor still reads every line's direction
 * (`perLineTextDirection`), because the front matter stays left-to-right inside it: with a single direction for the editor, the editor's
 * idea of the visual order of those lines differed from the browser's, and a click or a drag in them landed on the wrong letter.
 */
export const forcedDirection = Facet.define<"rtl" | "ltr", "rtl" | "ltr" | null>({ combine: (values) => values[0] ?? null })

/** A `{{ ... }}` or `{% ... %}` code region, and the Markdown inside its `[ ... ]` / `#[ ... ]` content blocks (the brackets excluded). */
export interface TemplateRegion {
  from: number
  to: number
  content: [number, number][]
  /** The code regions written inside the content blocks (a `{% %}` inside the Markdown of another). */
  inner: TemplateRegion[]
}

/** How far one region may reach, and how much text all the openers together may scan (an unclosed `{{` costs a scan to the limit). */
const TEMPLATE_SCAN_MAX = 100_000
const TEMPLATE_SCAN_BUDGET = 1_000_000

/** The code regions of a text. Brackets and strings are followed, so a `}}` inside a content block or a string does not end the region. */
export function templateRegions(text: string): TemplateRegion[] {
  const budget = { left: TEMPLATE_SCAN_BUDGET }
  return scanRegions(text, 0, text.length, budget)
}

function scanRegions(text: string, begin: number, finish: number, budget: { left: number }): TemplateRegion[] {
  const regions: TemplateRegion[] = []
  const open = /\{[{%]/g
  open.lastIndex = begin
  for (let start = open.exec(text); start && start.index + 2 <= finish && budget.left > 0; start = open.exec(text)) {
    const close = start[0] === "{{" ? "}}" : "%}"
    const limit = Math.min(finish, start.index + TEMPLATE_SCAN_MAX)
    const content: [number, number][] = []
    let depth = 0
    let contentStart = 0
    let j = start.index + 2
    for (; j < limit; j++) {
      const ch = text[j]
      if (depth === 0 && (ch === '"' || ch === "'")) {
        for (j++; j < limit && text[j] !== ch && text[j] !== String.fromCharCode(10); j++) if (text[j] === String.fromCharCode(92)) j++
      } else if (ch === "[") {
        if (depth++ === 0) contentStart = j + 1
      } else if (ch === "]" && depth > 0) {
        if (--depth === 0) content.push([contentStart, j])
      } else if (depth === 0 && text.startsWith(close, j)) {
        const inner = content.flatMap(([a, b]) => scanRegions(text, a, b, budget))
        regions.push({ from: start.index, to: j + 2, content, inner })
        open.lastIndex = j + 2
        break
      }
    }
    budget.left -= j - start.index
  }
  return regions
}

/** The lines that hold nothing but template code (the whole of a `{% ... %}` body line): they are left-to-right lines, like a code block. */
export function templateCodeLines(doc: Text, regions: TemplateRegion[]): Set<number> {
  const counts = new Map<number, number>()
  const mark = (from: number, to: number) => {
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
      const line = doc.line(n)
      const a = Math.max(from, line.from)
      const b = Math.min(to, line.to)
      if (b > a) counts.set(n, (counts.get(n) ?? 0) + doc.sliceString(a, b).replace(/\s/g, "").length)
    }
  }
  const walk = (region: TemplateRegion) => {
    let cursor = region.from
    for (const [a, b] of [...region.content, [region.to, region.to] as [number, number]]) {
      if (a > cursor) mark(cursor, a)
      cursor = b
    }
    region.inner.forEach(walk)
  }
  regions.forEach(walk)
  const lines = new Set<number>()
  for (const [n, count] of counts) if (count > 0 && count === doc.line(n).text.replace(/\s/g, "").length) lines.add(n)
  return lines
}

/** Whether a piece of text lies in the code of a template region (not in one of its content blocks, unless the code is written there). */
function inTemplateCode(regions: TemplateRegion[], at: number, endAt: number): boolean {
  return regions.some((region) => {
    if (at < region.from || endAt > region.to) return false
    const content = region.content.find(([x, y]) => at >= x && endAt <= y)
    return content ? inTemplateCode(region.inner, at, endAt) : true
  })
}

/**
 * Forced right to left with no line wrapping: every line, code and front matter included, takes the forced direction (a line that runs
 * on has one edge to start from). Off, code blocks, math and the front matter stay left to right inside a right-to-left editor.
 */
export const strictDirection = Facet.define<boolean, boolean>({ combine: (values) => values[0] ?? false })

/** Tells the plugin the width of a line changed, in characters: which phrases fit is decided again. */
const remeasured = StateEffect.define<number>()
/**
 * With line wrapping, the selection drawing finds the first and last character of a visual row by asking `posAtCoords` for the
 * editor's two outer edges (`wrappedLine` in `@codemirror/view`). On a right-to-left line that starts with a number or an English
 * word the right edge answers with the END of that left-to-right run (`3.` gives 1), so the highlight of the run came out empty or
 * short. Only those two edge probes are corrected, to the start of the line; clicks and drags keep the editor's own lookup.
 */
const edgeProbe = ViewPlugin.define((view) => {
  const original = view.posAtCoords.bind(view) as (coords: { x: number; y: number }, precise?: boolean) => number | null
  const patched = view as unknown as { posAtCoords: typeof original }
  patched.posAtCoords = (coords, precise) => {
    const pos = original(coords, precise)
    if (pos === null || Math.abs(coords.x - (view.dom.getBoundingClientRect().right - 1)) > 0.01) return pos
    const line = view.state.doc.lineAt(pos)
    if (pos === line.from || view.textDirectionAt(line.from) !== Direction.RTL) return pos
    const first = view.bidiSpans(line).find((span) => span.from <= 0 && span.to > 0)
    if (!first || first.level % 2 !== 0 || pos - line.from !== first.to) return pos
    const start = view.coordsAtPos(line.from, 1)
    return start && Math.abs((start.top + start.bottom) / 2 - coords.y) < (start.bottom - start.top) / 2 ? line.from : pos
  }
  return {
    destroy() {
      delete (patched as Partial<typeof patched>).posAtCoords
    },
  }
})

const ltrLine = Decoration.line({ attributes: { dir: "ltr" } })
const rtlLine = Decoration.line({ attributes: { dir: "rtl" } })

const LEADING_MD_RE = /^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|(?:\d+|[۰-۹]+)[.)]\s+|\|\s*)?/
const RTL_CHAR_RE = /[\p{Script=Arabic}\u200F\u061C]/u
const LTR_CHAR_RE = /[A-Za-z\u200E]/
const PURE_MARKUP_RE = /^\s*(?:<\/?[A-Za-z][\w-]*(?::[A-Za-z][\w-]*)?(?:"[^"\n]*"|'[^'\n]*'|[^<>"'\n])*>\s*|\{[^{}\n]*\}\s*|<!--[\s\S]*?-->\s*|[-*_]{3,}\s*|\$\$?\s*|%%\s*)$/

/** Detects the natural writing direction of a Markdown prose line after ignoring syntax markers and inline code/tags. */
export function detectMarkdownLineDir(rawLine: string, fallback: "rtl" | "ltr" = "ltr"): "rtl" | "ltr" {
  if (PURE_MARKUP_RE.test(rawLine)) return "ltr"
  const stripped = rawLine
    .replace(LEADING_MD_RE, "")
    .replace(/`[^`\n]+`/g, " ")
    .replace(/\$\$[^$\n]+\$\$|(?<!\$)\$(?!\$)[^$\n]+(?<!\$)\$(?!\$)|%%[^%\n]+%%|(?<!%)%(?!%)[^%\n]+(?<!%)%(?!%)/g, " ")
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

/** `fits`: how many characters a line holds; 0 while it is not measured yet (no phrase is kept whole then). */
export function build(view: EditorView, fits = 0): DecorationSet {
  const out: Range<Decoration>[] = []
  const doc = view.state.doc
  const fullText = doc.toString()
  const front = frontMatterRange(fullText)
  const frontEnd = front ? front.end : -1
  const templates = templateRegions(fullText).filter((region) => region.from > frontEnd)
  // Lines of nothing but template code read left to right and start at the left, like a code block (but not when forced right to left with no wrapping)
  const codeLines = templateCodeLines(doc, templates)
  const forced = view.state.facet(forcedDirection)
  const strict = view.state.facet(strictDirection)
  // Forced: every line has the forced direction, except the lines marked left-to-right below (front matter, code blocks, math)
  const perLine = view.state.facet(EditorView.perLineTextDirection) && !forced
  // The lines that read right to left: the English phrases in them are isolated (below)
  const rtlLines = new Set<number>()
  const allRtl = forced ? forced === "rtl" : !perLine && view.textDirection === Direction.RTL

  if (front && !strict) {
    const frontEndLine = doc.lineAt(Math.min(frontEnd, doc.length)).number
    for (let n = 1; n <= frontEndLine; n++) out.push(ltrLine.range(doc.line(n).from))
  }

  const maxVisibleEnd = view.visibleRanges.reduce((m, r) => Math.max(m, r.to), 0)
  const maxVisibleLine = doc.lineAt(Math.min(maxVisibleEnd, doc.length)).number
  const frontLines = front ? doc.lineAt(Math.min(frontEnd, doc.length)).number : 0

  // Automatic: every line is detected. Forced right-to-left: only code blocks and math stay left to right.
  if (perLine || (forced === "rtl" && !strict)) {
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

      if (codeLines.has(n)) {
        out.push(ltrLine.range(line.from))
        continue
      }
      if (!perLine) continue
      const detected = detectMarkdownLineDir(text, prevProseDir)
      if (!PURE_MARKUP_RE.test(text) && (RTL_CHAR_RE.test(text) || LTR_CHAR_RE.test(text))) {
        prevProseDir = detected
      }
      if (detected === "rtl") rtlLines.add(n)
      out.push((detected === "rtl" ? rtlLine : ltrLine).range(line.from))
    }
  }

  const maths = mathRegions(fullText).filter((region) => region.closed && region.from > frontEnd)
  // The lines that read left to right: a content block's right-to-left run is not put over them (tags, code, math)
  const ltrLines = new Set(out.filter((range) => range.value === ltrLine).map((range) => doc.lineAt(range.from).number))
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
        // The template code is isolated as a whole below: an option block or inline code in its code is not isolated again (those in its content blocks are) (nested isolates over
        // the same text hung the browser)
        const insideTemplate = inTemplateCode(templates, at, endAt)
        if (at > frontEnd && !insideMath(at, endAt) && !insideTemplate) {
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
    // Template code (`{{ }}`, `{% %}`) reads left to right as a whole; the Markdown in its `[ ]` blocks follows the editor:
    // right to left when forced so, by its first letter in automatic mode
    const pieces = (from: number, to: number, add: (a: number, b: number) => void) => {
      for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
        const line = doc.line(n)
        const a = Math.max(from, line.from)
        const b = Math.min(to, line.to)
        if (b > a) add(a, b)
      }
    }
    // Every piece is a sibling, none inside another (isolates nested over each other hung the browser): the code between the content
    // blocks is a left-to-right run per line piece; the Markdown of a content block, minus the code written inside it, follows the editor
    const emit = (region: TemplateRegion) => {
      let cursor = region.from
      for (const [a, b] of [...region.content, [region.to, region.to] as [number, number]]) {
        if (a > cursor && !overlaps(cursor, a)) {
          pieces(cursor, a, (x, y) => {
            // The indentation stays outside the run: in a right-to-left line it is the start of the line, at the right
            x += /^\s*/.exec(doc.sliceString(x, y))![0].length
            if (y <= x) return
            out.push(isolate.range(x, y))
            taken.push([x, y])
          })
        }
        cursor = b
      }
      for (const [a, b] of region.content) {
        const rtl = forced ? forced === "rtl" : detectMarkdownLineDir(doc.sliceString(a, b), "ltr") === "rtl"
        let at = a
        for (const nested of [...region.inner.filter((r) => r.from >= a && r.to <= b), { from: b, to: b } as TemplateRegion]) {
          if (rtl && nested.from > at) pieces(at, nested.from, (x, y) => !ltrLines.has(doc.lineAt(x).number) && out.push(gluedRun.range(x, y)))
          at = nested.to
        }
      }
      region.inner.forEach(emit)
    }
    for (const region of templates) {
      if (region.to <= start || region.from >= end || region.from <= frontEnd || insideMath(region.from, region.to)) continue
      emit(region)
    }
    LATIN_PHRASE_RE.lastIndex = 0
    for (let match = LATIN_PHRASE_RE.exec(text); match; match = LATIN_PHRASE_RE.exec(text)) {
      const at = start + match.index
      const endAt = at + match[0].length
      if (at <= frontEnd || match[0].length > PHRASE_MAX || overlaps(at, endAt) || insideMath(at, endAt)) continue
      if (!allRtl && !rtlLines.has(doc.lineAt(at).number)) continue
      out.push(phrase.range(at, endAt))
      taken.push([at, endAt])
      let from = at
      let to = endAt
      while (from > start && GLUED_BEFORE.includes(doc.sliceString(from - 1, from))) from--
      while (to < end && GLUED_AFTER.includes(doc.sliceString(to, to + 1))) to++
      if (from < at || to > endAt) out.push(gluedRun.range(from, to))
      if (to - from <= fits) out.push(unbroken.range(from, to))
    }
  }
  // Two isolates over exactly the same text (a `{% ... %}` is both an option block and template code) must not both be given to
  // the editor: its bidi code loops on them
  const seen = new Set<string>()
  const unique = out.filter((range) => {
    if (range.value.spec.bidiIsolate === undefined) return true
    const key = `${range.from}:${range.to}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return Decoration.set(unique, true)
}

export const bidiIsolate = [
  edgeProbe,
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      /** How many characters a line holds, from the last measure. */
      fits = 0
      view: EditorView
      // A wider or narrower pane changes no line height, so CodeMirror reports no change of geometry: the width is watched here. The
      // scroller is watched, not the text: a phrase kept whole would hold the text as wide as it is
      resize: ResizeObserver | null
      constructor(view: EditorView) {
        this.view = view
        this.decorations = build(view)
        this.measure()
        this.resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.measure())
        this.resize?.observe(view.scrollDOM)
      }
      destroy() {
        this.resize?.disconnect()
      }
      update(update: ViewUpdate) {
        const measured = update.transactions.flatMap((tr) => tr.effects).find((effect) => effect.is(remeasured))
        if (measured) this.fits = measured.value
        if (
          measured ||
          update.docChanged ||
          update.viewportChanged ||
          update.startState.facet(EditorView.perLineTextDirection) !== update.state.facet(EditorView.perLineTextDirection) ||
          update.startState.facet(forcedDirection) !== update.state.facet(forcedDirection) ||
          update.startState.facet(strictDirection) !== update.state.facet(strictDirection)
        ) {
          this.decorations = build(update.view, this.fits)
        }
        if (update.geometryChanged) this.measure()
      }
      /** Reads the width of a line (in the measure phase, where the layout may be read); a new width rebuilds the decorations. */
      measure() {
        this.view.requestMeasure({
          key: this,
          read: (view) => {
            // The room a line has: the scroller, less the gutters and the paddings of the text and of a line
            const line = view.contentDOM.querySelector<HTMLElement>(".cm-line")
            if (!line) return 0
            const padding = (element: Element) => {
              const style = getComputedStyle(element)
              return parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
            }
            const gutters = view.dom.querySelector(".cm-gutters")?.getBoundingClientRect().width ?? 0
            const width = view.scrollDOM.clientWidth - gutters - padding(view.contentDOM) - padding(line)
            // One character to spare: a Persian letter or a bold run is a little wider than the measured one
            return Math.max(0, Math.floor(width / view.defaultCharacterWidth) - 1)
          },
          write: (fits, view) => {
            // Dispatching is not allowed while the view updates: right after it
            if (fits !== this.fits) queueMicrotask(() => view.dispatch({ effects: remeasured.of(fits) }))
          },
        })
      }
    },
    {
      decorations: (value) => value.decorations,
      provide: (plugin) => EditorView.bidiIsolatedRanges.of((view) => view.plugin(plugin)?.decorations ?? Decoration.none),
    }
  ),
  EditorView.baseTheme({ ".cm-ltr-run": { direction: "ltr", unicodeBidi: "isolate" }, ".cm-rtl-run": { direction: "rtl", unicodeBidi: "isolate" }, ".cm-ltr-phrase": { whiteSpace: "nowrap" } }),
]
