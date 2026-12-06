import { listStarts } from "./listSplit"
import { ensureSyntaxTree } from "@codemirror/language"
import { Facet, StateField, type EditorState, type Range } from "@codemirror/state"
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view"
import katex from "katex"
import { renderToString } from "typlet"
import "typlet/fonts/typlet.css"
import { maskCode } from "./completion"
import { mathRegions } from "./mathRegions"
import { parseTable } from "./markdownTable"
import type { Schema } from "./schema"
import { EditableTableWidget, tableEditorTheme, type TableWidgetHooks } from "./tableEditor"
import { gearSvg, tagIconSvg } from "./tagIcons"
import { expandBare, parseOpenTag, parseOptions, type Attrs } from "./tagSyntax"

/**
 * The visual editor: Obsidian-style *live preview*. The file stays plain text (Markdown with the engine's tags); this layer only
 * decorates it. A line you are not on is drawn like the result (headings sized, `**bold**` without the stars, math typeset by
 * KaTeX, tables as tables, tags as chips and tinted blocks); the line the cursor is on shows its source. A gear on a tag, a
 * heading or a table opens the settings popover (`OptionsPopover`), built from the engine's schema.
 * LaTeX (`$`, `$$`) is drawn with KaTeX; Typst math (`%`, `%%`) is drawn with Typlet.
 */

export type ConfigureRequest =
  | {
      kind: "tag"
      name: string
      from: number
      to: number
      attrs: Attrs
      selfClosing: boolean
      /** The tag is not written yet: the range of text (a fenced code block) its opening and closing tags go around. */
      wrap?: { from: number; to: number }
      anchor: DOMRect
    }
  | {
      kind: "option"
      option: "heading" | "table" | "list" | "equation"
      /** The `{...}` text (a heading) or line (a table, a list) to replace; with `missing`, where to insert one. */
      from: number
      to: number
      missing: boolean
      attrs: Attrs
      anchor: DOMRect
    }

/** The schema of the tags, read when the decorations are built (so a new component's tags are recognized). */
export const liveSchema = Facet.define<() => Schema, () => Schema>({ combine: (values) => values[0] ?? (() => ({ tags: {}, options: {} }) as unknown as Schema) })
/** What the front matter's settings panel is given. */
export interface FrontMatterProps {
  /** The front matter without its `---` lines. */
  text: string
  onChange: (next: string) => void
  /** Show the front matter's source: the panel gives way to the text. */
  onSource: () => void
}

/**
 * Draws the settings panel of the front matter into an element. The editor's library knows nothing about React: the application gives
 * it this (see `frontMatterMount.tsx`). `update` is called when the text changed, with the same element. `mount` leaves a function
 * `element.__unmount` that takes the panel away again.
 */
export interface FrontMatterMount {
  mount: (element: HTMLElement, props: FrontMatterProps) => void
  update: (element: HTMLElement, props: FrontMatterProps) => void
}

export const liveFrontMatter = Facet.define<FrontMatterMount, FrontMatterMount | null>({ combine: (values) => values[0] ?? null })

/** Where the front matter's text lies: between its `---` lines, without the line breaks next to them; `null` when there is none. */
export function frontMatterRange(text: string): { from: number; to: number; end: number } | null {
  const front = /^---[ \t]*\r?\n/.exec(text)
  if (!front) return null
  const rest = text.slice(front[0].length)
  const close = /^---[ \t]*(?=\r?\n|$)/m.exec(rest)
  if (!close) return null
  const from = front[0].length
  const closeStart = from + close.index
  let to = closeStart > from ? closeStart - 1 : from
  if (to > from && text[to - 1] === "\r") to--
  return { from, to, end: closeStart + close[0].length }
}

/** Called when a gear is clicked. */
export const liveConfigure = Facet.define<(request: ConfigureRequest) => void, (request: ConfigureRequest) => void>({ combine: (values) => values[0] ?? (() => {}) })

// ----- widgets -----

function button(view: EditorView, label: string, onClick: (rect: DOMRect) => void): HTMLButtonElement {
  const el = document.createElement("button")
  el.type = "button"
  el.className = "cm-lp-gear"
  el.setAttribute("aria-label", label)
  el.innerHTML = gearSvg(13)
  // The editor keeps its selection: the button only opens the popover
  el.addEventListener("mousedown", (event) => event.preventDefault())
  el.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    onClick(el.getBoundingClientRect())
  })
  void view
  return el
}

