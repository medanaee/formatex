import { useState, type ReactNode } from "react"
import { Check, Copy } from "lucide-react"

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^)]+)\))/g
  let last = 0
  let key = 0
  for (const match of text.matchAll(re)) {
    const idx = match.index ?? 0
    if (idx > last) out.push(text.slice(last, idx))
    const token = match[0]
    if (token.startsWith("`")) {
      out.push(
        <code key={key++} dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.86em] text-foreground">
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith("**")) {
      out.push(
        <strong key={key++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      )
    } else if (token.startsWith("*")) {
      out.push(<em key={key++}>{token.slice(1, -1)}</em>)
    } else if (token.startsWith("[")) {
      out.push(
        <a key={key++} href={match[3]} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2 hover:opacity-80">
          {match[2]}
        </a>,
      )
    }
    last = idx + token.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <div dir="ltr" className="my-3 overflow-hidden rounded-lg border border-border bg-muted/50">
      <div className="flex items-center justify-between border-b border-border/70 bg-muted/60 px-3 py-1.5">
        <span className="font-mono text-[11px] uppercase tracking-wide text-muted-foreground">{lang || "code"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12.5px] leading-relaxed text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  )
}

/** Lightweight, safe Markdown renderer for Marketplace package READMEs. */
export function MarkdownView({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n")
  const blocks: ReactNode[] = []
  let i = 0
  let key = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    const fence = /^(`{3,}|~{3,})(.*)$/.exec(trimmed)
    if (fence) {
      const marker = fence[1][0]
      const len = fence[1].length
      const lang = fence[2].trim()
      const buf: string[] = []
      i++
      while (i < lines.length) {
        const end = new RegExp(`^${marker}{${len},}\\s*$`).test(lines[i].trim())
        if (end) {
          i++
          break
        }
        buf.push(lines[i])
        i++
      }
      blocks.push(<CodeBlock key={key++} lang={lang} code={buf.join("\n")} />)
      continue
    }

    // Headings
    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (heading) {
      const level = heading[1].length
      const text = heading[2].trim()
      const cls =
        level === 1
          ? "mt-1 mb-3 border-b border-border pb-2 text-xl font-bold tracking-tight text-foreground"
          : level === 2
            ? "mt-6 mb-2.5 text-base font-semibold text-foreground"
            : level === 3
              ? "mt-4 mb-2 text-sm font-semibold text-foreground"
              : "mt-3 mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
      blocks.push(
        <div key={key++} dir="auto" className={cls}>
          {renderInline(text)}
        </div>,
      )
      i++
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={key++} className="my-4 border-border" />)
      i++
      continue
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const q: string[] = []
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        q.push(lines[i].trim().replace(/^>\s?/, ""))
        i++
      }
      blocks.push(
        <blockquote key={key++} dir="auto" className="my-3 border-s-2 border-primary/60 bg-muted/30 py-2 pe-3 ps-3.5 text-sm text-muted-foreground">
          {renderInline(q.join(" "))}
        </blockquote>,
      )
      continue
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""))
        i++
      }
      blocks.push(
        <ul key={key++} dir="auto" className="my-2.5 list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-foreground/90">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      )
      continue
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""))
        i++
      }
      blocks.push(
        <ol key={key++} dir="auto" className="my-2.5 list-decimal space-y-1.5 ps-5 text-sm leading-relaxed text-foreground/90">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      )
      continue
    }

    // Paragraph
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s|`{3,}|~{3,}|>|[-*+]\s|\d+\.\s|-{3,}$)/.test(lines[i].trim())
    ) {
      para.push(lines[i].trim())
      i++
    }
    blocks.push(
      <p key={key++} dir="auto" className="my-2.5 text-sm leading-7 text-foreground/90">
        {renderInline(para.join(" "))}
      </p>,
    )
  }

  return <article className="min-w-0 max-w-none">{blocks}</article>
}
