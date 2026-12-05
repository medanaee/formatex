"use client"
import { useId, useState } from "react"
import { flowDir, hasIcon, hueOf, Icon } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const [open, setOpen] = useState(p.open === true || p.open === "true")
  const dir = flowDir(p.dir)
  const rtl = dir === "rtl" || (dir !== "ltr" && context.language === "fa")
  const paint = hueOf(p.color, "#d97706")
  const feel = String(context.document.settings.feel ?? "formal")
  const icon = hasIcon(p.icon) ? String(p.icon) : (open ? "eye-slash" : "eye")
  const showLabel = p["show-label"] ? String(p["show-label"]) : (rtl ? "نمایش پاسخ / نکته" : "Show details")
  const hideLabel = p["hide-label"] ? String(p["hide-label"]) : (rtl ? "مخفی کردن" : "Hide details")
  const title = p.title ? String(p.title) : ""
  const panelId = useId()

  return (
    <div dir={dir} className={`lc-reveal${open ? " is-open" : ""} lc-feel-${feel} ${paint.className}`} style={paint.style}>
      <button
        type="button"
        className="lc-reveal-btn"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(v => !v)}
      >
        <span className="lc-reveal-btn-icon"><Icon name={icon} /></span>
        <span>{open ? hideLabel : showLabel}</span>
        <span className="lc-reveal-arrow" aria-hidden="true"><Icon name="chevron-down" /></span>
      </button>
      <div id={panelId} className="lc-reveal-collapse">
        <div className="lc-reveal-collapse-inner">
          <div className="lc-reveal-card">
            {title && (
              <div className="lc-reveal-head">
                <Icon name="lightbulb" />
                <span>{title}</span>
              </div>
            )}
            <div className="lc-reveal-body">{context.children(node)}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