const placeCursor = (view: EditorView, dom: HTMLElement) => {
  view.dispatch({ selection: { anchor: view.posAtDOM(dom) } })
  view.focus()
}

class ChipWidget extends WidgetType {
    readonly name: string
  readonly raw: string
  readonly attrs: Attrs
  readonly selfClosing: boolean
  constructor(name: string, raw: string, attrs: Attrs, selfClosing: boolean) {
    super()
    this.name = name
    this.raw = raw
    this.attrs = attrs
    this.selfClosing = selfClosing
  }
  eq(other: ChipWidget) {
    return other.raw === this.raw && other.name === this.name
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span")
    el.className = "cm-lp-chip"
    const summary = this.attrs
      .slice(0, 2)
      .map(([key, value]) => (key === "type" ? value : `${key}=${value}`))
      .join(" · ")
    el.innerHTML = `${tagIconSvg(this.name, 13)}<span class="cm-lp-chip-name"></span><span class="cm-lp-chip-attrs"></span>`
    el.querySelector(".cm-lp-chip-name")!.textContent = this.name
    el.querySelector(".cm-lp-chip-attrs")!.textContent = summary
    el.addEventListener("click", () => placeCursor(view, el))
    el.append(
      button(view, this.name, (anchor) => {
        const from = view.posAtDOM(el)
        view.state.facet(liveConfigure)({ kind: "tag", name: this.name, from, to: from + this.raw.length, attrs: this.attrs, selfClosing: this.selfClosing, anchor })
      })
    )
    return el
  }
  ignoreEvent() {
    return true
  }
}

/**
 * The `{...}` of a heading, or the `{...}` line above a list, drawn as a chip with a gear; when there is none, just a gear (at the
 * end of the heading's line, or of the list's first line) that shows on hover.
 */
class OptionsWidget extends WidgetType {
  readonly option: "heading" | "list" | "equation"
  readonly raw: string
  readonly attrs: Attrs
  constructor(option: "heading" | "list" | "equation", raw: string, attrs: Attrs) {
    super()
    this.option = option
    this.raw = raw
    this.attrs = attrs
  }
  eq(other: OptionsWidget) {
    return other.raw === this.raw && other.option === this.option
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span")
    el.className = this.raw ? "cm-lp-opts" : "cm-lp-opts cm-lp-opts-empty"
    if (this.raw) {
      const text = document.createElement("span")
      text.className = "cm-lp-chip-attrs"
      text.textContent = this.attrs.map(([key, value]) => (key === "id" ? `#${value}` : key)).join(" ")
      el.append(text)
    }
    el.append(
      button(view, this.option, (anchor) => {
        const at = view.posAtDOM(el)
        // A list without options has its gear on its first line; the new `{...}` line goes above that line
        const from = this.option === "list" && !this.raw ? view.state.doc.lineAt(at).from : at
        view.state.facet(liveConfigure)({ kind: "option", option: this.option, from, to: from + this.raw.length, missing: !this.raw, attrs: this.attrs, anchor })
      })
    )
    return el
  }
  ignoreEvent() {
    return true
  }
}

/** A gear at the end of the first line of a fenced code block that has no <code> tag around it. */
class CodeOptionsWidget extends WidgetType {
  readonly length: number
  constructor(length: number) {
    super()
    this.length = length
  }
  eq(other: CodeOptionsWidget) {
    return other.length === this.length
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span")
    el.className = "cm-lp-opts cm-lp-opts-empty"
    el.append(
      button(view, "code", (anchor) => {
        const from = view.state.doc.lineAt(view.posAtDOM(el)).from
        view.state.facet(liveConfigure)({ kind: "tag", name: "code", from, to: from, attrs: [], selfClosing: false, wrap: { from, to: from + this.length }, anchor })
      })
    )
    return el
  }
  ignoreEvent() {
    return true
  }
}

