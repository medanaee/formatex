"use client"
import { fireClickAction, hueOf, Icon, textOf } from "formatex"

export default function Component({ node, context }) {
  const p = context.props(node)
  const label = p.label !== undefined && p.label !== null && String(p.label) !== "" ? String(p.label) : textOf(node).trim()
  const variant = ["solid", "soft", "outline", "ghost"].includes(String(p.variant ?? "")) ? String(p.variant) : "soft"
  const size = ["sm", "md", "lg"].includes(String(p.size ?? "")) ? String(p.size) : "md"
  const disabled = p.disabled === true || p.disabled === "true"
  const paint = hueOf(p.color ?? "accent", "var(--accent)")

  return (
    <button
      type="button"
      className={`lc-btn lc-btn-${variant} lc-btn-${size} ${paint.className}`}
      style={paint.style}
      disabled={disabled}
      onClick={(e) => {
        if (disabled) return
        fireClickAction(p, e, p.payload)
      }}
    >
      {p.icon ? <Icon name={String(p.icon)} className="lc-btn-icon" /> : null}
      <span>{label}</span>
    </button>
  )
}
