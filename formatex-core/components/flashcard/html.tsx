"use client"
import { useState } from "react"
import { hueOf, Icon, resolveDir } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const front = String(p.front ?? "")
  const tag = p.tag ? String(p.tag) : ""
  const hint = p.hint ? String(p.hint) : ""
  const dir = resolveDir(p.dir, front, context.language)
  const rtl = dir === "rtl"
  const paint = hueOf(p.color, "#9333ea")
  const feel = String(context.document.settings.feel ?? "formal")
  const [flipped, setFlipped] = useState(false)

  return (
    <article dir={dir} className={`lc-fc${flipped ? " is-flipped" : ""} lc-feel-${feel} ${paint.className}`} style={paint.style}>
      <button
        type="button"
        className="lc-fc-surface"
        aria-pressed={flipped}
        onClick={() => setFlipped(v => !v)}
      >
        <div className="lc-fc-top">
          <span className="lc-fc-face-pill">
            <Icon name={flipped ? "circle-check" : "circle-question"} />
            <span>{flipped ? (rtl ? "پاسخ" : "Answer") : (rtl ? "پرسش" : "Prompt")}</span>
          </span>
          <span className="lc-fc-top-end">
            {tag && <span className="lc-fc-tag">{tag}</span>}
            <span className="lc-fc-flip-hint">
              <Icon name="rotate" />
              <span>{flipped ? (rtl ? "برگشت به پرسش" : "Flip back") : (rtl ? "نمایش پاسخ" : "Flip")}</span>
            </span>
          </span>
        </div>
        <div className="lc-fc-body">
          {!flipped ? (
            <div className="lc-fc-front-wrap">
              <strong className="lc-fc-front-text">{front}</strong>
              {hint && <span className="lc-fc-hint">{hint}</span>}
            </div>
          ) : (
            <div className="lc-fc-back-wrap">{context.children(node)}</div>
          )}
        </div>
      </button>
    </article>
  )
}