/** A gear at the end of the first line of a paragraph that has no `<p>` around it: it wraps the paragraph in one on the first change. */
class ParagraphOptionsWidget extends WidgetType {
  readonly offset: number
  readonly length: number
  constructor(offset: number, length: number) {
    super()
    this.offset = offset
    this.length = length
  }
  eq(other: ParagraphOptionsWidget) {
    return other.offset === this.offset && other.length === this.length
  }
  toDOM(view: EditorView) {
    const el = document.createElement("span")
    el.className = "cm-lp-opts cm-lp-opts-hover"
    el.append(
      button(view, "p", (anchor) => {
        const lineStart = view.state.doc.lineAt(view.posAtDOM(el)).from
        const from = lineStart + this.offset
        view.state.facet(liveConfigure)({ kind: "tag", name: "p", from, to: from, attrs: [], selfClosing: false, wrap: { from, to: from + this.length }, anchor })
      }),
    )
    return el
  }
  ignoreEvent() {
    return true
  }
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** Bold, italic, code and math inside a table cell. */
function cellHtml(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\$([^$\n]+)\$/g, (_, tex: string) => {
      try {
        return katex.renderToString(tex.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), { throwOnError: false })
      } catch {
        return `$${tex}$`
      }
    })
    .replace(/(?<![\p{L}\p{N}\\])%(?![\s%])([^\n%]*?)(?<![\s\\])%/gu, (_, src: string) => {
      try {
        return renderToString(src.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">"), { throwOnError: false, strict: "ignore" })
      } catch {
        return `%${src}%`
      }
    })
}

/** What the editable table needs from this file: the typeset cell, the options gear and the way to the source. */
const tableHooks: TableWidgetHooks = {
  render: (text) => cellHtml(text),
  gear: (view, wrap) => {
    const gear = button(view, "table", (anchor) => {
      // The `{...}` line above the table is looked up now: it may have changed since the table was drawn
      const from = view.posAtDOM(wrap)
      const line = view.state.doc.lineAt(from)
      const found = line.from === from ? /^\s*\{([^{}]*)\}\s*$/.exec(line.text) : null
      view.state.facet(liveConfigure)({
        kind: "option",
        option: "table",
        from,
        to: from + (found ? line.length : 0),
        missing: !found,
        attrs: found ? parseOptions(found[1]) : [],
        anchor,
      })
    })
    gear.classList.add("cm-lp-table-gear")
    return gear
  },
  source: (view, wrap) => placeCursor(view, wrap),
}

interface EquationOptions {
  /** After the closing `$$`: where the `{...}` is, or would go. */
  from: number
  /** The end of what is replaced (the `{...}` and, when it is on the next line, that line). */
  to: number
  raw: string
  attrs: Attrs
}

class MathWidget extends WidgetType {
  readonly tex: string
  readonly display: boolean
  readonly raw: string
  readonly kind: "latex" | "typst"
  /** A display equation that stands alone has a gear (or the chip of its `{...}`). */
  readonly options?: EquationOptions
  constructor(tex: string, display: boolean, raw: string, options?: EquationOptions, kind: "latex" | "typst" = "latex") {
    super()
    this.tex = tex
    this.display = display
    this.raw = raw
    this.options = options
    this.kind = kind
  }
  eq(other: MathWidget) {
    return other.raw === this.raw && other.kind === this.kind && other.options?.raw === this.options?.raw
  }
  toDOM(view: EditorView) {
    const el = document.createElement(this.display ? "div" : "span")
    el.className = this.display ? "cm-lp-math cm-lp-math-block" : "cm-lp-math"
    el.dir = "ltr"
    const math = document.createElement("span")
    try {
      math.innerHTML = this.kind === "typst"
        ? renderToString(this.tex, { displayMode: this.display, throwOnError: false, strict: "ignore" })
        : katex.renderToString(this.tex, { displayMode: this.display, throwOnError: false })
    } catch {
      math.textContent = this.raw
    }
    el.append(math)
    const options = this.options
    if (options) {
      const bar = document.createElement("span")
      bar.className = options.raw ? "cm-lp-opts" : "cm-lp-opts cm-lp-opts-empty"
      if (options.raw) {
        const text = document.createElement("span")
        text.className = "cm-lp-chip-attrs"
        text.textContent = options.attrs.map(([key, value]) => (key === "id" ? `#${value}` : key)).join(" ")
        bar.append(text)
      }
      bar.append(
        button(view, "equation", (anchor) => {
          // The widget stands where the `$$ ... $$` starts; its `{...}` (or the place for one) follows it
          const after = view.posAtDOM(el) + this.raw.length
          view.state.facet(liveConfigure)({ kind: "option", option: "equation", from: after, to: after + (options.to - options.from), missing: !options.raw, attrs: options.attrs, anchor })
        }),
      )
      el.append(bar)
    }
    el.addEventListener("click", () => placeCursor(view, el))
    return el
  }
  ignoreEvent() {
    return true
  }
}

