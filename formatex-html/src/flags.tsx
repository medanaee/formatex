import { useEffect, useId, useRef } from "react"
import { Bold, Code, Flag, Italic, List, Plus, Quote, Trash2, X } from "lucide-react"
import { IconButton, ToolButton } from "./ui"
import { LAYERS } from "./ui/messages"
import type { ShellHeading } from "./shell"

export type FlagColor = "blue" | "red" | "amber" | "green" | "purple"

export const FLAG_COLORS: readonly FlagColor[] = ["blue", "red", "amber", "green", "purple"]

const FLAG_PALETTE: Record<FlagColor, { main: string; dark: string; light: string }> = {
  blue: { main: "#3b82f6", dark: "#1d4ed8", light: "#93c5fd" },
  red: { main: "#ef4444", dark: "#b91c1c", light: "#fca5a5" },
  amber: { main: "#f59e0b", dark: "#b45309", light: "#fcd34d" },
  green: { main: "#22c55e", dark: "#15803d", light: "#86efac" },
  purple: { main: "#a855f7", dark: "#7e22ce", light: "#d8b4fe" },
}

export interface DocFlag {
  id: string
  blockIndex: number
  elementId?: string
  /** Character range inside the anchor block's textContent (when user selected a span). */
  startOffset?: number
  endOffset?: number
  /** Exact raw selected text used to verify/re-anchor range offsets accurately inside complex components. */
  quote?: string
  /** Display excerpt (collapsed whitespace). */
  excerpt: string
  heading?: string
  title: string
  note: string
  color: FlagColor
  progress: number
  createdAt: number
}

const FLAG_STORAGE_PREFIX = "fx-flags:v1:"

