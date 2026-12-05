"use client"
import { useEffect, useRef, useState } from "react"
import { hasIcon, hueOf, Icon, resolveDir } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const text = String(p.text ?? "")
  const label = p.label ? String(p.label) : ""
  const prompt = p.prompt ? String(p.prompt) : ""
  const icon = hasIcon(p.icon) ? String(p.icon) : (label ? "terminal" : "")
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number>(0)
  const paint = hueOf(p.color, "#0284c7")
  const dir = resolveDir(p.dir, label || " ", context.language)
  const rtl = dir === "rtl"
  const feel = String(context.document.settings.feel ?? "formal")

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const copy = async () => {
    try { await navigator.clipboard?.writeText(text) } catch {}
    setCopied(true)
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div dir={dir} className={`lc-copybox lc-feel-${feel} ${paint.className}`} style={paint.style}>
      {label && (
        <span className="lc-copybox-lbl">
          {icon && <Icon name={icon} />}
          <span>{label}</span>
        </span>
      )}
      <div className="lc-copybox-scroll" dir="ltr">
        {prompt && <span className="lc-copybox-prompt" aria-hidden="true">{prompt}</span>}
        <code className="lc-copybox-code">{text}</code>
      </div>
      <button type="button" className={`lc-copybox-btn${copied ? " is-copied" : ""}`} onClick={copy}>
        <Icon name={copied ? "check" : "copy"} />
        <span>{copied ? (rtl ? "کپی شد" : "Copied") : (rtl ? "کپی" : "Copy")}</span>
      </button>
    </div>
  )
}
