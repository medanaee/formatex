import type { markdown } from "@codemirror/lang-markdown"
import { StreamLanguage } from "@codemirror/language"
import { typescript } from "@codemirror/legacy-modes/mode/javascript"
import { parseMixed, type Input } from "@lezer/common"
import { tags as t } from "@lezer/highlight"
import type { BlockContext, Element, Line, MarkdownConfig } from "@lezer/markdown"
import { typstLanguage } from "./typstLanguage"
import { findExpressions } from "./variableSyntax"

type MarkdownExtensions = NonNullable<Parameters<typeof markdown>[0]>["extensions"]

const tsxLanguage = StreamLanguage.define(typescript)
const TYPST_COMPONENTS = new Set(["typ", "cetz", "lilaq"])
const TSX_COMPONENTS = new Set(["react"])
const RAW_COMPONENTS = new Set(["typ", "cetz", "lilaq", "tree", "react"])
const OPEN_RAW_RE = /^<(typ|cetz|lilaq|tree|react)(?=[\s>/])((?:"[^"\n]*"|'[^'\n]*'|[^<>])*)>/

interface SlotBound {
  from: number
  closeLineFrom: number
  minIndent: number
}

interface ReactiveParseInfo {
  length: number
  slots: SlotBound[]
  codeRanges: [number, number][]
  /** Positions of `[` / `]` belonging to `expr.code` (e.g. `#[` and `]`) so Lezer does not parse them as Link brackets. */
  codeBrackets: Set<number>
}

const slotCache = new WeakMap<Input, ReactiveParseInfo>()

function getReactiveInfo(cx: { input?: Input }): ReactiveParseInfo {
  const input = cx.input
  if (!input) return { length: 0, slots: [], codeRanges: [], codeBrackets: new Set() }
  const cached = slotCache.get(input)
  if (cached && cached.length === input.length) return cached

  const text = input.read(0, input.length)
  const slots: SlotBound[] = []
  const codeRanges: [number, number][] = []
  const codeBrackets = new Set<number>()
  for (const expr of findExpressions(text)) {
    if (!expr.reactive) continue
    if (!expr.inTag) {
      codeRanges.push([expr.from, expr.from + 2])
      if (expr.to !== null) codeRanges.push([expr.to - 2, expr.to])
      for (const [cFrom, cTo] of expr.code) {
        codeRanges.push([cFrom, cTo])
        for (let p = cFrom; p < cTo; p++) {
          if (text[p] === "[" || text[p] === "]") codeBrackets.add(p)
        }
      }
    }
    for (const [mFrom, mTo] of expr.slots ?? expr.markdown) {
      // Find first newline inside #[ ... ] and closing ]'s line start so only multi-line indented slots dedent.
      const firstNl = text.indexOf("\n", mFrom)
      if (firstNl < 0 || firstNl >= mTo) continue
      const closeLineFrom = text.lastIndexOf("\n", mTo - 1) + 1
      if (closeLineFrom <= firstNl) continue
      const body = text.slice(firstNl + 1, closeLineFrom)
      let minIndent = Infinity
      for (const ln of body.split("\n")) {
        if (ln.trim().length === 0) continue
        const m = /^[ \t]*/.exec(ln)![0]
        let cols = 0
        for (const ch of m) cols += ch === "\t" ? 4 - (cols % 4) : 1
        if (cols < minIndent) minIndent = cols
      }
      if (Number.isFinite(minIndent) && minIndent > 0) {
        slots.push({ from: firstNl + 1, closeLineFrom, minIndent })
      }
    }
  }
  slots.sort((a, b) => a.from - b.from || b.closeLineFrom - a.closeLineFrom)
  const info: ReactiveParseInfo = { length: input.length, slots, codeRanges, codeBrackets }
  slotCache.set(input, info)
  return info
}

function deepestSlotAt(cx: BlockContext, pos: number): SlotBound | null {
  let best: SlotBound | null = null
  for (const s of getReactiveInfo(cx as unknown as { input?: Input }).slots) {
    if (pos >= s.from && pos < s.closeLineFrom) {
      if (!best || s.from >= best.from) best = s
    }
  }
  return best
}

function isPureReactiveCodeLine(cx: BlockContext, line: Line): boolean {
  const from = cx.lineStart + line.pos
  const to = cx.lineStart + line.text.trimEnd().length
  if (to <= from) return false
  for (const [a, b] of getReactiveInfo(cx as unknown as { input?: Input }).codeRanges) {
    if (from >= a && to <= b) return true
  }
  return false
}

function parseReactiveCodeLine(cx: BlockContext, line: Line): boolean {
  if (!isPureReactiveCodeLine(cx, line)) return false
  const from = cx.lineStart + line.pos
  const to = cx.lineStart + line.text.length
  cx.addElement(cx.elt("ReactiveCodeLine", from, to))
  cx.nextLine()
  return true
}

function parseFrontMatter(cx: BlockContext, line: Line): boolean {
  if (cx.lineStart !== 0 || !/^---[ \t]*$/.test(line.text)) return false
  const input = (cx as unknown as { input?: Input }).input
  if (!input) return false
  const text = input.read(0, input.length)
  const firstNl = text.indexOf("\n")
  if (firstNl < 0) return false
  const closeMatch = /\r?\n---[ \t]*(?=\r?\n|$)/.exec(text.slice(firstNl))
  if (!closeMatch) return false

  const closeLineStart = firstNl + closeMatch.index + (closeMatch[0].startsWith("\r\n") ? 2 : 1)
  const closeLineEnd = firstNl + closeMatch.index + closeMatch[0].length
  const children: Element[] = [cx.elt("FrontMatterMark", 0, firstNl)]

  // Walk past the opening `---` and tokenize each YAML line cleanly up to closing `---`
  while (cx.nextLine()) {
    const start = cx.lineStart
    const end = start + line.text.length
    if (start >= closeLineStart) {
      children.push(cx.elt("FrontMatterMark", start, end))
      cx.nextLine()
      break
    }
    const raw = line.text
    const trimmed = raw.trimStart()
    const lead = raw.length - trimmed.length
    if (trimmed.startsWith("#")) {
      children.push(cx.elt("FrontMatterComment", start + lead, end))
    } else if (/^-\s+/.test(trimmed)) {
      const m = /^-\s+/.exec(trimmed)!
      children.push(cx.elt("FrontMatterMark", start + lead, start + lead + 1))
      const valFrom = start + lead + m[0].length
      if (valFrom < end) {
        const val = raw.slice(valFrom - start)
        const numOrBool = /^(?:true|false|null|-?\d+(?:\.\d+)?)$/.test(val.trim())
        children.push(cx.elt(numOrBool ? "FrontMatterAtom" : "FrontMatterValue", valFrom, end))
      }
    } else {
      const kv = /^([A-Za-z0-9_.-]+)(\s*:)(.*)$/.exec(trimmed)
      if (kv) {
        const kFrom = start + lead
        const kTo = kFrom + kv[1].length
        const colonTo = kTo + kv[2].length
        children.push(cx.elt("FrontMatterKey", kFrom, kTo))
        children.push(cx.elt("FrontMatterMark", kTo, colonTo))
        const rest = kv[3]
        const valTrimmed = rest.trim()
        if (valTrimmed.length > 0) {
          const valOffset = rest.indexOf(valTrimmed)
          const vFrom = colonTo + valOffset
          const numOrBool = /^(?:true|false|null|-?\d+(?:\.\d+)?)$/.test(valTrimmed)
          children.push(cx.elt(numOrBool ? "FrontMatterAtom" : "FrontMatterValue", vFrom, end))
        }
      }
    }
  }
  cx.addElement(cx.elt("FrontMatter", 0, closeLineEnd, children))
  return true
}

function parseReactiveSlot(cx: BlockContext, line: Line): boolean | null {
  const slot = deepestSlotAt(cx, cx.lineStart + line.pos)
  if (!slot || slot.minIndent <= line.baseIndent || line.indent < slot.minIndent) return false
  cx.startComposite("ReactiveSlot", line.basePos, slot.minIndent)
  line.moveBaseColumn(slot.minIndent)
  return null
}

function parseComponentTagBlock(cx: BlockContext, line: Line): boolean {
  const slice = line.text.slice(line.pos)
  const open = /^<(\/?)([A-Za-z][\w-]*)(?=[\s/>]|$)/.exec(slice)
  if (!open) return false
  const tagName = open[2].toLowerCase()
  if (tagName === "pre" || tagName === "script" || tagName === "style" || tagName === "textarea") return false
  if (!open[1] && RAW_COMPONENTS.has(tagName) && !/^<[A-Za-z][\w-]*(?:[^<>"']|"[^"\n]*"|'[^'\n]*')*\/>/.test(slice)) {
    return false
  }
  // If inline markdown follows a tag on the same line (e.g. `<pill>text</pill>` or `**text**`), let Paragraph handle inline HTMLTag.
  const from = cx.lineStart + line.pos
  const lineEnd = cx.lineStart + line.text.length
  const singleLineComplete = /^<(?:\/?[A-Za-z][\w-]*(?:\s+(?:[^<>"']|"[^"]*"|'[^']*')*)?\s*\/?)>(.*)$/.exec(slice)
  if (singleLineComplete) {
    const rest = singleLineComplete[1].trim()
    if (rest.length > 0 && !rest.startsWith("<")) return false
    cx.addElement(cx.elt("HTMLBlock", from, lineEnd))
    cx.nextLine()
    return true
  }

  // Multi-line open tag (`<inputbox\n  bind="..."\n/>`): track quotes/braces until unquoted `>` closes the tag
  let quote = ""
  let braceDepth = 0
  let closed = false
  const scanLine = (txt: string, startIdx: number): boolean => {
    for (let i = startIdx; i < txt.length; i++) {
      const ch = txt[i]
      if (quote) {
        if (ch === "\\" && quote !== "`") { i++; continue }
        if (ch === quote) quote = ""
        continue
      }
      if (ch === '"' || ch === "'") { quote = ch; continue }
      if (ch === "{" && (txt[i + 1] === "%" || txt[i + 1] === "{")) { braceDepth++; i++; continue }
      if (braceDepth > 0 && (ch === "%" || ch === "}") && txt[i + 1] === "}") { braceDepth--; i++; continue }
      if (braceDepth === 0 && ch === ">") {
        // Must end the line (optional whitespace or another tag) so inline paragraph prose isn't treated as a block.
        const after = txt.slice(i + 1).trim()
        if (after === "" || after.startsWith("<")) return true
        return false
      }
    }
    return false
  }

  if (scanLine(slice, 1)) return false
  const startFrom = from
  let lastTo = lineEnd
  while (cx.nextLine()) {
    lastTo = cx.lineStart + line.text.length
    if (scanLine(line.text, line.basePos)) {
      closed = true
      cx.nextLine()
      break
    }
  }
  if (!closed) return false
  cx.addElement(cx.elt("HTMLBlock", startFrom, lastTo))
  return true
}

function closingPattern(name: string): RegExp {
  return new RegExp(`</${name}(?=[\\s>])[^<>]*>`)
}

function matchRawOpen(line: Line): { name: string; length: number; rest: string } | null {
  const slice = line.text.slice(line.pos)
  const open = OPEN_RAW_RE.exec(slice)
  if (!open) return null
  const [, name, attrs] = open
  if (!RAW_COMPONENTS.has(name) || attrs.trimEnd().endsWith("/")) return null
  const rest = slice.slice(open[0].length)
  if (closingPattern(name).test(rest)) return null
  return { name, length: open[0].length, rest }
}

function parseRawComponent(cx: BlockContext, line: Line): boolean {
  const open = matchRawOpen(line)
  if (!open) return false
  const bodyNode = TYPST_COMPONENTS.has(open.name) ? "TypstCodeLine" : TSX_COMPONENTS.has(open.name) ? "TsxCodeLine" : "RawTextLine"
  const from = cx.lineStart + line.pos
  const openTo = from + open.length
  const children: Element[] = [cx.elt("HTMLTag", from, openTo)]
  const bodyRanges: [number, number][] = []
  const pushBody = (start: number, end: number) => {
    if (end <= start) return
    const prev = bodyRanges.at(-1)
    if (prev && prev[1] === start) prev[1] = end
    else bodyRanges.push([start, end])
  }

  let hasBody = false
  if (open.rest.trim().length > 0) {
    pushBody(openTo, cx.lineStart + line.text.length)
    hasBody = true
  }

  const closeRe = closingPattern(open.name)
  while (cx.nextLine()) {
    for (const marker of line.markers) children.push(marker)
    const slice = line.text.slice(line.pos)
    const closeMatch = closeRe.exec(slice)
    if (closeMatch) {
      const closeFrom = cx.lineStart + line.pos + closeMatch.index
      const closeTo = closeFrom + closeMatch[0].length
      const contentFrom = cx.lineStart + line.basePos
      if (closeFrom > contentFrom && line.text.slice(line.basePos, line.pos + closeMatch.index).trim().length > 0) {
        if (hasBody) pushBody(cx.lineStart - 1, cx.lineStart)
        pushBody(contentFrom, closeFrom)
      }
      children.push(cx.elt("HTMLTag", closeFrom, closeTo))
      const afterClose = slice.slice(closeMatch.index + closeMatch[0].length)
      if (afterClose.trim().length > 0) {
        children.push(...cx.parser.parseInline(afterClose, closeTo))
      }
      cx.nextLine()
      break
    }
    if (hasBody) pushBody(cx.lineStart - 1, cx.lineStart)
    hasBody = true
    const contentFrom = cx.lineStart + line.basePos
    const contentTo = cx.lineStart + line.text.length
    if (contentTo > contentFrom) pushBody(contentFrom, contentTo)
  }

  for (const [start, end] of bodyRanges) children.push(cx.elt(bodyNode, start, end))
  children.sort((a, b) => a.from - b.from || a.to - b.to)
  cx.addElement(cx.elt("RawComponent", from, cx.prevLineEnd(), children))
  return true
}

/**
 * Keeps `<typ>`, `<cetz>`, `<lilaq>` and `<tree>` blocks out of CommonMark's HTML-block and fenced-code rules,
 * so fenced ``` inside them or blank lines never break syntax highlighting for the rest of the document.
 */
export const rawComponentMarkdown: MarkdownExtensions = {
  defineNodes: [
    { name: "FrontMatter", block: true },
    { name: "FrontMatterMark", style: t.processingInstruction },
    { name: "FrontMatterKey", style: t.propertyName },
    { name: "FrontMatterValue", style: t.string },
    { name: "FrontMatterAtom", style: t.number },
    { name: "FrontMatterComment", style: t.comment },
    {
      name: "ReactiveSlot",
      block: true,
      composite(cx, line, value) {
        const slot = deepestSlotAt(cx, cx.lineStart)
        if (!slot || cx.lineStart >= slot.closeLineFrom) return false
        if (line.text.trim().length === 0) return true
        if (line.indent >= value) {
          line.moveBaseColumn(value)
          return true
        }
        return false
      },
    },
    { name: "ReactiveCodeLine", block: true },
    { name: "ReactiveDelimiter" },
    { name: "RawComponent", block: true },
    { name: "TypstCodeLine" },
    { name: "TsxCodeLine" },
    { name: "RawTextLine" },
  ],
  parseBlock: [
    {
      name: "FrontMatter",
      before: "HorizontalRule",
      parse: parseFrontMatter,
    },
    {
      name: "ReactiveSlot",
      before: "IndentedCode",
      parse: parseReactiveSlot,
    },
    {
      name: "ReactiveCodeLine",
      before: "IndentedCode",
      parse: parseReactiveCodeLine,
      endLeaf: (cx, line) => isPureReactiveCodeLine(cx, line),
    },
    {
      name: "RawComponent",
      before: "HTMLBlock",
      parse: parseRawComponent,
      endLeaf: (_cx, line) => matchRawOpen(line) !== null,
    },
    {
      name: "ComponentTagBlock",
      before: "HTMLBlock",
      parse: parseComponentTagBlock,
    },
  ],
  parseInline: [
    {
      name: "ReactiveDelimiter",
      before: "Link",
      parse(cx, next, pos) {
        if (next === 91 && cx.char(pos - 1) === 35) {
          return cx.addElement(cx.elt("ReactiveDelimiter", pos, pos + 1))
        }
        if (next === 93) {
          // If this `]` closes a `#[` earlier in the same inline block, claim it so Link does not pair them.
          const rel = pos - cx.offset
          const before = cx.text.slice(0, rel)
          const hashIdx = before.lastIndexOf("#[")
          if (hashIdx >= 0) {
            let depth = 0
            for (let i = hashIdx + 2; i < rel; i++) {
              if (before[i] === "\\") { i++; continue }
              if (before[i] === "[") depth++
              else if (before[i] === "]") depth--
            }
            if (depth === 0) return cx.addElement(cx.elt("ReactiveDelimiter", pos, pos + 1))
          }
        }
        return -1
      },
    },
  ],
  wrap: parseMixed((node) => {
    if (node.name !== "RawComponent") return null
    if (node.node.getChild("TypstCodeLine")) {
      return {
        parser: typstLanguage.parser,
        overlay: (child) => child.name === "TypstCodeLine",
      }
    }
    if (node.node.getChild("TsxCodeLine")) {
      return {
        parser: tsxLanguage.parser,
        overlay: (child) => child.name === "TsxCodeLine",
      }
    }
    return null
  }),
} satisfies MarkdownConfig