class BulletWidget extends WidgetType {
  toDOM() {
    const el = document.createElement("span")
    el.className = "cm-lp-bullet"
    el.textContent = "•"
    return el
  }
  eq() {
    return true
  }
}

/** The front matter as a settings panel (a React component mounted through `liveFrontMatter`). */
class FrontMatterWidget extends WidgetType {
  readonly inner: string
  constructor(inner: string) {
    super()
    this.inner = inner
  }
  eq(other: FrontMatterWidget) {
    return other.inner === this.inner
  }
  props(view: EditorView): FrontMatterProps {
    return {
      text: this.inner,
      // The range is read again at the time of the change: the text may have moved since the widget was drawn
      onChange: (next) => {
        const range = frontMatterRange(view.state.doc.toString())
        if (range) view.dispatch({ changes: { from: range.from, to: range.to, insert: next } })
      },
      onSource: () => {
        view.dispatch({ selection: { anchor: Math.min(4, view.state.doc.length) } })
        view.focus()
      },
    }
  }
  toDOM(view: EditorView) {
    const element = document.createElement("div")
    element.className = "cm-lp-frontpanel"
    element.contentEditable = "false"
    element.addEventListener("mousedown", (event) => event.stopPropagation())
    view.state.facet(liveFrontMatter)?.mount(element, this.props(view))
    return element
  }
  updateDOM(dom: HTMLElement, view: EditorView) {
    view.state.facet(liveFrontMatter)?.update(dom, this.props(view))
    return true
  }
  destroy(dom: HTMLElement) {
    // Unmounted after the update that removed it has finished
    queueMicrotask(() => {
      try {
        ;(dom as HTMLElement & { __unmount?: () => void }).__unmount?.()
      } catch {
        // Already gone
      }
    })
  }
  ignoreEvent() {
    return true
  }
}

// ----- building the decorations -----

const hide = Decoration.replace({})
const TYPE_CLASSES = new Set(["note", "info", "tip", "success", "warning", "danger", "important"])

function build(state: EditorState, getSchema: () => Schema): DecorationSet {
  try {
    return buildUnsafe(state, getSchema())
  } catch (error) {
    // A decoration problem must never make the text unreadable or uneditable
    console.error("[formatex] live preview failed", error)
    return Decoration.none
  }
}