export function loadFlags(scope: string): DocFlag[] {
  try {
    const raw = window.localStorage.getItem(`${FLAG_STORAGE_PREFIX}${scope}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is DocFlag => item && typeof item.id === "string" && typeof item.blockIndex === "number")
  } catch {
    return []
  }
}

export function saveFlags(scope: string, flags: DocFlag[]): void {
  try {
    if (flags.length === 0) window.localStorage.removeItem(`${FLAG_STORAGE_PREFIX}${scope}`)
    else window.localStorage.setItem(`${FLAG_STORAGE_PREFIX}${scope}`, JSON.stringify(flags))
  } catch {
    // Ignore opaque iframe / private mode storage errors
  }
}

/** Realistic waving cloth flag SVG string (for inline DOM injection at end of flagged text). */
export function realisticFlagSvgString(color: FlagColor, uid: string): string {
  const pal = FLAG_PALETTE[color] ?? FLAG_PALETTE.blue
  const gid = `fxflg-${uid.replace(/[^a-zA-Z0-9_-]/g, "")}`
  return (
    `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" class="fx-flag-svg">` +
    `<defs>` +
    `<linearGradient id="${gid}-c" x1="0%" y1="0%" x2="100%" y2="20%">` +
    `<stop offset="0%" stop-color="${pal.light}"/>` +
    `<stop offset="32%" stop-color="${pal.main}"/>` +
    `<stop offset="62%" stop-color="${pal.dark}"/>` +
    `<stop offset="85%" stop-color="${pal.main}"/>` +
    `<stop offset="100%" stop-color="${pal.dark}"/>` +
    `</linearGradient>` +
    `<linearGradient id="${gid}-p" x1="0%" y1="0%" x2="100%" y2="0%">` +
    `<stop offset="0%" stop-color="#94a3b8"/>` +
    `<stop offset="50%" stop-color="#e2e8f0"/>` +
    `<stop offset="100%" stop-color="#475569"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<ellipse cx="4.2" cy="18.3" rx="2.6" ry="0.9" fill="currentColor" opacity="0.22"/>` +
    `<rect x="3.5" y="2.6" width="1.4" height="15.5" rx="0.7" fill="url(#${gid}-p)"/>` +
    `<circle cx="4.2" cy="2.3" r="1.25" fill="url(#${gid}-p)"/>` +
    `<path d="M4.8 3.3 C8.2 1.9, 11.4 4.8, 16.4 3.1 C15.8 6.1, 15.6 8.3, 16.0 10.9 C11.5 12.5, 8.2 9.6, 4.8 11.0 Z" fill="url(#${gid}-c)" stroke="${pal.dark}" stroke-width="0.45" stroke-linejoin="round"/>` +
    `<path d="M5.1 4.1 C8.0 2.9, 10.8 5.2, 15.6 3.9" fill="none" stroke="#ffffff" stroke-opacity="0.38" stroke-width="0.7" stroke-linecap="round"/>` +
    `</svg>`
  )
}

export function RealisticFlagIcon({ color, size = 16 }: { color: FlagColor; size?: number }) {
  const pal = FLAG_PALETTE[color] ?? FLAG_PALETTE.blue
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const gid = `fxflg-ic-${color}-${uid}`
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" className="fx-flag-svg">
      <defs>
        <linearGradient id={`${gid}-c`} x1="0%" y1="0%" x2="100%" y2="20%">
          <stop offset="0%" stopColor={pal.light} />
          <stop offset="32%" stopColor={pal.main} />
          <stop offset="62%" stopColor={pal.dark} />
          <stop offset="85%" stopColor={pal.main} />
          <stop offset="100%" stopColor={pal.dark} />
        </linearGradient>
        <linearGradient id={`${gid}-p`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="50%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>
      <ellipse cx="4.2" cy="18.3" rx="2.6" ry="0.9" fill="currentColor" opacity="0.22" />
      <rect x="3.5" y="2.6" width="1.4" height="15.5" rx="0.7" fill={`url(#${gid}-p)`} />
      <circle cx="4.2" cy="2.3" r="1.25" fill={`url(#${gid}-p)`} />
      <path
        d="M4.8 3.3 C8.2 1.9, 11.4 4.8, 16.4 3.1 C15.8 6.1, 15.6 8.3, 16.0 10.9 C11.5 12.5, 8.2 9.6, 4.8 11.0 Z"
        fill={`url(#${gid}-c)`}
        stroke={pal.dark}
        strokeWidth="0.45"
        strokeLinejoin="round"
      />
      <path
        d="M5.1 4.1 C8.0 2.9, 10.8 5.2, 15.6 3.9"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.38"
        strokeWidth="0.7"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function topLevelDocBlocks(docRoot: HTMLElement | null): HTMLElement[] {
  if (!docRoot) return []
  return Array.from(docRoot.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      !el.classList.contains("fx-flag-slot") &&
      el.getBoundingClientRect().height > 0,
  )
}

export interface CapturedFlagTarget {
  blockIndex: number
  elementId?: string
  startOffset?: number
  endOffset?: number
  quote?: string
  excerpt: string
  heading?: string
  progress: number
}

function nearestHeadingAbove(y: number, headings: ShellHeading[]): string | undefined {
  let heading: string | undefined
  for (const h of headings) {
    const el = document.getElementById(h.id)
    if (!el) continue
    if (el.getBoundingClientRect().top <= y + 16) heading = h.text
    else break
  }
  return heading
}

function findBlockOfNode(node: Node | null, docRoot: HTMLElement, blocks: HTMLElement[]): { block: HTMLElement; index: number } | null {
  let cur: Node | null = node
  while (cur && cur !== docRoot) {
    if (cur instanceof HTMLElement && cur.parentElement === docRoot && !cur.classList.contains("fx-flag-slot")) {
      const index = blocks.indexOf(cur)
      if (index >= 0) return { block: cur, index }
    }
    cur = cur.parentNode
  }
  return null
}

function textNodesOfBlock(block: HTMLElement): Text[] {
  const nodes: Text[] = []
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (parent?.closest(".fx-flag-pin, .fx-flag-tri")) return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  let cur: Node | null
  while ((cur = walker.nextNode())) nodes.push(cur as Text)
  return nodes
}

function textOffsetInBlock(block: HTMLElement, targetNode: Node, targetOffset: number): number {
  const nodes = textNodesOfBlock(block)
  if (targetNode.nodeType === Node.TEXT_NODE) {
    let total = 0
    for (const cur of nodes) {
      if (cur === targetNode) return total + targetOffset
      total += cur.data.length
    }
    return total
  }
  // Element boundary: count every text node that precedes the child at `targetOffset`.
  const refChild = targetNode.childNodes[targetOffset] ?? null
  let total = 0
  for (const cur of nodes) {
    if (refChild) {
      const pos = cur.compareDocumentPosition(refChild)
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
        total += cur.data.length
      } else {
        break
      }
    } else {
      // End of `targetNode`: include text nodes inside or before `targetNode`
      const pos = cur.compareDocumentPosition(targetNode)
      if (targetNode.contains(cur) || (pos & Node.DOCUMENT_POSITION_FOLLOWING)) {
        total += cur.data.length
      } else {
        break
      }
    }
  }
  return total
}

/** Captures the active text selection inside `main.fx-doc` if non-empty, otherwise null. */
export function captureSelectionFlagTarget(
  docRoot: HTMLElement | null,
  headings: ShellHeading[],
): CapturedFlagTarget | null {
  if (!docRoot) return null
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!docRoot.contains(range.commonAncestorContainer)) return null
  // Ignore selections inside the inline flag panel itself
  const startEl = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
  if (startEl?.closest(".fx-flag-slot")) return null

  const rawQuote = range.toString()
  const text = rawQuote.replace(/\s+/g, " ").trim()
  if (!text) return null

  const blocks = topLevelDocBlocks(docRoot)
  const found = findBlockOfNode(range.startContainer, docRoot, blocks)
  if (!found) return null

  const startOffset = textOffsetInBlock(found.block, range.startContainer, range.startOffset)
  const endInSameBlock = found.block.contains(range.endContainer)
  const rawEnd = endInSameBlock
    ? textOffsetInBlock(found.block, range.endContainer, range.endOffset)
    : textNodesOfBlock(found.block).reduce((sum, n) => sum + n.data.length, 0)
  const endOffset = Math.max(startOffset + 1, rawEnd)

  const rect = range.getBoundingClientRect()
  const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
  const docTop = window.scrollY + rect.top
  const progress = Math.max(0, Math.min(1, docTop / scrollable))
  const heading = nearestHeadingAbove(rect.top, headings)
  const excerpt = text.length > 110 ? `${text.slice(0, 107)}…` : text
  return {
    blockIndex: found.index,
    elementId: found.block.id || undefined,
    startOffset,
    endOffset,
    quote: rawQuote,
    excerpt,
    heading,
    progress,
  }
}

/** Captures the current reading position inside `main.fx-doc` when no text is selected. */
export function captureViewportFlagTarget(
  docRoot: HTMLElement | null,
  toolbarInset: number,
  headings: ShellHeading[],
): CapturedFlagTarget {
  const blocks = topLevelDocBlocks(docRoot)
  const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
  const progress = Math.max(0, Math.min(1, window.scrollY / scrollable))
  const targetY = toolbarInset + Math.min(120, Math.max(24, window.innerHeight * 0.18))

  let chosenIndex = 0
  let chosen: HTMLElement | null = blocks[0] ?? null
  for (let i = 0; i < blocks.length; i++) {
    const rect = blocks[i].getBoundingClientRect()
    if (rect.bottom >= targetY) {
      chosenIndex = i
      chosen = blocks[i]
      break
    }
    chosenIndex = i
    chosen = blocks[i]
  }

  const heading = nearestHeadingAbove(targetY, headings)
  const rawText = (chosen?.textContent ?? "").replace(/\s+/g, " ").trim()
  const excerpt = rawText.length > 90 ? `${rawText.slice(0, 87)}…` : rawText
  const elementId = chosen?.id || undefined
  return { blockIndex: chosenIndex, elementId, excerpt, heading, progress }
}

export function resolveFlagBlock(flag: DocFlag, docRoot: HTMLElement | null): HTMLElement | null {
  if (!docRoot) return null
  const blocks = topLevelDocBlocks(docRoot)
  return (flag.elementId ? document.getElementById(flag.elementId) : null) ?? blocks[flag.blockIndex] ?? null
}

/** Scrolls smoothly to a flagged range/block and flashes it briefly. */
export function jumpToFlag(flag: DocFlag, docRoot: HTMLElement | null, toolbarInset: number): void {
  const mark = docRoot?.querySelector<HTMLElement>(`.fx-flag-mark[data-flag-id="${CSS.escape(flag.id)}"]`)
  const target = mark ?? resolveFlagBlock(flag, docRoot)

  if (target) {
    const rect = target.getBoundingClientRect()
    const top = Math.max(0, window.scrollY + rect.top - toolbarInset - 36)
    window.scrollTo({ top, behavior: "smooth" })
    target.classList.remove("fx-source-flash")
    void target.offsetWidth
    target.classList.add("fx-source-flash")
    window.setTimeout(() => target.classList.remove("fx-source-flash"), 1400)
    return
  }

  const scrollable = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
  window.scrollTo({ top: Math.round(scrollable * flag.progress), behavior: "smooth" })
}

/** Removes previously injected flag highlight marks & pins so DOM stays clean before re-applying. */
export function clearFlagMarkers(docRoot: HTMLElement | null): void {
  if (!docRoot) return
  docRoot.querySelectorAll(".fx-flag-pin, .fx-flag-tri").forEach((el) => el.remove())
  docRoot.querySelectorAll("mark.fx-flag-mark").forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    parent.removeChild(mark)
    parent.normalize()
  })
  docRoot.querySelectorAll("[data-fx-flag]").forEach((el) => el.removeAttribute("data-fx-flag"))
}

