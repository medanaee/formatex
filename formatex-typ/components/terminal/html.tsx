import React, { useMemo, useState } from "react"
import { Icon, arabicScript, digits, hueOf, lengthCss, resolveDir, textOf } from "formatex"

function nonEmpty(value: unknown): string {
  if (value === undefined || value === null) return ""
  return String(value).trim()
}

function parseHighlight(spec: unknown): Set<number> {
  const out = new Set<number>()
  const raw = nonEmpty(spec)
  if (!raw) return out
  for (const part of raw.split(",")) {
    const p = part.trim()
    if (!p) continue
    const match = /^(\d+)(?:-(\d+))?$/.exec(p)
    if (!match) continue
    const a = Number(match[1])
    const b = Number(match[2] ?? match[1])
    if (a >= 1 && b >= a) {
      for (let i = a; i <= b; i++) out.add(i)
    }
  }
  return out
}

function extractLines(node: any): string[] {
  let raw = ""
  const innerCode = (node.children ?? []).find((c: any) => c.type === "code")
  if (innerCode && typeof innerCode.value === "string") {
    raw = innerCode.value
  } else {
    raw = textOf(node) ?? ""
  }
  const lines = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n")
  while (lines.length > 0 && lines[0].trim() === "") lines.shift()
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop()
  return lines
}

const CHILD_TAGS = new Set(["cmd", "out", "comment", "sep"])