function buildUnsafe(state: EditorState, schema: Schema): DecorationSet {
  const doc = state.doc
  const text = doc.toString()
  const masked = maskCode(text)
  const out: Range<Decoration>[] = []
  const taken: [number, number][] = []
  const overlaps = (from: number, to: number) => taken.some(([a, b]) => from < b && to > a)
  const take = (from: number, to: number) => taken.push([from, to])

  const touches = (from: number, to: number) => state.selection.ranges.some((range) => range.from <= to && range.to >= from)
  const touchedLines = new Set<number>()
  for (const range of state.selection.ranges) for (let n = doc.lineAt(range.from).number; n <= doc.lineAt(range.to).number; n++) touchedLines.add(n)
  const lineTouched = (pos: number) => touchedLines.has(doc.lineAt(pos).number)

  // Front matter: the settings panel; its source (muted, never interpreted) while the cursor is in it. A cursor at the very start of the
  // file does not count, or the source would show every time a file is opened.
  const front = frontMatterRange(text)
  const frontEnd = front ? front.end : 0
  if (front) {
    const inside = state.selection.ranges.some((range) => range.to > 0 && range.from <= frontEnd)
    if (state.facet(liveFrontMatter) && !inside) {
      out.push(Decoration.replace({ widget: new FrontMatterWidget(text.slice(front.from, front.to)), block: true }).range(0, frontEnd))
    } else {
      for (let n = 1; n <= doc.lineAt(frontEnd).number; n++) out.push(Decoration.line({ class: "cm-lp-front" }).range(doc.line(n).from))
    }
    take(0, frontEnd)
  }

  // Tables
  const tree = ensureSyntaxTree(state, doc.length, 200)
  tree?.iterate({
    enter(node) {
      if (node.name !== "Table" || node.from < frontEnd) return
      const lines = text.slice(node.from, node.to).split("\n")
      const parsed = parseTable(lines)
      if (!parsed) return
      // The `{...}` line above the table (a blank line between is fine) belongs to it
      let start = node.from
      for (let n = doc.lineAt(node.from).number - 1; n >= 1; n--) {
        const line = doc.line(n)
        if (line.text.trim() === "") continue
        if (/^\s*\{([^{}]*)\}\s*$/.test(line.text)) start = line.from
        break
      }
      if (touches(start, node.to)) return
      out.push(Decoration.replace({ widget: new EditableTableWidget(parsed, text.slice(start, node.to), node.from - start, tableHooks), block: true }).range(start, node.to))
      take(start, node.to)
    },
  })

  // Tags: chips for the opening tag, tinted blocks for what is inside
  const tagPattern = /<(\/)?([A-Za-z][\w-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*?)(\/)?>/g
  interface Open { name: string; from: number; to: number; line: number; type: string }
  const stack: Open[] = []
  const depthByLine = new Map<number, { depth: number; type: string }>()
  for (let match = tagPattern.exec(masked); match; match = tagPattern.exec(masked)) {
    const [raw, closing, name, , selfClose] = match
    const spec = schema.tags[name]
    if (!spec) continue
    const from = match.index
    const to = from + raw.length
    if (overlaps(from, to)) continue
    if (closing) {
      const index = stack.map((open) => open.name).lastIndexOf(name)
      if (index < 0) continue
      const open = stack[index]
      stack.length = index
      const closeLine = doc.lineAt(from).number
      if (spec.kind !== "inline" && closeLine > open.line) {
        for (let n = open.line; n <= closeLine; n++) {
          const previous = depthByLine.get(n)
          depthByLine.set(n, { depth: (previous?.depth ?? 0) + 1, type: open.type || previous?.type || "" })
        }
      }
      if (!touches(from, to)) {
        out.push(hide.range(from, to))
        take(from, to)
      }
      continue
    }
    const parsed = parseOpenTag(raw)
    if (!parsed) continue
    if (!selfClose && spec.kind !== "void") stack.push({ name, from, to, line: doc.lineAt(from).number, type: parsed.attrs.find(([key]) => key === "type")?.[1] ?? "" })
    if (!touches(from, to)) {
      out.push(Decoration.replace({ widget: new ChipWidget(name, raw, expandBare(parsed.attrs, spec.attrs), parsed.selfClosing) }).range(from, to))
      take(from, to)
    }
  }
  for (const [number, { depth, type }] of depthByLine) {
    const line = doc.line(number)
    const cls = `cm-lp-tagblock${TYPE_CLASSES.has(type) ? ` cm-lp-ty-${type}` : ""}`
    out.push(Decoration.line({ class: cls, attributes: { style: `--lp-depth:${depth}` } }).range(line.from))
  }

  // Math: KaTeX for `$` / `$$`, Typlet for `%` / `%%`. An equation still being typed stays source.
  for (const region of mathRegions(text)) {
    if (!region.closed) continue
    const from = region.from
    const to = region.to
    if (overlaps(from, to) || touches(from, to)) continue
    const raw = text.slice(from, to)
    const source = text.slice(region.innerFrom, region.innerTo)
    if (!region.display) {
      out.push(Decoration.replace({ widget: new MathWidget(source, false, raw, undefined, region.kind) }).range(from, to))
      take(from, to)
      continue
    }
    const lineStart = doc.lineAt(from).from
    const lineEnd = doc.lineAt(to).to
    // `$$ ... $$ {#id}` or `%% ... %% {#id}`: the options after the closing delimiter on its line, or alone on the next line
    const sameLine = /^(\s*)(\{[^{}]*\})\s*$/.exec(text.slice(to, lineEnd))
    const nextLine = !sameLine && text.slice(to, lineEnd).trim() === "" && doc.lineAt(lineEnd).number < doc.lines ? doc.line(doc.lineAt(lineEnd).number + 1) : null
    const nextOptions = nextLine ? /^\s*(\{[^{}]*\})\s*$/.exec(nextLine.text) : null
    const alone = text.slice(lineStart, from).trim() === "" && (text.slice(to, lineEnd).trim() === "" || sameLine !== null)
    const optionsText = sameLine ? sameLine[2] : nextOptions ? nextOptions[1] : ""
    const rangeEnd = alone ? (nextOptions && nextLine ? nextLine.to : lineEnd) : to
    const options = alone ? { from: to, to: rangeEnd, raw: optionsText, attrs: optionsText ? parseOptions(optionsText.slice(1, -1)) : [] } : undefined
    out.push(Decoration.replace({ widget: new MathWidget(source.trim(), true, raw, options, region.kind), block: alone }).range(alone ? lineStart : from, alone ? rangeEnd : to))
    take(alone ? lineStart : from, alone ? rangeEnd : to)
  }

  // Markdown: headings, emphasis, links, lists, quotes, code
  tree?.iterate({
    enter(node) {
      const { name, from, to } = node
      // Skip what lies inside something already drawn (front matter, a table, a chip); descend through what merely contains it
      if (taken.some(([x, y]) => from >= x && to <= y)) return false
      const heading = /^ATXHeading([1-6])$/.exec(name)
      if (heading) {
        const line = doc.lineAt(from)
        out.push(Decoration.line({ class: `cm-lp-h cm-lp-h${heading[1]}` }).range(line.from))
        const mark = node.node.getChild("HeaderMark")
        const touched = lineTouched(from)
        if (!touched && mark && !overlaps(mark.from, mark.to + 1)) out.push(hide.range(mark.from, Math.min(mark.to + 1, line.to)))
        // `{#id fill=true}` at the end of the line: a settings chip; with none, a gear on hover. The line with the cursor keeps its gear
        // (a finger has no hover) but shows its `{...}` as text, to be edited
        const options = /(\s*)(\{[^{}]*\})\s*$/.exec(line.text)
        const closingMarks = line.text.slice(mark ? mark.to - line.from : 0)
        if (options && closingMarks.includes("{")) {
          if (!touched) {
            const start = line.from + options.index
            out.push(Decoration.replace({ widget: new OptionsWidget("heading", options[0], parseOptions(options[2].slice(1, -1))) }).range(start, line.to))
          }
        } else {
          out.push(Decoration.widget({ widget: new OptionsWidget("heading", "", []), side: 1 }).range(line.to))
        }
        return
      }
      const mark = (cls: string, childName: string) => {
        out.push(Decoration.mark({ class: cls }).range(from, to))
        if (!touches(from, to)) for (const child of node.node.getChildren(childName)) out.push(hide.range(child.from, child.to))
      }
      if (name === "StrongEmphasis") mark("cm-lp-strong", "EmphasisMark")
      else if (name === "Emphasis") mark("cm-lp-em", "EmphasisMark")
      else if (name === "Strikethrough") mark("cm-lp-strike", "StrikethroughMark")
      else if (name === "InlineCode") mark("cm-lp-code", "CodeMark")
      else if (name === "Link") {
        const marks = node.node.getChildren("LinkMark")
        if (marks.length >= 2) {
          out.push(Decoration.mark({ class: "cm-lp-link" }).range(marks[0].to, marks[1].from))
          if (!touches(from, to)) {
            out.push(hide.range(marks[0].from, marks[0].to))
            out.push(hide.range(marks[1].from, to))
          }
        }
      } else if (name === "ListMark" && /^[-*+]$/.test(text.slice(from, to)) && !lineTouched(from)) {
        out.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to))
      } else if (name === "Paragraph" && node.node.parent?.name === "Document") {
        // Body text: a gear (on hover) wraps it in a <p>. Not what is no paragraph of the text: a tag or an option line, a list written
        // with Persian digits, a `{{ }}`, an equation. Stop before any standalone tag line (e.g. `</box>` with no blank line above it)
        // so wrapping never crosses an enclosing component's closing tag.
        const first = doc.lineAt(from)
        const before = text.slice(0, from)
        const insideP = before.lastIndexOf("<p") > before.lastIndexOf("</p>") && /^<p[\s>]/.test(before.slice(before.lastIndexOf("<p")))
        const special = /^\s*(?:[{<]|\$\$|%%|[۰-۹٠-٩]+[.)]\s)/.test(first.text)
        let wrapTo = to
        const endLine = doc.lineAt(to).number
        for (let n = first.number; n <= endLine; n++) {
          const line = doc.line(n)
          if (/^\s*<\/?[A-Za-z][\w-]*(?:\s[^>]*)?\/?>\s*$/.test(line.text)) {
            wrapTo = n > first.number ? doc.line(n - 1).to : from
            break
          }
        }
        if (!insideP && !special && wrapTo > from && !overlaps(first.to, first.to)) {
          out.push(Decoration.widget({ widget: new ParagraphOptionsWidget(from - first.from, wrapTo - from), side: 1 }).range(first.to))
        }
      } else if (name === "Blockquote") {
        for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) out.push(Decoration.line({ class: "cm-lp-quote" }).range(doc.line(n).from))
      } else if (name === "QuoteMark" && !lineTouched(from)) {
        out.push(hide.range(from, Math.min(to + 1, doc.lineAt(from).to)))
      } else if (name === "FencedCode") {
        for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) out.push(Decoration.line({ class: "cm-lp-codeblock" }).range(doc.line(n).from))
        // Settings belong to a <code> tag: a fence already inside one has its chip; any other can be wrapped by the gear
        const first = doc.lineAt(from)
        const above = first.number > 1 ? doc.line(first.number - 1).text : ""
        if (!/<code[^>]*>\s*$/.test(above)) out.push(Decoration.widget({ widget: new CodeOptionsWidget(to - from), side: 1 }).range(first.to))
        return false
      } else if ((name === "BulletList" || name === "OrderedList") && node.node.parent?.name === "Document") {
        // The `{...}` line directly above each list, as a chip; without one, a gear on its first line. Two blank lines or more start another list
        for (const start of listStarts(doc, doc.lineAt(from).number, doc.lineAt(to).number)) {
          const first = doc.line(start)
          const above = first.number > 1 ? doc.line(first.number - 1) : null
          const found = above ? /^\s*\{([^{}]*)\}\s*$/.exec(above.text) : null
          if (above && found) {
            if (!lineTouched(above.from) && !overlaps(above.from, above.to)) out.push(Decoration.replace({ widget: new OptionsWidget("list", above.text, parseOptions(found[1])) }).range(above.from, above.to))
          } else if (!overlaps(first.to, first.to)) {
            out.push(Decoration.widget({ widget: new OptionsWidget("list", "", []), side: 1 }).range(first.to))
          }
        }
      }
    },
  })

  // Lists written with Persian or Arabic digits (`۱.`) are paragraphs to the Markdown parser but lists to the engine: they get the same gear
  const digitItem = /^\s{0,3}[۰-۹٠-٩]+[.)]\s/
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n)
    if (!digitItem.test(line.text) || (n > 1 && digitItem.test(doc.line(n - 1).text))) continue
    if (taken.some(([x, y]) => line.from >= x && line.to <= y)) continue
    let inside = false
    for (let node = tree?.resolveInner(line.from, 1) ?? null; node; node = node.parent) if (/Code|Comment|HTML|Table|List/.test(node.name)) inside = true
    if (inside) continue
    const above = n > 1 ? doc.line(n - 1) : null
    const found = above ? /^\s*\{([^{}]*)\}\s*$/.exec(above.text) : null
    if (above && found) {
      if (!lineTouched(above.from) && !overlaps(above.from, above.to)) out.push(Decoration.replace({ widget: new OptionsWidget("list", above.text, parseOptions(found[1])) }).range(above.from, above.to))
    } else if (!overlaps(line.to, line.to)) {
      out.push(Decoration.widget({ widget: new OptionsWidget("list", "", []), side: 1 }).range(line.to))
    }
  }

  return Decoration.set(out, true)
}