/** Applies start-triangle + tinted range highlight + realistic SVG flag pin at the end of every flagged span/block. */
export function syncFlagMarkers(docRoot: HTMLElement | null, flags: DocFlag[]): void {
  if (!docRoot) return
  clearFlagMarkers(docRoot)
  const blocks = topLevelDocBlocks(docRoot)

  for (const flag of flags) {
    const block = (flag.elementId ? document.getElementById(flag.elementId) : null) ?? blocks[flag.blockIndex] ?? null
    if (!block) continue

    const hasRange = typeof flag.startOffset === "number" && typeof flag.endOffset === "number" && flag.endOffset > flag.startOffset
    if (hasRange) {
      const nodes = textNodesOfBlock(block)
      const fullText = nodes.map((n) => n.data).join("")
      let start = flag.startOffset!
      let end = flag.endOffset!
      // Verify against `quote` (or `excerpt`) and re-anchor to the nearest exact match if offsets drifted.
      const needle = flag.quote && flag.quote.trim() ? flag.quote : ""
      if (needle && fullText.slice(start, end) !== needle) {
        let bestIdx = -1
        let bestDist = Infinity
        let pos = fullText.indexOf(needle)
        while (pos !== -1) {
          const dist = Math.abs(pos - start)
          if (dist < bestDist) { bestDist = dist; bestIdx = pos }
          pos = fullText.indexOf(needle, pos + 1)
        }
        if (bestIdx >= 0) {
          start = bestIdx
          end = bestIdx + needle.length
        }
      }
      const slices: { node: Text; from: number; to: number }[] = []
      let cursor = 0
      for (const textNode of nodes) {
        if (textNode.parentElement?.closest(".fx-flag-mark")) {
          cursor += textNode.data.length
          continue
        }
        const len = textNode.data.length
        const nodeStart = cursor
        const nodeEnd = cursor + len
        if (nodeEnd > start && nodeStart < end) {
          slices.push({
            node: textNode,
            from: Math.max(0, start - nodeStart),
            to: Math.min(len, end - nodeStart),
          })
        }
        cursor = nodeEnd
        if (cursor >= end) break
      }

      if (slices.length > 0) {
        let firstMark: HTMLElement | null = null
        let lastMark: HTMLElement | null = null
        for (const slice of slices) {
          let targetNode = slice.node
          if (slice.to < targetNode.data.length) targetNode.splitText(slice.to)
          if (slice.from > 0) targetNode = targetNode.splitText(slice.from)
          const mark = document.createElement("mark")
          mark.className = `fx-flag-mark is-${flag.color}`
          mark.dataset.flagId = flag.id
          mark.dataset.flagColor = flag.color
          targetNode.parentNode?.insertBefore(mark, targetNode)
          mark.appendChild(targetNode)
          if (!firstMark) firstMark = mark
          lastMark = mark
        }
        if (firstMark) {
          const tri = document.createElement("span")
          tri.className = `fx-flag-tri is-${flag.color}`
          tri.dataset.flagId = flag.id
          tri.setAttribute("aria-hidden", "true")
          firstMark.insertBefore(tri, firstMark.firstChild)
        }
        if (lastMark) {
          const pin = document.createElement("button")
          pin.type = "button"
          pin.className = `fx-flag-pin is-${flag.color}`
          pin.dataset.flagId = flag.id
          pin.title = flag.title || flag.excerpt
          pin.setAttribute("aria-label", flag.title || "Flag")
          pin.innerHTML = realisticFlagSvgString(flag.color, flag.id)
          lastMark.parentNode?.insertBefore(pin, lastMark.nextSibling)
        }
        continue
      }
    }

    // Whole-block flag fallback (when created without text selection)
    block.setAttribute("data-fx-flag", flag.color)
    const pin = document.createElement("button")
    pin.type = "button"
    pin.className = `fx-flag-pin is-block is-${flag.color}`
    pin.dataset.flagId = flag.id
    pin.title = flag.title || flag.excerpt
    pin.setAttribute("aria-label", flag.title || "Flag")
    pin.innerHTML = realisticFlagSvgString(flag.color, flag.id)
    block.appendChild(pin)
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

function renderInlineMd(raw: string): string {
  const codes: string[] = []
  let s = raw.replace(/`([^`\n]+)`/g, (_, code: string) => {
    const idx = codes.length
    codes.push(`<code>${escapeHtml(code)}</code>`)
    return `\u0000C${idx}\u0000`
  })
  s = escapeHtml(s)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>")
  s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>")
  s = s.replace(/(^|[^\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>")
  s = s.replace(/\u0000C(\d+)\u0000/g, (_, i: string) => codes[Number(i)] ?? "")
  return s
}

/** Tiny, safe, offline Markdown renderer for flag notes. */
export function renderFlagMarkdown(source: string): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n")
  const out: string[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const fence = /^```(\w*)\s*$/.exec(line.trim())
    if (fence) {
      const buf: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        buf.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      out.push(`<pre dir="ltr"><code>${escapeHtml(buf.join("\n"))}</code></pre>`)
      continue
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line.trim())
    if (heading) {
      const lvl = Math.min(6, heading[1].length + 2)
      out.push(`<h${lvl} dir="auto">${renderInlineMd(heading[2])}</h${lvl}>`)
      i++
      continue
    }
    if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
      out.push("<hr/>")
      i++
      continue
    }
    if (/^\s*>\s?/.test(line)) {
      const buf: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""))
        i++
      }
      out.push(`<blockquote dir="auto">${buf.map(renderInlineMd).join("<br/>")}</blockquote>`)
      continue
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(`<li dir="auto">${renderInlineMd(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`)
        i++
      }
      out.push(`<ul>${items.join("")}</ul>`)
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li dir="auto">${renderInlineMd(lines[i].replace(/^\s*\d+[.)]\s+/, ""))}</li>`)
        i++
      }
      out.push(`<ol>${items.join("")}</ol>`)
      continue
    }
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i].trim()) &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^\s*(?:[-*_]\s*){3,}$/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      para.push(lines[i])
      i++
    }
    out.push(`<p dir="auto">${para.map(renderInlineMd).join("<br/>")}</p>`)
  }
  return out.join("")
}

/** Converts edited rich DOM back to clean Markdown for storage. */
function htmlToSimpleMarkdown(root: HTMLElement): string {
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ""
    if (node.nodeType !== Node.ELEMENT_NODE) return ""
    const el = node as HTMLElement
    const tag = el.tagName.toLowerCase()
    const inner = Array.from(el.childNodes, walk).join("")
    switch (tag) {
      case "strong":
      case "b":
        return inner.trim() ? `**${inner}**` : ""
      case "em":
      case "i":
        return inner.trim() ? `*${inner}*` : ""
      case "del":
      case "s":
        return inner.trim() ? `~~${inner}~~` : ""
      case "code":
        return el.parentElement?.tagName.toLowerCase() === "pre" ? inner : inner ? `\`${inner}\`` : ""
      case "pre":
        return `\n\`\`\`\n${el.textContent ?? ""}\n\`\`\`\n`
      case "h3":
        return `# ${inner.trim()}\n`
      case "h4":
        return `## ${inner.trim()}\n`
      case "h5":
        return `### ${inner.trim()}\n`
      case "blockquote":
        return inner
          .trim()
          .split("\n")
          .map((l) => `> ${l}`)
          .join("\n") + "\n"
      case "ul":
        return (
          Array.from(el.children)
            .map((li) => `- ${Array.from(li.childNodes, walk).join("").trim()}`)
            .join("\n") + "\n"
        )
      case "ol":
        return (
          Array.from(el.children)
            .map((li, idx) => `${idx + 1}. ${Array.from(li.childNodes, walk).join("").trim()}`)
            .join("\n") + "\n"
        )
      case "li":
        return inner
      case "br":
        return "\n"
      case "hr":
        return "\n---\n"
      case "a": {
        const href = el.getAttribute("href") ?? ""
        return href ? `[${inner}](${href})` : inner
      }
      case "p":
      case "div":
        return `${inner}\n`
      default:
        return inner
    }
  }
  return Array.from(root.childNodes, walk)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Live WYSIWYG simple-Markdown note editor (no Preview button needed!).
 * Supports typing `**bold**`, `*italic*`, `` `code` ``, `# `, `- `, `> ` live + toolbar buttons & Ctrl+B/I/E.
 */