function Terminal({ node, context }: { node: any; context: any }) {
  const p = context.props(node) ?? {}
  const title = nonEmpty(p.title)
  const defaultPrefix = p.prefix !== undefined && p.prefix !== null ? String(p.prefix) : ""
  const rawStyle = nonEmpty(p.style) || "auto"
  const style = ["auto", "card", "minimal", "compact"].includes(rawStyle) ? rawStyle : "auto"
  const shell = nonEmpty(p.shell)
  const rawSurface = nonEmpty(p.surface) || "auto"
  const surface = rawSurface === "inverted" ? "inverted" : "auto"
  const lineNumbers = p["line-numbers"] === true || p["line-numbers"] === "true"
  const caption = nonEmpty(p.caption)
  const id = nonEmpty(p.id)
  const captionPos = nonEmpty(p["caption-position"]) === "above" ? "above" : "below"
  const copyButton = p["copy-button"] !== false && p["copy-button"] !== "false"
  const maxHeight = lengthCss(nonEmpty(p["max-height"]))

  const tint = hueOf(nonEmpty(p.color), "var(--accent)")
  const [copied, setCopied] = useState(false)

  const structuredChildren = useMemo(
    () => (node.children ?? []).filter((c: any) => CHILD_TAGS.has(c.name)),
    [node],
  )
  const hasStructured = structuredChildren.length > 0

  const copyPayload = useMemo(() => {
    if (hasStructured) {
      const cmds = structuredChildren
        .filter((c: any) => c.name === "cmd")
        .map((c: any) => extractLines(c).join("\n"))
        .filter(Boolean)
      if (cmds.length > 0) return cmds.join("\n")
      return structuredChildren
        .filter((c: any) => c.name === "out")
        .map((c: any) => extractLines(c).join("\n"))
        .filter(Boolean)
        .join("\n")
    }
    return extractLines(node).join("\n")
  }, [hasStructured, structuredChildren, node])

  const handleCopy = () => {
    if (!copyPayload || typeof navigator === "undefined" || !navigator.clipboard) return
    navigator.clipboard.writeText(copyPayload).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  }

  const isFa = context.language === "fa"
  const copyLabel = copied ? (isFa ? "کپی شد" : "Copied") : (isFa ? "کپی" : "Copy")
  const hasHeader = style !== "compact" && (Boolean(title) || Boolean(shell) || copyButton)
  const titleDir = title ? (arabicScript(title) ? "rtl" : "ltr") : undefined
  const captionDir = caption
    ? resolveDir("auto", caption, context.language)
    : (context.language === "fa" ? "rtl" : "ltr")
  const num = context.numbers?.get(node.key)
  const isCaptionFa = captionDir === "rtl"
  const numLabel = num !== undefined ? `${isCaptionFa ? "ترمینال" : "Terminal"} ${digits(num, isCaptionFa)}` : ""

  const captionEl = (caption || numLabel) ? (
    <div className="fx-term-caption" dir={captionDir}>
      {numLabel && <strong className="fx-term-number">{numLabel}</strong>}
      {numLabel && caption ? ": " : ""}
      {caption}
    </div>
  ) : null

  const fallbackLines = useMemo(() => (hasStructured ? [] : extractLines(node)), [hasStructured, node])

  return (
    <div id={id || undefined} className="fx-term-wrap">
      {captionPos === "above" && captionEl}
      <div
        className={`fx-term fx-term--${style} fx-term--surface-${surface} ${tint.className}`}
        style={tint.style}
        dir="ltr"
      >
        {hasHeader && (
          <div className="fx-term-header">
            <span className="fx-term-glyph" aria-hidden="true">&gt;_</span>
            <span className="fx-term-title" dir={titleDir}>{title}</span>
            <span className="fx-term-actions">
              {shell && <span className="fx-term-shell">{shell.toUpperCase()}</span>}
              {copyButton && copyPayload && (
                <button
                  type="button"
                  className="fx-term-copy"
                  onClick={handleCopy}
                  title={copyLabel}
                  aria-label={copyLabel}
                >
                  <Icon name={copied ? "check" : "copy"} />
                  <span>{copyLabel}</span>
                </button>
              )}
            </span>
          </div>
        )}

        <div
          className="fx-term-body"
          style={maxHeight ? { maxHeight, overflowY: "auto" } : undefined}
        >
          {hasStructured ? (
            structuredChildren.map((child: any, idx: number) => {
              const cp = context.props(child) ?? {}
              const key = child.key ?? idx

              if (child.name === "cmd") {
                const rawP = cp.prefix !== undefined && cp.prefix !== null && cp.prefix !== "" ? String(cp.prefix) : defaultPrefix
                const pClean = rawP.trim() === "none" ? "" : rawP.trimEnd()
                const status = nonEmpty(cp.status) || "normal"
                const isHl = cp.highlight === true || cp.highlight === "true"
                const lines = extractLines(child)
                if (lines.length === 0) return null
                return (
                  <div
                    key={key}
                    className={`fx-term-cmd${isHl ? " fx-term-cmd--hl" : ""}${status !== "normal" ? ` fx-term-cmd--${status}` : ""}`}
                  >
                    <div className="fx-term-cmd-lines">
                      {lines.map((ln, li) => (
                        <div key={li} className="fx-term-cmd-line">
                          <span className="fx-term-prompt" aria-hidden="true">
                            {li === 0 ? (pClean || "›") : "·"}
                          </span>
                          <code className="fx-term-cmd-text">{ln}</code>
                        </div>
                      ))}
                    </div>
                    {status !== "normal" && (
                      <span className={`fx-term-status fx-term-status--${status}`}>
                        {status === "ok" ? "OK" : status === "error" ? "ERR" : "WARN"}
                      </span>
                    )}
                  </div>
                )
              }

              if (child.name === "out") {
                const status = nonEmpty(cp.status) || "normal"
                const hlSet = parseHighlight(cp.highlight)
                const lbl = nonEmpty(cp.label)
                const lines = extractLines(child)
                if (lines.length === 0) return null
                return (
                  <div key={key} className={`fx-term-out fx-term-out--${status}`}>
                    {lbl && <div className="fx-term-out-label">{lbl}</div>}
                    <pre className="fx-term-pre">
                      {lines.map((ln, li) => {
                        const n = li + 1
                        const isHl = hlSet.has(n)
                        return (
                          <div key={li} className={`fx-term-line${isHl ? " fx-term-line--hl" : ""}`}>
                            {lineNumbers && <span className="fx-term-lineno">{n}</span>}
                            <code className="fx-term-code">{ln || " "}</code>
                          </div>
                        )
                      })}
                    </pre>
                  </div>
                )
              }

              if (child.name === "comment") {
                const txt = textOf(child) ?? ""
                if (!txt.trim()) return null
                const isRtl = arabicScript(txt)
                return (
                  <div key={key} className="fx-term-comment" dir={isRtl ? "rtl" : "ltr"}>
                    <span className="fx-term-comment-hash" aria-hidden="true">#</span>
                    <span>{context.children(child)}</span>
                  </div>
                )
              }

              if (child.name === "sep") {
                const sepTitle = nonEmpty(cp.title)
                const isRtl = sepTitle ? arabicScript(sepTitle) : false
                return (
                  <div key={key} className="fx-term-sep" dir={isRtl ? "rtl" : "ltr"}>
                    {sepTitle && <span className="fx-term-sep-title">{sepTitle}</span>}
                    <span className="fx-term-sep-line" aria-hidden="true" />
                  </div>
                )
              }

              return null
            })
          ) : (
            <div className="fx-term-out fx-term-out--normal">
              <pre className="fx-term-pre">
                {fallbackLines.map((ln, li) => (
                  <div key={li} className="fx-term-line">
                    {lineNumbers && <span className="fx-term-lineno">{li + 1}</span>}
                    <code className="fx-term-code">{ln || " "}</code>
                  </div>
                ))}
              </pre>
            </div>
          )}
        </div>
      </div>
      {captionPos === "below" && captionEl}
    </div>
  )
}

function StandaloneChild({ node, context }: { node: any; context: any }) {
  return <div className="fx-term-standalone">{context.children(node)}</div>
}

function StandaloneSep() {
  return <hr className="fx-term-sep-standalone" />
}

export default {
  terminal: Terminal,
  cmd: StandaloneChild,
  out: StandaloneChild,
  comment: StandaloneChild,
  sep: StandaloneSep,
}