/** The live preview as a CodeMirror extension; `getSchema` and `onConfigure` are read whenever they are needed. */
export function livePreview(getSchema: () => Schema, onConfigure: (request: ConfigureRequest) => void, frontMatter?: FrontMatterMount) {
  const field = StateField.define<DecorationSet>({
    create: (state) => build(state, getSchema),
    update: (value, transaction) => (transaction.docChanged || transaction.selection || transaction.reconfigured ? build(transaction.state, getSchema) : value),
    provide: (f) => EditorView.decorations.from(f),
  })
  return [liveSchema.of(getSchema), liveConfigure.of(onConfigure), frontMatter ? liveFrontMatter.of(frontMatter) : [], field, liveTheme, tableEditorTheme]
}

const liveTheme = EditorView.theme({
  ".cm-lp-front": { opacity: "0.55", fontSize: "0.9em" },
  // `contain: inline-size`: the panel never makes the text area wider than the editor, whatever its controls would like
  ".cm-lp-frontpanel": { padding: "6px 8px", cursor: "default", contain: "inline-size" },
  ".cm-lp-h": { fontWeight: "700", lineHeight: "1.4" },
  ".cm-lp-h1": { fontSize: "1.7em" },
  ".cm-lp-h2": { fontSize: "1.45em" },
  ".cm-lp-h3": { fontSize: "1.25em" },
  ".cm-lp-h4, .cm-lp-h5, .cm-lp-h6": { fontSize: "1.1em" },
  ".cm-lp-strong": { fontWeight: "700" },
  ".cm-lp-em": { fontStyle: "italic" },
  ".cm-lp-strike": { textDecoration: "line-through" },
  ".cm-lp-code": { fontFamily: "ui-monospace, Menlo, Consolas, monospace", backgroundColor: "var(--muted)", borderRadius: "4px", padding: "0 3px" },
  ".cm-lp-link": { color: "var(--syntax-link)", textDecoration: "underline" },
  ".cm-lp-bullet": { color: "var(--muted-foreground)", paddingInlineEnd: "2px" },
  ".cm-lp-quote": { borderInlineStart: "3px solid var(--border)", color: "var(--muted-foreground)", paddingInlineStart: "10px" },
  ".cm-lp-codeblock": { backgroundColor: "color-mix(in oklab, var(--muted) 60%, transparent)", fontSize: "0.92em" },

  ".cm-lp-tagblock": {
    borderInlineStart: "3px solid var(--border)",
    backgroundColor: "color-mix(in oklab, var(--muted) 45%, transparent)",
    paddingInlineStart: "calc(var(--lp-depth, 1) * 10px) !important",
  },
  ".cm-lp-ty-note, .cm-lp-ty-important": { borderInlineStartColor: "var(--syntax-tag)", backgroundColor: "color-mix(in oklab, var(--syntax-tag) 10%, transparent)" },
  ".cm-lp-ty-info": { borderInlineStartColor: "var(--syntax-link)", backgroundColor: "color-mix(in oklab, var(--syntax-link) 10%, transparent)" },
  ".cm-lp-ty-tip, .cm-lp-ty-success": { borderInlineStartColor: "var(--syntax-string)", backgroundColor: "color-mix(in oklab, var(--syntax-string) 10%, transparent)" },
  ".cm-lp-ty-warning": { borderInlineStartColor: "var(--syntax-number)", backgroundColor: "color-mix(in oklab, var(--syntax-number) 12%, transparent)" },
  ".cm-lp-ty-danger": { borderInlineStartColor: "var(--destructive)", backgroundColor: "color-mix(in oklab, var(--destructive) 10%, transparent)" },

  ".cm-lp-chip": {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "0 4px 0 6px",
    borderRadius: "6px",
    border: "1px solid var(--border)",
    backgroundColor: "var(--card)",
    fontSize: "0.85em",
    lineHeight: "1.6",
    cursor: "text",
    verticalAlign: "baseline",
  },
  ".cm-lp-chip svg": { color: "var(--syntax-tag)", flexShrink: "0" },
  ".cm-lp-chip-name": { fontWeight: "600" },
  ".cm-lp-chip-attrs": { color: "var(--muted-foreground)", fontSize: "0.92em" },
  ".cm-lp-gear": {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "calc(20px * var(--editor-zoom, 1))",
    height: "calc(20px * var(--editor-zoom, 1))",
    border: "none",
    borderRadius: "5px",
    background: "transparent",
    color: "var(--muted-foreground)",
    cursor: "pointer",
  },
  ".cm-lp-gear:hover": { backgroundColor: "var(--accent)", color: "var(--foreground)" },
  ".cm-lp-opts": { display: "inline-flex", alignItems: "center", gap: "2px", marginInlineStart: "6px", verticalAlign: "middle" },
  // The gear is always there, quiet until the line is looked at; a plain paragraph's only shows when it is
  ".cm-lp-opts-empty": { opacity: "0.5" },
  ".cm-lp-opts-hover": { opacity: "0" },
  // The mouse shows it on hover; a finger has no hover, so the paragraph with the cursor shows it
  ".cm-line:hover .cm-lp-opts-empty, .cm-line:hover .cm-lp-opts-hover, .cm-line.cm-activeLine .cm-lp-opts-empty, .cm-line.cm-activeLine .cm-lp-opts-hover": { opacity: "1" },


  ".cm-lp-math": { cursor: "text", direction: "ltr", unicodeBidi: "isolate" },
  ".cm-lp-math .typlet": { fontSize: "1.21em" },
  ".cm-lp-math .typlet-display": { margin: "0" },
  ".cm-lp-math-block": { textAlign: "center", padding: "6px 0" },
})