function LiveMarkdownEditor({
  value,
  placeholder,
  onChange,
}: {
  value: string
  placeholder: string
  onChange: (nextMd: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const lastMd = useRef<string | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (lastMd.current !== value) {
      el.innerHTML = value ? renderFlagMarkdown(value) : ""
      lastMd.current = value
    }
  }, [value])

  const emit = () => {
    const el = ref.current
    if (!el) return
    const md = htmlToSimpleMarkdown(el)
    lastMd.current = md
    onChange(md)
  }

  /** Converts live inline markdown shortcuts (`**x**`, `*x*`, `` `x` ``) and block prefixes (`- `, `> `, `# `) as you type. */
  const handleInput = () => {
    const el = ref.current
    if (!el) return
    const sel = window.getSelection()
    if (sel && sel.isCollapsed && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0)
      const node = range.startContainer
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent ?? ""
        const offset = range.startOffset
        const before = text.slice(0, offset)

        // Block shortcuts at line start when typing space: `- `, `> `, `# `
        const blockMatch = /^(-|\*|>|#{1,3})\s$/.exec(before)
        if (blockMatch && el.contains(node)) {
          const token = blockMatch[1]
          const r = document.createRange()
          r.setStart(node, 0)
          r.setEnd(node, offset)
          sel.removeAllRanges()
          sel.addRange(r)
          document.execCommand("delete")
          if (token === "-" || token === "*") document.execCommand("insertUnorderedList")
          else if (token === ">") document.execCommand("formatBlock", false, "blockquote")
          else document.execCommand("formatBlock", false, `h${Math.min(5, token.length + 2)}`)
          emit()
          return
        }

        // Inline shortcuts: **bold**, `code`, *italic*
        const inlinePatterns: { re: RegExp; tag: "strong" | "code" | "em" }[] = [
          { re: /\*\*([^*\n]+)\*\*$/, tag: "strong" },
          { re: /`([^`\n]+)`$/, tag: "code" },
          { re: /(?:^|[\s(])\*([^*\n]+)\*$/, tag: "em" },
        ]
        for (const { re, tag } of inlinePatterns) {
          const m = re.exec(before)
          if (m) {
            const full = m[0]
            const leadingSpace = tag === "em" && /^[\s(]/.test(full) ? 1 : 0
            const start = offset - full.length + leadingSpace
            const r = document.createRange()
            r.setStart(node, start)
            r.setEnd(node, offset)
            r.deleteContents()
            const wrapped = document.createElement(tag)
            wrapped.textContent = m[1]
            r.insertNode(wrapped)
            const spacer = document.createTextNode("\u200B")
            wrapped.parentNode?.insertBefore(spacer, wrapped.nextSibling)
            const caret = document.createRange()
            caret.setStart(spacer, 1)
            caret.collapse(true)
            sel.removeAllRanges()
            sel.addRange(caret)
            emit()
            return
          }
        }
      }
    }
    emit()
  }

  const exec = (cmd: "bold" | "italic" | "code" | "list" | "quote") => {
    const el = ref.current
    if (!el) return
    el.focus()
    if (cmd === "bold") document.execCommand("bold")
    else if (cmd === "italic") document.execCommand("italic")
    else if (cmd === "list") document.execCommand("insertUnorderedList")
    else if (cmd === "quote") document.execCommand("formatBlock", false, "blockquote")
    else if (cmd === "code") {
      const sel = window.getSelection()
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        const range = sel.getRangeAt(0)
        const code = document.createElement("code")
        code.textContent = sel.toString()
        range.deleteContents()
        range.insertNode(code)
        const caret = document.createRange()
        caret.setStartAfter(code)
        caret.collapse(true)
        sel.removeAllRanges()
        sel.addRange(caret)
      }
    }
    emit()
  }

  return (
    <div className="fx-flag-live-wrap">
      <div className="fx-flag-live-bar">
        <button type="button" className="fx-flag-fmt-btn" title="Bold (Ctrl+B)" onMouseDown={(e) => { e.preventDefault(); exec("bold") }}><Bold /></button>
        <button type="button" className="fx-flag-fmt-btn" title="Italic (Ctrl+I)" onMouseDown={(e) => { e.preventDefault(); exec("italic") }}><Italic /></button>
        <button type="button" className="fx-flag-fmt-btn" title="Inline code (Ctrl+E)" onMouseDown={(e) => { e.preventDefault(); exec("code") }}><Code /></button>
        <button type="button" className="fx-flag-fmt-btn" title="List (- )" onMouseDown={(e) => { e.preventDefault(); exec("list") }}><List /></button>
        <button type="button" className="fx-flag-fmt-btn" title="Quote (> )" onMouseDown={(e) => { e.preventDefault(); exec("quote") }}><Quote /></button>
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        dir="auto"
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        className="fx-flag-live-editor fx-flag-md"
        onInput={handleInput}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
            e.preventDefault()
            exec("code")
            return
          }
          // Live `---` -> horizontal rule `<hr/>` on Enter
          if (e.key === "Enter" && !e.shiftKey) {
            const sel = window.getSelection()
            if (sel && sel.isCollapsed && sel.rangeCount > 0) {
              const node = sel.getRangeAt(0).startContainer
              const text = node.nodeType === Node.TEXT_NODE ? (node.textContent ?? "") : ""
              if (/^\s*(?:[-*_]\s*){3,}$/.test(text)) {
                e.preventDefault()
                const r = document.createRange()
                r.selectNodeContents(node)
                sel.removeAllRanges()
                sel.addRange(r)
                document.execCommand("insertHTML", false, "<hr/><p><br/></p>")
                emit()
              }
            }
          }
        }}
      />
    </div>
  )
}

/** Full-width horizontal panel injected right underneath the flagged block, breaking the document flow cleanly. */
export function InlineFlagPanel({
  flag,
  direction,
  language,
  onUpdate,
  onDelete,
  onClose,
}: {
  flag: DocFlag
  direction: "rtl" | "ltr"
  language: "fa" | "en"
  onUpdate: (id: string, patch: { title: string; note: string; color: FlagColor }) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const isFa = language === "fa"
  return (
    <section
      dir={direction}
      aria-label={isFa ? "ویرایش پرچم" : "Edit flag"}
      className={`fx-flag-inline fx-chrome is-${flag.color}`}
      onClick={(e) => e.stopPropagation()}
    >
      <header className="fx-flag-inline-head">
        <RealisticFlagIcon color={flag.color} size={18} />
        <input
          type="text"
          dir="auto"
          className="fx-flag-inline-title"
          value={flag.title}
          onChange={(e) => onUpdate(flag.id, { title: e.target.value, note: flag.note, color: flag.color })}
          placeholder={flag.heading || flag.excerpt || (isFa ? "عنوان پرچم (اختیاری)..." : "Flag title (optional)...")}
        />
        <div className="fx-flag-colors" role="radiogroup" aria-label={isFa ? "رنگ پرچم" : "Flag color"}>
          {FLAG_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={flag.color === c}
              aria-label={c}
              className={`fx-flag-swatch is-${c}${flag.color === c ? " is-active" : ""}`}
              onClick={() => onUpdate(flag.id, { title: flag.title, note: flag.note, color: c })}
            />
          ))}
        </div>
        <button
          type="button"
          className="fx-flag-icon-btn is-danger"
          title={isFa ? "حذف پرچم" : "Delete flag"}
          aria-label={isFa ? "حذف پرچم" : "Delete flag"}
          onClick={() => onDelete(flag.id)}
        >
          <Trash2 />
        </button>
        <button
          type="button"
          className="fx-flag-icon-btn"
          title={isFa ? "بستن" : "Close"}
          aria-label={isFa ? "بستن" : "Close"}
          onClick={onClose}
        >
          <X />
        </button>
      </header>
      {flag.excerpt && (
        <div className="fx-flag-inline-quote" dir="auto">
          “{flag.excerpt}”
        </div>
      )}
      <LiveMarkdownEditor
        value={flag.note}
        placeholder={isFa ? "یادداشت بنویسید (**بولد**، *ایتالیک*، `کد`، - لیست، > نقل‌قول)..." : "Write a note (**bold**, *italic*, `code`, - list, > quote)..."}
        onChange={(nextNote) => onUpdate(flag.id, { title: flag.title, note: nextNote, color: flag.color })}
      />
    </section>
  )
}

interface FlagsDrawerProps {
  open: boolean
  direction: "rtl" | "ltr"
  language: "fa" | "en"
  flags: DocFlag[]
  activeFlagId: string | null
  onClose: () => void
  onAddAtCurrent: () => void
  onDelete: (id: string) => void
  onJump: (flag: DocFlag) => void
}

export function FlagsDrawer({
  open,
  direction,
  language,
  flags,
  activeFlagId,
  onClose,
  onAddAtCurrent,
  onDelete,
  onJump,
}: FlagsDrawerProps) {
  const isFa = language === "fa"
  const sorted = [...flags].sort((a, b) => a.blockIndex - b.blockIndex || (a.startOffset ?? 0) - (b.startOffset ?? 0) || a.createdAt - b.createdAt)

  return (
    <aside
      hidden={!open}
      dir={direction}
      aria-label={isFa ? "پرچم‌ها و یادداشت‌ها" : "Flags & notes"}
      className={`fx-flags fx-chrome ${LAYERS.DRAWERS}`}
    >
      <header className="fx-outline-heading">
        <Flag />
        <strong>{isFa ? "پرچم‌ها" : "Flags"}</strong>
        <span>{flags.length}</span>
        <ToolButton
          size="auto"
          className="fx-flag-add-btn"
          title={isFa ? "پرچم جدید (Alt+F)" : "Add flag (Alt+F)"}
          onClick={onAddAtCurrent}
        >
          <Plus />
          <span>{isFa ? "پرچم جدید" : "Add flag"}</span>
        </ToolButton>
        <IconButton label={isFa ? "بستن" : "Close"} onClick={onClose}>
          <X />
        </IconButton>
      </header>

      <div className="fx-flags-list">
        {sorted.length === 0 ? (
          <div className="fx-flags-empty">
            <RealisticFlagIcon color="blue" size={26} />
            <p>{isFa ? "هنوز پرچمی نگذاشته‌اید." : "No flags yet."}</p>
            <span>
              {isFa
                ? "بخشی از متن را انتخاب کنید و دکمهٔ پرچم یا کلید Alt+F را بزنید تا همان‌جا زیر متن باز شود."
                : "Select any text and click Flag (or press Alt+F) to drop a flag with a live Markdown note right underneath."}
            </span>
          </div>
        ) : (
          sorted.map((flag) => (
            <div key={flag.id} className={`fx-flag-card is-${flag.color}${activeFlagId === flag.id ? " is-active" : ""}`}>
              <div className="fx-flag-card-top">
                <button type="button" className="fx-flag-jump" onClick={() => onJump(flag)}>
                  <RealisticFlagIcon color={flag.color} size={16} />
                  <span className="fx-flag-card-info">
                    <strong dir="auto">{flag.title || flag.excerpt || flag.heading || (isFa ? "پرچم" : "Flag")}</strong>
                    {(flag.heading || flag.excerpt) && (
                      <small dir="auto">
                        {flag.heading ? `${flag.heading} · ` : ""}
                        {Math.round(flag.progress * 100)}%
                        {flag.title && flag.excerpt ? ` — ${flag.excerpt}` : ""}
                      </small>
                    )}
                  </span>
                </button>
                <div className="fx-flag-card-actions">
                  <button
                    type="button"
                    className="fx-flag-icon-btn is-danger"
                    title={isFa ? "حذف" : "Delete"}
                    aria-label={isFa ? "حذف" : "Delete"}
                    onClick={() => onDelete(flag.id)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
              {flag.note && (
                <div
                  className="fx-flag-md"
                  dangerouslySetInnerHTML={{ __html: renderFlagMarkdown(flag.note) }}
                />
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  )
}
